import json
from fastapi import Depends, FastAPI, Header, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from fastapi.security import HTTPAuthorizationCredentials
from app.core import require_user, settings
from app.core.auth import bearer, classify_bearer_token
from app.core.custom_auth import send_login_otp, verify_login_otp, revoke_session_token
from app.provider import close_provider_client, stream_completion
from app.schemas import ChatRequest, SendOtpRequest, VerifyOtpRequest

config = settings()
app = FastAPI(title="SATYAM AI API", version="0.1.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=config.allowed_origins,
    allow_credentials=True,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "Accept", "X-Satyam-Provider-Key"],
)

@app.on_event("shutdown")
async def shutdown_provider_client():
    await close_provider_client()

@app.get("/health")
def health():
    return {"status": "ok", "service": "satyam-ai-backend"}

def sse(event: str, payload: dict):
    return f"event: {event}\ndata: {json.dumps(payload, ensure_ascii=False)}\n\n"

@app.post("/api/v1/auth/send-otp")
def send_otp(body: SendOtpRequest):
    try:
        return send_login_otp(str(body.email))
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except RuntimeError as exc:
        # Do not leak whether an email exists or expose provider response text.
        if "not configured" in str(exc):
            raise HTTPException(status_code=503, detail="Email sign-in is temporarily unavailable") from exc
        raise HTTPException(status_code=503, detail="Unable to send sign-in code") from exc


@app.post("/api/v1/auth/verify-otp")
def verify_otp(body: VerifyOtpRequest):
    try:
        return verify_login_otp(body.challenge_id, body.code)
    except ValueError as exc:
        raise HTTPException(status_code=401, detail="Invalid or expired sign-in code") from exc
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail="Email sign-in is temporarily unavailable") from exc


@app.post("/api/v1/auth/logout")
def logout(credentials: HTTPAuthorizationCredentials | None = Depends(bearer)):
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise HTTPException(status_code=401, detail="Bearer access token required")
    token = credentials.credentials
    # Keep logout routing identical to require_user: token shape selects exactly
    # one auth system; a custom-session failure never falls through to JWT.
    token_type = classify_bearer_token(token)
    if token_type == "custom_session":
        try:
            revoked = revoke_session_token(token)
        except Exception as exc:
            raise HTTPException(status_code=401, detail="Invalid or expired session") from exc
        return {"success": True, "server_revoked": revoked}
    if token_type == "supabase_jwt":
        return {"success": True, "server_revoked": False, "client_sign_out_required": True}
    raise HTTPException(status_code=401, detail="Invalid bearer token")


@app.post("/api/v1/chat/stream")
async def chat_stream(
    body: ChatRequest,
    provider_key: str | None = Header(default=None, alias="X-Satyam-Provider-Key"),
    identity: dict = Depends(require_user),
):
    if provider_key is not None and (not provider_key.strip() or len(provider_key) > 4096):
        raise HTTPException(400, "Invalid provider key header")
    _user_id = identity["user_id"]

    async def events():
        try:
            async for delta in stream_completion(body.message, body.response_style, provider_key, body.attachments):
                yield sse("delta", {"type": "delta", "delta": delta})
            yield sse("done", {"type": "done"})
            yield "data: [DONE]\n\n"
        except Exception:
            yield sse("error", {"type": "error", "message": "Generation failed. Please try again."})

    return StreamingResponse(
        events(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )
