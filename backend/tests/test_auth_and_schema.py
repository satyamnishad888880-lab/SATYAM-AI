from uuid import uuid4

import pytest
from fastapi import HTTPException
from fastapi.security import HTTPAuthorizationCredentials

from app import core
from app.schemas import ChatRequest
from app.service import digest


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
    monkeypatch.setattr(core, "auth_client", lambda: Client())
    credentials = HTTPAuthorizationCredentials(scheme="Bearer", credentials="verified-token")
    assert core.require_user(credentials) == {"user_id": "verified-user-id"}


def test_body_user_id_is_not_a_chat_schema_field():
    payload = ChatRequest.model_validate({
        "conversation_id": str(uuid4()),
        "message": "Namaste",
        "user_id": "attacker-controlled-id",
    })
    assert not hasattr(payload, "user_id")


def test_request_hash_is_stable():
    conversation_id = uuid4()
    assert digest(conversation_id, "hello") == digest(conversation_id, "hello")
    assert digest(conversation_id, "hello") != digest(conversation_id, "different")
