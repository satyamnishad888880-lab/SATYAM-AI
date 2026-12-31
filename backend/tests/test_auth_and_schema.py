from uuid import uuid4
import pytest
from fastapi import HTTPException, Request
import inspect
from app import core
from app import auth_service
from app.schemas import ChatRequest
from app.service import ChatService, digest

def test_auth_dependency_uses_request_cookie_not_query_parameter():
    assert inspect.signature(core.require_user).parameters["request"].annotation is Request

def test_missing_sat_auth_cookie_is_rejected(monkeypatch):
    class Request:
        cookies = {}
    with pytest.raises(HTTPException) as error:
        core.require_user(Request())
    assert error.value.status_code == 401

def test_identity_is_derived_from_verified_satyam_session(monkeypatch):
    class Request:
        cookies = {"satyam_session": "signed-session"}
    monkeypatch.setattr(auth_service, "current_user", lambda request: {"user_id": "verified-user-id", "email": "user@example.com"})
    assert core.require_user(Request()) == {"user_id": "verified-user-id", "email": "user@example.com"}

def test_body_user_id_is_not_a_chat_schema_field():
    payload = ChatRequest.model_validate({
        "conversation_id": str(uuid4()), "message": "Namaste",
        "user_id": "attacker-controlled-id",
    })
    assert not hasattr(payload, "user_id")
    assert payload.response_style == "adaptive"

def test_optional_response_style_is_validated():
    payload = ChatRequest.model_validate({
        "conversation_id": str(uuid4()), "message": "Explain this simply",
        "response_style": "concise",
    })
    assert payload.response_style == "concise"
    for style in ("focused", "playful", "flirty"):
        styled = ChatRequest.model_validate({"conversation_id": str(uuid4()), "message": "Use this vibe", "response_style": style})
        assert styled.response_style == style
    with pytest.raises(Exception):
        ChatRequest.model_validate({
            "conversation_id": str(uuid4()), "message": "Hello",
            "response_style": "invented",
        })

def test_request_hash_is_stable():
    conversation_id = uuid4()
    assert digest(conversation_id, "hello") == digest(conversation_id, "hello")
    assert digest(conversation_id, "hello") != digest(conversation_id, "different")

def test_stale_worker_cannot_write_or_complete_after_lease_reclaim():
    class RpcCall:
        def execute(self):
            class Result:
                data = None
            return Result()
    class Client:
        def __init__(self): self.rpc_calls = []
        def rpc(self, name, params):
            self.rpc_calls.append((name, params))
            return RpcCall()
        def table(self, name):
            raise AssertionError("Stale completion must not write via table().insert()")
    service = ChatService.__new__(ChatService)
    service.client = Client()
    with pytest.raises(RuntimeError, match="Lease expired"):
        service.complete("verified-user-id", "same-request", "2026-12-25T00:00:00+00:00", uuid4(), "late answer")
    assert len(service.client.rpc_calls) == 1
    rpc_name, params = service.client.rpc_calls[0]
    assert rpc_name == "complete_chat_request"
    assert params["p_lease"] == "2026-12-25T00:00:00+00:00"
