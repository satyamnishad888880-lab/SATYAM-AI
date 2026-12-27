from __future__ import annotations

import base64
import hashlib
import hmac
import json
import os
import re
import threading
import time
from collections import defaultdict
from typing import Any

import httpx
from fastapi import FastAPI, Header, HTTPException, Request, Response
from pydantic import BaseModel, EmailStr

app = FastAPI(title="SATYAM AI Staging OTP Inbound Receiver", docs_url=None, redoc_url=None)
_lock = threading.Lock()
_messages: dict[str, list[dict[str, Any]]] = defaultdict(list)
_seen_events: dict[str, float] = {}
_CODE_RE = re.compile(r"Your SATYAM AI sign-in code is ([0-9]{6})", re.IGNORECASE)


def _required(name: str) -> str:
    value = os.environ.get(name, "").strip()
    if not value:
        raise HTTPException(status_code=503, detail="Receiver is not configured")
    return value


def _verify_svix(raw: bytes, headers: dict[str, str]) -> bool:
    secret = _required("RESEND_INBOUND_WEBHOOK_SECRET")
    if not secret.startswith("whsec_"):
        return False
    msg_id = headers.get("svix-id", "")
    timestamp = headers.get("svix-timestamp", "")
    signatures = headers.get("svix-signature", "")
    if not msg_id or not timestamp or not signatures:
        return False
    try:
        ts = int(timestamp)
        key = base64.b64decode(secret[6:] + "=" * (-len(secret[6:]) % 4))
    except Exception:
        return False
    if abs(time.time() - ts) > 300:
        return False
    signed = msg_id.encode() + b"." + timestamp.encode() + b"." + raw
    expected = base64.b64encode(hmac.new(key, signed, hashlib.sha256).digest()).decode()
    return any(
        part.startswith("v1,") and hmac.compare_digest(part[3:], expected)
        for part in signatures.split()
    )


def _addresses(value: Any) -> list[str]:
    if isinstance(value, str):
        return [value.strip().lower()]
    if isinstance(value, list):
        return [str(item).strip().lower() for item in value]
    return []


def _allowed_recipient(address: str) -> bool:
    domain = _required("E2E_INBOX_DOMAIN").lower().lstrip("@")
    prefix = _required("E2E_INBOX_LOCALPART_PREFIX").lower()
    if "@" not in address:
        return False
    local, actual_domain = address.rsplit("@", 1)
    return actual_domain == domain and local.startswith(prefix)


@app.get("/health")
def health():
    return {"status": "ok", "service": "satyam-ai-otp-inbound-staging"}


@app.post("/webhooks/resend")
async def resend_webhook(request: Request):
    raw = await request.body()
    header_map = {k.lower(): v for k, v in request.headers.items()}
    if not _verify_svix(raw, header_map):
        raise HTTPException(status_code=401, detail="Invalid webhook signature")
    try:
        event = json.loads(raw)
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid event")
    if event.get("type") != "email.received":
        return {"accepted": True, "ignored": True}

    data = event.get("data") or {}
    email_id = data.get("email_id")
    event_id = header_map.get("svix-id", "")
    if not email_id or not event_id:
        raise HTTPException(status_code=400, detail="Incomplete event")

    now = time.time()
    with _lock:
        if event_id in _seen_events:
            return {"accepted": True, "duplicate": True}
        for key in list(_seen_events):
            if now - _seen_events[key] > 600:
                del _seen_events[key]

    api_key = _required("RESEND_INBOUND_API_KEY")
    async with httpx.AsyncClient(timeout=12.0) as client:
        response = await client.get(
            f"https://api.resend.com/emails/receiving/{email_id}",
            headers={"Authorization": f"Bearer {api_key}"},
        )
    if response.is_error:
        raise HTTPException(status_code=502, detail="Could not retrieve received email")
    message = response.json()

    sender = str(message.get("from", "")).strip().lower()
    expected_sender = _required("E2E_EXPECTED_SENDER").lower()
    recipients = _addresses(message.get("to") or data.get("to"))
    if sender != expected_sender:
        return {"accepted": True, "ignored": True}
    allowed = [address for address in recipients if _allowed_recipient(address)]
    if not allowed:
        return {"accepted": True, "ignored": True}

    text_body = str(message.get("text") or "")
    match = _CODE_RE.search(text_body)
    if not match:
        return {"accepted": True, "ignored": True}

    # Store only the OTP and receive timestamp in memory. Never log email content.
    received_at = time.time()
    with _lock:
        for address in allowed:
            _messages[address].append({"code": match.group(1), "received_at": received_at})
            _messages[address] = [
                item for item in _messages[address]
                if received_at - item["received_at"] <= int(os.environ.get("E2E_EMAIL_TTL_SECONDS", "300"))
            ]
        _seen_events[event_id] = received_at
    return {"accepted": True}


class ClaimRequest(BaseModel):
    email: EmailStr
    after: float


@app.post("/internal/claim")
def claim_code(body: ClaimRequest, x_e2e_shared_secret: str = Header(default="")):
    expected = _required("E2E_WEBHOOK_SHARED_SECRET")
    if not hmac.compare_digest(x_e2e_shared_secret, expected):
        raise HTTPException(status_code=401, detail="Unauthorized")
    address = str(body.email).lower()
    if not _allowed_recipient(address):
        raise HTTPException(status_code=403, detail="Inbox is not allowed")
    now = time.time()
    with _lock:
        queue = _messages.get(address, [])
        queue = [item for item in queue if now - item["received_at"] <= int(os.environ.get("E2E_EMAIL_TTL_SECONDS", "300"))]
        match_index = next((i for i, item in enumerate(queue) if item["received_at"] >= body.after), None)
        if match_index is None:
            _messages[address] = queue
            return Response(status_code=204)
        item = queue.pop(match_index)
        _messages[address] = queue
    return {"code": item["code"], "received_at": item["received_at"]}
