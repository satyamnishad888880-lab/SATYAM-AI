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
    parsed = urlsplit(config.llm_base_url)
    safe_base_url = f"{parsed.scheme}://{parsed.hostname or 'configured'}{parsed.path}"
    logging.getLogger("satyam.provider").info(
        "LLM provider configured base_url=%s model=%s",
        safe_base_url, config.llm_model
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
            if failure.invalid_key:
                yield sse("error", {"type":"error","code":"INVALID_PROVIDER_KEY","message":"Bhai, Gemini API key sahi nahi lag rahi 😅 Settings mein key check karke dobara save karo."})
            else:
                yield sse("error", {"type":"error","code":"PROVIDER_ERROR","message":"Bhai, AI provider abhi response nahi de pa raha. Thodi der baad try karte hain."})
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
