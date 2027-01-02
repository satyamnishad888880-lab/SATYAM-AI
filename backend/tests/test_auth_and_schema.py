from uuid import uuid4
import inspect
from types import SimpleNamespace
import pytest
from fastapi import HTTPException, Request, Response
from app import core
from app import auth_service
from app.auth_service import VerifiedSession
from app.schemas import ChatRequest
from app.service import ChatService, digest


def test_auth_dependency_uses_request_cookie_not_query_parameter():
    assert inspect.signature(core.require_user).parameters["request"].annotation is Request


def test_missing_sat_auth_cookie_is_rejected(monkeypatch):
    class FakeRequest:
        cookies = {}
    with pytest.raises(HTTPException) as error:
        core.require_user(FakeRequest())
    assert error.value.status_code == 401


def test_identity_is_derived_from_verified_satyam_session(monkeypatch):
    expected = VerifiedSession("verified-user-id", "user@example.com", "session-123")
    class FakeRequest:
        cookies = {"satyam_session": "signed-session"}
    monkeypatch.setattr(auth_service, "current_user", lambda request: expected)
    assert core.require_user(FakeRequest()) is expected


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


def test_complete_rpc_rejects_raw_user_id_and_uses_verified_identity():
    class RpcCall:
        def execute(self):
            return SimpleNamespace(data=[{"complete_chat_request": str(uuid4())}])
    class Client:
        def __init__(self): self.calls = []
        def rpc(self, name, params):
            self.calls.append((name, params))
            return RpcCall()
    service = ChatService.__new__(ChatService)
    service.client = Client()
    conversation_id = uuid4()
    with pytest.raises(HTTPException) as error:
        service.complete("attacker-controlled-id", "key", "lease", conversation_id, "answer")
    assert error.value.status_code == 401
    assert service.client.calls == []

    identity = VerifiedSession("verified-user-id", "user@example.com", "session-123")
    service.complete(identity, "key", "lease", conversation_id, "answer")
    name, params = service.client.calls[0]
    assert name == "complete_chat_request"
    assert params["p_user_id"] == identity.user_id


def test_stale_worker_cannot_write_or_complete_after_lease_reclaim():
    class RpcCall:
        def execute(self):
            return SimpleNamespace(data=None)
    class Client:
        def __init__(self): self.rpc_calls = []
        def rpc(self, name, params):
            self.rpc_calls.append((name, params))
            return RpcCall()
        def table(self, name):
            raise AssertionError("Stale completion must not write via table().insert()")
    service = ChatService.__new__(ChatService)
    service.client = Client()
    identity = VerifiedSession("verified-user-id", "user@example.com", "session-123")
    with pytest.raises(RuntimeError, match="Lease expired"):
        service.complete(identity, "same-request", "2026-12-25T00:00:00+00:00", uuid4(), "late answer")
    assert len(service.client.rpc_calls) == 1
    rpc_name, params = service.client.rpc_calls[0]
    assert rpc_name == "complete_chat_request"
    assert params["p_user_id"] == identity.user_id
    assert params["p_lease"] == "2026-12-25T00:00:00+00:00"


def test_verify_session_rejects_revoked_or_missing_session(monkeypatch):
    class Query:
        def select(self, *_): return self
        def eq(self, *_): return self
        def is_(self, *_): return self
        def gt(self, *_): return self
        def maybe_single(self): return self
        def execute(self): return SimpleNamespace(data=None)
    class FakeDB:
        def table(self, name):
            assert name == "sessions"
            return Query()
    monkeypatch.setattr(auth_service, "settings", lambda: SimpleNamespace(session_signing_key="test-session-key-long-enough-for-hs256"))
    monkeypatch.setattr(auth_service, "_admin", lambda: FakeDB())
    import jwt
    from datetime import datetime, timedelta, timezone
    now = datetime.now(timezone.utc)
    token = jwt.encode({
        "sub": "verified-user-id", "email": "user@example.com", "sid": "session-123",
        "iss": "satyam-ai", "aud": "satyam-ai", "iat": now, "exp": now + timedelta(minutes=5),
    }, "test-session-key-long-enough-for-hs256", algorithm="HS256")
    with pytest.raises(HTTPException) as error:
        auth_service.verify_session(token)
    assert error.value.status_code == 401


def test_verify_session_accepts_only_live_unrevoked_db_row(monkeypatch):
    class Query:
        def select(self, *_): return self
        def eq(self, *_): return self
        def is_(self, *_): return self
        def gt(self, *_): return self
        def maybe_single(self): return self
        def execute(self): return SimpleNamespace(data={"session_id": "session-123"})
    class FakeDB:
        def table(self, name):
            assert name == "sessions"
            return Query()
    monkeypatch.setattr(auth_service, "settings", lambda: SimpleNamespace(session_signing_key="test-session-key-long-enough-for-hs256"))
    monkeypatch.setattr(auth_service, "_admin", lambda: FakeDB())
    import jwt
    from datetime import datetime, timedelta, timezone
    now = datetime.now(timezone.utc)
    token = jwt.encode({
        "sub": "verified-user-id", "email": "user@example.com", "sid": "session-123",
        "iss": "satyam-ai", "aud": "satyam-ai", "iat": now, "exp": now + timedelta(minutes=5),
    }, "test-session-key-long-enough-for-hs256", algorithm="HS256")
    identity = auth_service.verify_session(token)
    assert identity == VerifiedSession("verified-user-id", "user@example.com", "session-123")



def test_repeat_verified_signup_resolves_to_same_canonical_uuid(monkeypatch):
    from datetime import datetime, timedelta, timezone

    stable_id = str(uuid4())
    upserts = []

    class Query:
        def __init__(self, table):
            self.table_name = table
            self.values = None
            self.conflict = None
        def select(self, *_): return self
        def eq(self, *_): return self
        def maybe_single(self): return self
        def single(self): return self
        def upsert(self, values, on_conflict=None):
            self.values = values
            self.conflict = on_conflict
            upserts.append((self.table_name, values, on_conflict))
            return self
        def execute(self):
            if self.table_name == "otp_codes":
                return SimpleNamespace(data={
                    "code_salt": "salt",
                    "expires_at": (datetime.now(timezone.utc) + timedelta(minutes=5)).isoformat(),
                    "attempts": 0,
                    "consumed_at": None,
                })
            return SimpleNamespace(data={"id": stable_id, "email": "user@example.com"})

    class FakeDB:
        def table(self, name): return Query(name)
        def rpc(self, name, params):
            assert name == "consume_satyam_otp_code"
            return SimpleNamespace(execute=lambda: SimpleNamespace(data=[{"result": "verified"}]))

    monkeypatch.setattr(auth_service, "_admin", lambda: FakeDB())
    monkeypatch.setattr(auth_service, "_otp_digest", lambda code, salt: "candidate-hash")
    first = auth_service.verify_otp("user@example.com", "123456")
    second = auth_service.verify_otp("user@example.com", "654321")
    assert first == second == (stable_id, "user@example.com")
    assert len(upserts) == 2
    assert all(item[0] == "users" and item[2] == "email" for item in upserts)



def test_invalid_signed_session_token_is_rejected(monkeypatch):
    monkeypatch.setattr(auth_service, "settings", lambda: SimpleNamespace(session_signing_key="test-session-key-long-enough-for-hs256"))
    with pytest.raises(HTTPException) as error:
        auth_service.verify_session("not-a-valid-jwt")
    assert error.value.status_code == 401


def test_session_cookie_is_cross_site_secure_and_httponly(monkeypatch):
    class Query:
        def insert(self, _): return self
        def execute(self): return SimpleNamespace(data=None)
    class FakeDB:
        def table(self, _): return Query()

    monkeypatch.setattr(auth_service, "settings", lambda: SimpleNamespace(
        session_signing_key="test-session-key-long-enough-for-hs256",
        session_ttl_days=30,
    ))
    monkeypatch.setattr(auth_service, "_admin", lambda: FakeDB())

    response = Response()
    auth_service.issue_session("user-id", "user@example.com", response)
    cookie = response.headers["set-cookie"].lower()
    assert "samesite=none" in cookie
    assert "secure" in cookie and "httponly" in cookie

    class FakeRequest:
        cookies = {}
    cleared = Response()
    auth_service.logout(FakeRequest(), cleared)
    cookie = cleared.headers["set-cookie"].lower()
    assert "samesite=none" in cookie
    assert "secure" in cookie and "httponly" in cookie
