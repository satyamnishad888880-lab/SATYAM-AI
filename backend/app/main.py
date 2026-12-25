import json
from uuid import UUID
from fastapi import Depends, FastAPI, Header, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from starlette.concurrency import run_in_threadpool
from app.core import require_user, settings
from app.provider import stream_completion
from app.schemas import ChatRequest
from app.service import ChatService

config = settings()
app = FastAPI(title="SATYAM AI API", version="0.1.0")
app.add_middleware(CORSMiddleware, allow_origins=config.allowed_origins, allow_credentials=True,
                   allow_methods=["GET", "POST", "OPTIONS"],
                   allow_headers=["Authorization", "Content-Type", "Idempotency-Key", "Accept"])

@app.get("/health")
def health():
    return {"status": "ok", "service": "satyam-ai-backend"}

def sse(event: str, payload: dict):
    return f"event: {event}\\ndata: {json.dumps(payload, ensure_ascii=False)}\\n\\n"

@app.post("/api/v1/chat/stream")
async def chat_stream(body: ChatRequest,
                      idempotency_key: str | None = Header(default=None, alias="Idempotency-Key"),
                      identity: dict = Depends(require_user)):
    # Never accept identity from the JSON body. It is derived from verified Supabase Auth.
    user_id = identity["user_id"]
    if body.attachments:
        raise HTTPException(422, "Attachments are not enabled in this starter")
    service = ChatService()
    await run_in_threadpool(service.ensure_conversation, body.conversation_id, user_id)
    claim = await run_in_threadpool(service.claim, user_id, idempotency_key or "", body.conversation_id, body.message)

    async def events():
        if claim["state"] == "replay":
            answer = await run_in_threadpool(service.replay, claim.get("response_ref"))
            yield sse("delta", {"type": "delta", "delta": answer})
            yield sse("done", {"type": "done"})
            yield "data: [DONE]\\n\\n"
            return
        lease, parts = claim["lease"], []
        try:
            await run_in_threadpool(service.save_user, body.conversation_id, user_id, body.message)
            async for delta in stream_completion(body.message):
                parts.append(delta)
                yield sse("delta", {"type": "delta", "delta": delta})
            await run_in_threadpool(service.complete, user_id, idempotency_key or "", lease,
                                    body.conversation_id, "".join(parts))
            yield sse("done", {"type": "done"})
            yield "data: [DONE]\\n\\n"
        except Exception:
            await run_in_threadpool(service.fail, user_id, idempotency_key or "", lease)
            yield sse("error", {"type": "error", "message": "Generation failed. Retry using the same idempotency key."})

    return StreamingResponse(events(), media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})
