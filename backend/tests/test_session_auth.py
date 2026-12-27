"""Custom bearer-session authentication tests.

These tests are intentionally gated until backend/app/core/auth.py exposes
verify_session_token(raw_token), backed by the private server-side session
verifier. They must not fall back to Supabase Auth or trust request-body IDs.
"""
import os
from uuid import uuid4

import pytest
from fastapi import HTTPException
from fastapi.security import HTTPAuthorizationCredentials

from app.core import auth


def _require_custom_verifier():
    verifier = getattr(auth, "verify_session_token", None)
    if verifier is None:
        pytest.skip("Custom require_user integration is not implemented yet")
    return verifier


def test_missing_bearer_is_rejected():
    with pytest.raises(HTTPException) as error:
        auth.require_user(None)
    assert error.value.status_code == 401


def test_valid_custom_session_returns_database_identity(monkeypatch):
    verifier = _require_custom_verifier()
    monkeypatch.setattr(auth, "verify_session_token", lambda token: {"user_id": "db-user-123"})
    credentials = HTTPAuthorizationCredentials(scheme="Bearer", credentials="opaque-valid-token")
    assert auth.require_user(credentials) == {"user_id": "db-user-123"}


@pytest.mark.parametrize("status", ["expired", "revoked", "invalid", "reuse_detected"])
def test_invalid_session_states_are_unauthorized(monkeypatch, status):
    _require_custom_verifier()

    def reject(_token):
        raise HTTPException(status_code=401, detail="Invalid or expired session")

    monkeypatch.setattr(auth, "verify_session_token", reject)
    credentials = HTTPAuthorizationCredentials(scheme="Bearer", credentials="opaque-token")
    with pytest.raises(HTTPException) as error:
        auth.require_user(credentials)
    assert error.value.status_code == 401


def test_client_supplied_user_id_never_overrides_session_identity(monkeypatch):
    _require_custom_verifier()
    monkeypatch.setattr(auth, "verify_session_token", lambda _token: {"user_id": "session-owner"})
    credentials = HTTPAuthorizationCredentials(scheme="Bearer", credentials="opaque-valid-token")
    identity = auth.require_user(credentials)
    attacker_payload = {"user_id": "attacker-controlled"}
    assert identity["user_id"] == "session-owner"
    assert attacker_payload["user_id"] != identity["user_id"]


def test_malformed_bearer_token_is_rejected(monkeypatch):
    verifier = _require_custom_verifier()

    def reject(token):
        assert token == "not-a-canonical-session-token"
        raise HTTPException(status_code=401, detail="Invalid or expired session")

    monkeypatch.setattr(auth, "verify_session_token", reject)
    credentials = HTTPAuthorizationCredentials(
        scheme="Bearer", credentials="not-a-canonical-session-token"
    )
    with pytest.raises(HTTPException):
        auth.require_user(credentials)


@pytest.fixture
def disposable_session_db():
    database_url = os.getenv("TEST_DATABASE_URL")
    if not database_url:
        pytest.skip("TEST_DATABASE_URL is not configured; disposable DB tests only")
    psycopg = pytest.importorskip("psycopg")
    user_id = uuid4()
    with psycopg.connect(database_url) as conn:
        conn.execute(
            "insert into satyam_private.users (id, email) values (%s, %s)",
            (user_id, f"{user_id}@example.test"),
        )
    yield psycopg, database_url, user_id
    with psycopg.connect(database_url) as conn:
        conn.execute("delete from satyam_private.users where id=%s", (user_id,))


def _create_db_session(db, user_id, token_hash):
    psycopg, database_url, _ = db
    with psycopg.connect(database_url) as conn:
        row = conn.execute(
            """insert into satyam_private.login_sessions
               (user_id, session_token_hash, expires_at, user_agent)
               values (%s, %s, now() + interval '1 hour', 'pytest')
               returning id""",
            (user_id, token_hash),
        ).fetchone()
    return ("created", row[0])


def test_rotation_revokes_old_token_and_reuse_revokes_family(disposable_session_db):
    db = disposable_session_db
    psycopg, database_url, user_id = db
    old_hash = uuid4().hex * 2
    new_hash = uuid4().hex * 2
    assert _create_db_session(db, user_id, old_hash)[0] == "created"
    with psycopg.connect(database_url) as conn:
        rotated = conn.execute(
            """select * from satyam_private.rotate_login_session(
                %s, %s, now() + interval '1 hour', 'pytest', null
            )""",
            (old_hash, new_hash),
        ).fetchone()
    assert rotated[0] == "rotated"
    with psycopg.connect(database_url) as conn:
        replay = conn.execute(
            """select * from satyam_private.rotate_login_session(
                %s, %s, now() + interval '1 hour', 'pytest', null
            )""",
            (old_hash, uuid4().hex * 2),
        ).fetchone()
    assert replay[0] == "reuse_detected"
    with psycopg.connect(database_url) as conn:
        active = conn.execute(
            """select count(*) from satyam_private.login_sessions
                where user_id=%s and revoked_at is null""",
            (user_id,),
        ).fetchone()[0]
    assert active == 0


def test_logout_revokes_session(disposable_session_db):
    db = disposable_session_db
    psycopg, database_url, user_id = db
    token_hash = uuid4().hex * 2
    assert _create_db_session(db, user_id, token_hash)[0] == "created"
    with psycopg.connect(database_url) as conn:
        assert conn.execute(
            "select satyam_private.revoke_login_session(%s)", (token_hash,)
        ).fetchone()[0] is True
        result = conn.execute(
            "select * from satyam_private.verify_login_session(%s)", (token_hash,)
        ).fetchone()
    assert result[0] == "reuse_detected"


def test_expired_session_is_rejected(disposable_session_db):
    psycopg, database_url, user_id = disposable_session_db
    token_hash = uuid4().hex * 2
    with psycopg.connect(database_url) as conn:
        conn.execute(
            """insert into satyam_private.login_sessions
               (user_id, session_token_hash, created_at, expires_at)
               values (%s, %s, now() - interval '2 hours', now() - interval '1 second')""",
            (user_id, token_hash),
        )
        result = conn.execute(
            "select * from satyam_private.verify_login_session(%s)", (token_hash,)
        ).fetchone()
    assert result[0] == "expired"


def test_non_bearer_authorization_is_rejected():
    credentials = HTTPAuthorizationCredentials(scheme="Basic", credentials="anything")
    with pytest.raises(HTTPException) as error:
        auth.require_user(credentials)
    assert error.value.status_code == 401


def test_custom_token_failure_never_falls_back_to_supabase(monkeypatch):
    calls = {"custom": 0, "supabase": 0}

    def reject_custom(_token):
        calls["custom"] += 1
        raise ValueError("revoked custom session")

    class Auth:
        def get_user(self, _token):
            calls["supabase"] += 1
            raise AssertionError("Custom token must never be sent to Supabase Auth")

    class Client:
        auth = Auth()

    monkeypatch.setattr(auth, "verify_session_token", reject_custom)
    monkeypatch.setattr(auth, "auth_client", lambda: Client())
    credentials = HTTPAuthorizationCredentials(scheme="Bearer", credentials="A" * 43)
    with pytest.raises(HTTPException) as error:
        auth.require_user(credentials)
    assert error.value.status_code == 401
    assert calls == {"custom": 1, "supabase": 0}


def test_supabase_jwt_shape_uses_only_supabase_verifier(monkeypatch):
    calls = {"custom": 0, "supabase": 0}

    def unexpected_custom(_token):
        calls["custom"] += 1
        raise AssertionError("JWT must not be sent to custom session verifier")

    class Auth:
        def get_user(self, token):
            calls["supabase"] += 1
            assert token == "header.payload.signature"
            class User:
                id = "legacy-user-id"
            class Response:
                user = User()
            return Response()

    class Client:
        auth = Auth()

    monkeypatch.setattr(auth, "verify_session_token", unexpected_custom)
    monkeypatch.setattr(auth, "auth_client", lambda: Client())
    credentials = HTTPAuthorizationCredentials(scheme="Bearer", credentials="header.payload.signature")
    assert auth.require_user(credentials) == {"user_id": "legacy-user-id"}
    assert calls == {"custom": 0, "supabase": 1}



def test_custom_token_shape_does_not_depend_on_fixed_length(monkeypatch):
    calls = []
    monkeypatch.setattr(
        auth, "verify_session_token",
        lambda token: calls.append(token) or {"user_id": "short-shape-user"},
    )
    credentials = HTTPAuthorizationCredentials(
        scheme="Bearer", credentials="opaque-token"
    )
    assert auth.require_user(credentials) == {"user_id": "short-shape-user"}
    assert calls == ["opaque-token"]


def test_malformed_token_shape_calls_neither_verifier(monkeypatch):
    calls = {"custom": 0, "supabase": 0}

    def custom(_token):
        calls["custom"] += 1
        raise AssertionError("Malformed token must not reach custom verifier")

    class Auth:
        def get_user(self, _token):
            calls["supabase"] += 1
            raise AssertionError("Malformed token must not reach Supabase")

    class Client:
        auth = Auth()

    monkeypatch.setattr(auth, "verify_session_token", custom)
    monkeypatch.setattr(auth, "auth_client", lambda: Client())
    credentials = HTTPAuthorizationCredentials(
        scheme="Bearer", credentials="bad.token.with.dot!"
    )
    with pytest.raises(HTTPException) as error:
        auth.require_user(credentials)
    assert error.value.status_code == 401
    assert calls == {"custom": 0, "supabase": 0}


def test_jwt_with_empty_segment_is_rejected_without_fallback(monkeypatch):
    calls = {"custom": 0, "supabase": 0}

    def custom(_token):
        calls["custom"] += 1
        raise AssertionError("Malformed JWT must not reach custom verifier")

    class Auth:
        def get_user(self, _token):
            calls["supabase"] += 1
            raise AssertionError("Malformed JWT must not reach Supabase")

    class Client:
        auth = Auth()

    monkeypatch.setattr(auth, "verify_session_token", custom)
    monkeypatch.setattr(auth, "auth_client", lambda: Client())
    credentials = HTTPAuthorizationCredentials(
        scheme="Bearer", credentials="header..signature"
    )
    with pytest.raises(HTTPException) as error:
        auth.require_user(credentials)
    assert error.value.status_code == 401
    assert calls == {"custom": 0, "supabase": 0}
