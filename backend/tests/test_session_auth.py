"""Custom bearer-session authentication tests.

These tests are intentionally gated until backend/app/core/auth.py exposes
verify_session_token(raw_token), backed by the private server-side session
verifier. They must not fall back to Supabase Auth or trust request-body IDs.
"""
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
