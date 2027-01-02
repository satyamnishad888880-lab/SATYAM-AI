import json
import logging
from urllib.parse import urlsplit
from fastapi import Depends, FastAPI, Header, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from app.core import require_user, settings
from app.provider import ProviderFailure, close_provider_client, stream_completion
from app.schemas import ChatRequest

config = settings()
app = FastAPI(title="SATYAM AI API", version="0.1.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=config.allowed_origins,
    allow_credentials=True,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "Accept", "X-Satyam-Provider-Key"],
)

@app.on_event("startup")
async def log_provider_configuration():
    # Provider endpoint/model are operational metadata; never log credentials.
    import logging
    logger = logging.getLogger("satyam.provider")
    for provider_name, base_url, model in (
        ("Gemini BYOK", config.gemini_base_url, config.gemini_model),
        ("Server LLM", config.llm_base_url, config.llm_model),
    ):
        parsed = urlsplit(base_url)
        safe_base_url = f"{parsed.scheme}://{parsed.hostname or 'configured'}{parsed.path}"
        logger.info(
            "Provider configured name=%s base_url=%s model=%s",
            provider_name, safe_base_url, model,
        )

@app.on_event("shutdown")
async def shutdown_provider_client():
    await close_provider_client()

@app.get("/health")
def health():
    return {"status": "ok", "service": "satyam-ai-backend"}

def sse(event: str, payload: dict):
    return f"event: {event}\ndata: {json.dumps(payload, ensure_ascii=False)}\n\n"

@app.post("/api/v1/chat/stream")
async def chat_stream(
    body: ChatRequest,
    provider_key: str | None = Header(default=None, alias="X-Satyam-Provider-Key"),
    identity: dict = Depends(require_user),
):
    if provider_key is not None and (not provider_key.strip() or len(provider_key) > 4096):
        raise HTTPException(400, "Invalid provider key header")
    _user_id = identity["user_id"]
    logging.getLogger("satyam.provider").info("chat request provider_key_header_present=%s", bool(provider_key))

    async def events():
        try:
            async for delta in stream_completion(body.message, body.response_style, provider_key, body.attachments, body.custom_instructions):
                yield sse("delta", {"type": "delta", "delta": delta})
            yield sse("done", {"type": "done"})
            yield "data: [DONE]\n\n"
        except ProviderFailure as failure:
            messages = {
                "invalid_key": ("INVALID_PROVIDER_KEY", "Gemini API key invalid hai. Settings mein key check karke dobara save karo."),
                "model": ("PROVIDER_MODEL_ERROR", "Gemini model ya request configuration valid nahi lag rahi. Provider model settings check karo."),
                "quota": ("PROVIDER_QUOTA_EXCEEDED", "AI provider ki quota ya rate limit reach ho gayi hai. Thodi der baad try karo."),
                "timeout": ("PROVIDER_TIMEOUT", "AI provider response mein zyada time le raha hai. Please retry karo."),
                "unavailable": ("PROVIDER_UNAVAILABLE", "AI provider temporarily unavailable hai. Please thodi der baad retry karo."),
                "request": ("PROVIDER_REQUEST_ERROR", "AI provider ne request reject ki. Provider configuration check karo."),
            }
            code, message = messages.get(failure.category, messages["request"])
            yield sse("error", {"type": "error", "code": code, "message": message})
        except Exception as exc:
            logging.getLogger("satyam.provider").error(
                "Unexpected chat stream failure exception_type=%s", type(exc).__name__
            )
            yield sse("error", {"type": "error", "code":"GENERATION_FAILED", "message": "Generation failed. Please try again."})

    return StreamingResponse(
        events(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )
