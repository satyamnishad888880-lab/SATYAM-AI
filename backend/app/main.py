import json
from fastapi import Depends, FastAPI, Header, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from app.core import require_user, settings
from app.provider import close_provider_client, stream_completion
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


@app.on_event("shutdown")
async def shutdown_provider_client():
    await close_provider_client()


@app.get("/health")
def health():
    return {"status": "ok", "service": "satyam-ai-backend"}


def sse(event: str, payload: dict):
    return f"event: {event}\\ndata: {json.dumps(payload, ensure_ascii=False)}\\n\\n"


@app.post("/api/v1/chat/stream")
async def chat_stream(
    body: ChatRequest,
    provider_key: str | None = Header(default=None, alias="X-Satyam-Provider-Key"),
    identity: dict = Depends(require_user),
):
    if provider_key is not None and (not provider_key.strip() or len(provider_key) > 4096):
        raise HTTPException(400, "Invalid provider key header")

    # BYOK is request-scoped and takes precedence over the optional server
    # fallback. Never persist or log the supplied credential.
    effective_key = provider_key.strip() if provider_key else config.llm_api_key
    if not effective_key:
        raise HTTPException(
            status_code=503,
            detail="No LLM provider key is configured. Add a provider key in Settings or configure the server fallback.",
        )

    # Identity is verified by Supabase Auth. Chat content and image bytes are
    # not persisted by this route.
    _user_id = identity["user_id"]

    async def events():
        try:
            async for delta in stream_completion(
                body.message, body.response_style, provider_key, body.attachments
            ):
                yield sse("delta", {"type": "delta", "delta": delta})
            yield sse("done", {"type": "done"})
            yield "data: [DONE]\\n\\n"
        except Exception:
            yield sse("error", {"type": "error", "message": "Generation failed. Please try again."})

    return StreamingResponse(
        events(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )
