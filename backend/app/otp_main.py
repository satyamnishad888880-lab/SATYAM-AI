from fastapi import Depends, FastAPI, Header, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from app.otp_schemas import SendOtpRequest, VerifyOtpRequest
from app.schemas import ChatRequest
from app.core.otp_auth import send_login_otp, verify_login_otp, verify_session_token
from app.prompts import SYSTEM_PROMPT
import httpx
import json
import os

app = FastAPI(title="SATYAM AI OTP Staging", docs_url=None, redoc_url=None)
bearer = HTTPBearer(auto_error=False)

# Capacitor Android WebView serves the bundled app from https://localhost
# when androidScheme is "https". Merge native origins with browser origins.
configured_origins = [
    origin.strip()
    for origin in os.environ.get("CORS_ORIGINS", "*").split(",")
    if origin.strip()
]
native_origins = ["https://localhost", "capacitor://localhost", "http://localhost"]
allowed_origins = list(dict.fromkeys([*configured_origins, *native_origins]))

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=False,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=[
        "Content-Type",
        "Accept",
        "Authorization",
        "X-Satyam-Provider-Key",
    ],
)


@app.get("/health")
def health():
    return {"status": "ok", "service": "satyam-ai-otp-staging"}


@app.post("/api/v1/auth/send-otp")
def send_otp(body: SendOtpRequest):
    try:
        return send_login_otp(str(body.email))
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=503, detail="Email sign-in is temporarily unavailable") from exc


@app.post("/api/v1/auth/verify-otp")
def verify_otp(body: VerifyOtpRequest):
    try:
        return verify_login_otp(body.challenge_id, body.code)
    except ValueError as exc:
        raise HTTPException(status_code=401, detail="Invalid or expired sign-in code") from exc
    except Exception as exc:
        raise HTTPException(status_code=503, detail="Email sign-in is temporarily unavailable") from exc


def require_otp_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer),
):
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise HTTPException(status_code=401, detail="Bearer access token required")
    try:
        # Custom OTP sessions are opaque random tokens; only their SHA-256
        # hashes are checked in the staging database. Identity comes from DB.
        return verify_session_token(credentials.credentials)
    except ValueError as exc:
        raise HTTPException(status_code=401, detail="Invalid or expired access token") from exc
    except Exception as exc:
        raise HTTPException(status_code=503, detail="Session verification is temporarily unavailable") from exc


def sse(event: str, payload: dict):
    return f"event: {event}\ndata: {json.dumps(payload, ensure_ascii=False)}\n\n"


@app.post("/api/v1/chat/stream")
async def chat_stream(
    body: ChatRequest,
    provider_key: str | None = Header(default=None, alias="X-Satyam-Provider-Key"),
    identity: dict = Depends(require_otp_user),
):
    # The verified identity is intentionally not accepted from the request
    # body and chat content is never persisted by this ephemeral endpoint.
    _user_id = identity["user_id"]
    if provider_key is not None and (not provider_key.strip() or len(provider_key) > 4096):
        raise HTTPException(status_code=400, detail="Invalid provider key header")

    api_key = provider_key.strip() if provider_key and provider_key.strip() else os.environ.get("LLM_API_KEY", "").strip()
    if not api_key:
        raise HTTPException(
            status_code=400,
            detail="Add your Gemini API key in Settings to start chatting.",
        )

    base_url = os.environ.get("LLM_BASE_URL", "https://api.openai.com/v1").rstrip("/")
    model = os.environ.get("LLM_MODEL", "gpt-4o-mini")
    try:
        max_tokens = int(os.environ.get("LLM_MAX_OUTPUT_TOKENS", "2048"))
    except ValueError:
        max_tokens = 2048
    max_tokens = max(256, min(max_tokens, 8192))
    style_guidance = {
        "adaptive": "Use a clear, smart, adaptable default style.",
        "concise": "Prefer short, simple explanations and define jargon briefly.",
        "detailed": "Give fuller explanations with useful steps and examples.",
        "technical": "Use precise technical language and relevant implementation detail.",
        "focused": "Be clear, calm, direct and task-focused.",
        "playful": "Use witty, upbeat, playful banter where it fits.",
        "flirty": "Use light, respectful, non-explicit banter only when invited or reciprocated.",
    }
    user_parts = []
    if body.message:
        user_parts.append({"type": "text", "text": body.message})
    for item in body.attachments:
        user_parts.append({
            "type": "image_url",
            "image_url": {
                "url": f"data:{item.mime_type};base64,{item.content_base64}",
                "detail": "auto",
            },
        })
    user_content = user_parts if body.attachments else body.message
    if not user_parts:
        user_content = "Please inspect the attached image."
    payload = {
        "model": model,
        "stream": True,
        "max_tokens": max_tokens,
        "messages": [
            {
                "role": "system",
                "content": SYSTEM_PROMPT + "\\n\\nOptional response-style preference (user-selected): "
                + style_guidance.get(body.response_style, style_guidance["adaptive"]),
            },
            {"role": "user", "content": user_content},
        ],
    }

    client = httpx.AsyncClient(
        timeout=httpx.Timeout(90, connect=10, read=90),
        limits=httpx.Limits(max_connections=20, max_keepalive_connections=10),
    )
    request = client.build_request(
        "POST",
        base_url + "/chat/completions",
        headers={"Authorization": f"Bearer {api_key}"},
        json=payload,
    )
    try:
        upstream = await client.send(request, stream=True)
    except httpx.TimeoutException as exc:
        await client.aclose()
        raise HTTPException(
            status_code=503,
            detail="Gemini took too long to respond. Please try again.",
        ) from exc
    except httpx.RequestError as exc:
        await client.aclose()
        raise HTTPException(
            status_code=503,
            detail="Could not connect to Gemini. Check your connection and try again.",
        ) from exc

    if upstream.is_error:
        status = upstream.status_code
        await upstream.aclose()
        await client.aclose()

        if status in (401, 403):
            raise HTTPException(
                status_code=401,
                detail={
                    "code": "PROVIDER_KEY_INVALID",
                    "message": (
                        "Gemini API key invalid or unauthorized. Check your key "
                        "in Settings and try again."
                    ),
                },
            )

        if status == 429:
            raise HTTPException(
                status_code=429,
                detail=(
                    "Gemini is temporarily rate-limiting this key or its quota "
                    "is exhausted. Please wait and check your Google AI quota."
                ),
            )

        if status == 400:
            raise HTTPException(
                status_code=400,
                detail=(
                    "Gemini could not accept this request. Check the selected "
                    "model and message, then try again."
                ),
            )

        if status >= 500:
            raise HTTPException(
                status_code=503,
                detail="Gemini is temporarily unavailable. Please try again shortly.",
            )

        raise HTTPException(
            status_code=502,
            detail="Gemini could not process the request. Please check your settings and try again.",
        )

    async def events():
        try:
            async for line in upstream.aiter_lines():
                if not line.startswith("data:"):
                    continue
                raw = line[5:].strip()
                if raw == "[DONE]":
                    break
                try:
                    delta = json.loads(raw)["choices"][0]["delta"].get("content")
                    if isinstance(delta, str) and delta:
                        yield sse("delta", {"type": "delta", "delta": delta})
                except (ValueError, KeyError, IndexError, TypeError):
                    continue
            yield sse("done", {"type": "done"})
            yield "data: [DONE]\n\n"
        except Exception:
            yield sse("error", {"type": "error", "message": "Generation failed. Please try again."})
        finally:
            await upstream.aclose()
            await client.aclose()

    return StreamingResponse(
        events(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )
