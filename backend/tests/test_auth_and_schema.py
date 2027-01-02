from uuid import uuid4

import pytest
from fastapi import HTTPException
from fastapi.security import HTTPAuthorizationCredentials

from app import core
from app.core import auth
from app.schemas import ChatRequest
from app.service import ChatService, digest


def test_missing_bearer_is_rejected():
    with pytest.raises(HTTPException) as error:
        core.require_user(None)
    assert error.value.status_code == 401


def test_identity_is_derived_from_verified_supabase_user(monkeypatch):
    class Auth:
        def get_user(self, token):
            assert token == "verified-token"

            class User:
                id = "verified-user-id"

            class Response:
                user = User()

            return Response()

    class Client:
        auth = Auth()

    monkeypatch.setattr(auth, "auth_client", lambda: Client())
    credentials = HTTPAuthorizationCredentials(
        scheme="Bearer", credentials="verified-token"
    )
    assert core.require_user(credentials) == {"user_id": "verified-user-id"}


def test_body_user_id_is_not_a_chat_schema_field():
    payload = ChatRequest.model_validate({
        "conversation_id": str(uuid4()),
        "message": "Namaste",
        "user_id": "attacker-controlled-id",
    })
    assert not hasattr(payload, "user_id")
    assert payload.response_style == "adaptive"


def test_optional_response_style_is_validated():
    payload = ChatRequest.model_validate({
        "conversation_id": str(uuid4()),
        "message": "Explain this simply",
        "response_style": "concise",
    })
    assert payload.response_style == "concise"
    for style in ("focused", "playful", "flirty", "formal"):
        styled = ChatRequest.model_validate({"conversation_id": str(uuid4()), "message": "Use this vibe", "response_style": style})
        assert styled.response_style == style
    with pytest.raises(Exception):
        ChatRequest.model_validate({
            "conversation_id": str(uuid4()),
            "message": "Hello",
            "response_style": "invented",
        })


def test_request_hash_is_stable():
    conversation_id = uuid4()
    assert digest(conversation_id, "hello") == digest(conversation_id, "hello")
    assert digest(conversation_id, "hello") != digest(conversation_id, "different")


def test_stale_worker_cannot_write_or_complete_after_lease_reclaim():
    class RpcCall:
        def __init__(self, result):
            self.result = result

        def execute(self):
            return self.result

    class Result:
        data = None

    class Client:
        def __init__(self):
            self.rpc_calls = []

        def rpc(self, name, params):
            self.rpc_calls.append((name, params))
            # The SQL function returns no response ID when the lease token
            # no longer matches; it performs no message insert or completion.
            return RpcCall(Result())

        def table(self, name):
            raise AssertionError("Stale completion must not write via table().insert()")

    service = ChatService.__new__(ChatService)
    service.client = Client()

    with pytest.raises(RuntimeError, match="Lease expired"):
        service.complete(
            user_id="verified-user-id",
            key="same-request",
            lease="2026-12-25T00:00:00+00:00",
            conversation_id=uuid4(),
            answer="late answer from stale worker",
        )

    assert len(service.client.rpc_calls) == 1
    rpc_name, params = service.client.rpc_calls[0]
    assert rpc_name == "complete_chat_request"
    assert params["p_lease"] == "2026-12-25T00:00:00+00:00"

def test_custom_instructions_are_trimmed_and_bounded():
    payload = ChatRequest.model_validate({
        "conversation_id": str(uuid4()),
        "message": "Hello",
        "custom_instructions": "  Use concise headings.  ",
    })
    assert payload.custom_instructions == "Use concise headings."
    with pytest.raises(Exception):
        ChatRequest.model_validate({
            "conversation_id": str(uuid4()),
            "message": "Hello",
            "custom_instructions": "x" * 2001,
        })
