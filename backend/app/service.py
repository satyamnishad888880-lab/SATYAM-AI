import hashlib, json
from datetime import datetime, timedelta, timezone
from uuid import UUID
from fastapi import HTTPException
from app.core import settings
from app.db import db

def now():
    return datetime.now(timezone.utc)
def stamp(value):
    return value.isoformat()
def digest(conversation_id: UUID, message: str):
    raw = json.dumps({"conversation_id": str(conversation_id), "message": message}, sort_keys=True, separators=(",", ":"))
    return hashlib.sha256(raw.encode()).hexdigest()

class ChatService:
    def __init__(self):
        self.client = db()
        self.lease_seconds = settings().idempotency_lease_seconds

    def ensure_conversation(self, conversation_id: UUID, user_id: str):
        q = self.client.table("chat_conversations")
        found = q.select("id,user_id").eq("id", str(conversation_id)).maybe_single().execute().data
        if found:
            if found["user_id"] != user_id:
                raise HTTPException(404, "Conversation not found")
            return
        try:
            q.insert({"id": str(conversation_id), "user_id": user_id, "title": None}).execute()
        except Exception:
            # Concurrent create: re-read and accept only if the verified owner matches.
            found = q.select("id,user_id").eq("id", str(conversation_id)).maybe_single().execute().data
            if not found or found["user_id"] != user_id:
                raise HTTPException(404, "Conversation not found")

    def claim(self, user_id: str, key: str, conversation_id: UUID, message: str):
        if not key or len(key) > 200:
            raise HTTPException(400, "Valid Idempotency-Key header required")
        table, request_hash, current = self.client.table("chat_idempotency"), digest(conversation_id, message), now()
        try:
            table.insert({"user_id": user_id, "key": key, "request_hash": request_hash,
                          "status": "processing", "response_ref": None, "created_at": stamp(current)}).execute()
            return {"state": "claimed", "lease": stamp(current)}
        except Exception:
            pass
        row = table.select("request_hash,status,response_ref,created_at").eq("user_id", user_id).eq("key", key).maybe_single().execute().data
        if not row:
            raise HTTPException(503, "Could not reserve idempotency key")
        if row["request_hash"] != request_hash:
            raise HTTPException(409, "Idempotency key reused for a different request")
        if row["status"] == "completed":
            return {"state": "replay", "response_ref": row.get("response_ref")}
        try:
            old_time = datetime.fromisoformat(row["created_at"].replace("Z", "+00:00"))
        except (TypeError, ValueError):
            old_time = current
        if row["status"] == "processing" and old_time > current - timedelta(seconds=self.lease_seconds):
            raise HTTPException(409, "Request is already processing; retry after its lease")
        # CAS on prior created_at makes stale-lease reclamation single-winner.
        # The new created_at is the lease token; completion is fenced by it.
        reclaimed = table.update({"status": "processing", "response_ref": None, "created_at": stamp(current)}) \
            .eq("user_id", user_id).eq("key", key).eq("request_hash", request_hash) \
            .eq("status", row["status"]).eq("created_at", row["created_at"]).select("key").execute()
        if not reclaimed.data:
            raise HTTPException(409, "Another worker reclaimed this request; retry shortly")
        return {"state": "claimed", "lease": stamp(current)}

    def save_user(self, conversation_id: UUID, user_id: str, message: str):
        self.client.table("chat_messages").insert({"conversation_id": str(conversation_id),
            "user_id": user_id, "role": "user", "content": message}).execute()

    def replay(self, response_ref: str):
        if not response_ref:
            raise HTTPException(409, "Completed request has no response reference")
        row = self.client.table("chat_messages").select("content").eq("id", response_ref).maybe_single().execute().data
        if not row:
            raise HTTPException(409, "Saved response is unavailable")
        return row["content"]

    def complete(self, user_id: str, key: str, lease: str, conversation_id: UUID, answer: str):
        saved = self.client.table("chat_messages").insert({"conversation_id": str(conversation_id),
            "user_id": user_id, "role": "assistant", "content": answer}).select("id").execute()
        if not saved.data:
            raise RuntimeError("Assistant message persistence failed")
        assistant_id = saved.data[0]["id"]
        updated = self.client.table("chat_idempotency").update({"status": "completed", "response_ref": assistant_id}) \
            .eq("user_id", user_id).eq("key", key).eq("status", "processing").eq("created_at", lease).select("key").execute()
        if not updated.data:
            raise RuntimeError("Lease expired before completion; stale worker was fenced")

    def fail(self, user_id: str, key: str, lease: str):
        self.client.table("chat_idempotency").update({"status": "failed"}) \
            .eq("user_id", user_id).eq("key", key).eq("status", "processing").eq("created_at", lease).execute()
