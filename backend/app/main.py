import json
import re
from fastapi import Depends, FastAPI, Header, HTTPException, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, StreamingResponse
from app.auth_service import VerifiedSession, issue_session, logout as logout_session, send_otp, verify_otp
from app.core import require_user, settings
from app.db import db
from app.provider import close_provider_client, stream_completion
from app.schemas import ChatRequest

config = settings()
app = FastAPI(title="SATYAM AI API", version="0.2.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=config.allowed_origins,
    allow_credentials=True,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "Accept", "X-Satyam-Provider-Key"],
)

@app.middleware("http")
async def reject_disallowed_post_origins(request: Request, call_next):
    origin = request.headers.get("origin")
    if request.method == "POST" and origin and origin not in config.allowed_origins:
        return JSONResponse(status_code=403, content={"detail": "Origin is not allowed."})
    return await call_next(request)

@app.on_event("shutdown")
async def shutdown_provider_client():
    await close_provider_client()

@app.get("/health")
def health():
    return {"status": "ok", "service": "satyam-ai-backend"}

def sse(event: str, payload: dict):
    return f"event: {event}\ndata: {json.dumps(payload, ensure_ascii=False)}\n\n"

def valid_email(value: str):
    email = str(value or "").strip().lower()
    if len(email) > 254 or not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", email):
        raise HTTPException(422, "Enter a valid email address.")
    return email

@app.post("/api/auth/send-otp")
async def auth_send_otp(body: dict, request: Request):
    email = valid_email(body.get("email"))
    return await send_otp(email, request)

@app.post("/api/auth/verify-otp")
def auth_verify_otp(body: dict, response: Response):
    email = valid_email(body.get("email"))
    code = str(body.get("code") or "").strip()
    if not re.fullmatch(r"[0-9]{6}", code):
        raise HTTPException(422, "Enter the 6-digit code from your email.")
    user_id, verified_email = verify_otp(email, code)
    return issue_session(user_id, verified_email, response)

@app.get("/api/auth/me")
def auth_me(identity: VerifiedSession = Depends(require_user)):
    client = db()
    profile = client.table("player_profiles").select("*").eq("user_id", identity.user_id).maybe_single().execute().data
    preferences = client.table("player_preferences").select("*").eq("user_id", identity.user_id).maybe_single().execute().data
    return {"user": {"id": identity.user_id, "email": identity.email},
            "profile": profile, "preferences": preferences}

@app.post("/api/auth/logout")
def auth_logout(request: Request, response: Response):
    return logout_session(request, response)

@app.post("/api/v1/chat/stream")
async def chat_stream(
    body: ChatRequest,
    provider_key: str | None = Header(default=None, alias="X-Satyam-Provider-Key"),
    identity: VerifiedSession = Depends(require_user),
):
    if provider_key is not None and (not provider_key.strip() or len(provider_key) > 4096):
        raise HTTPException(400, "Invalid provider key header")

    # Chat intentionally remains ephemeral: do not call ChatService or persist
    # messages here. The verified identity dependency gates access to this route.

    async def events():
        try:
            async for delta in stream_completion(body.message, body.response_style, provider_key, body.attachments):
                yield sse("delta", {"type": "delta", "delta": delta})
            yield sse("done", {"type": "done"})
            yield "data: [DONE]\n\n"
        except Exception:
            yield sse("error", {"type": "error", "message": "Generation failed. Please try again."})

    return StreamingResponse(events(), media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})
