import importlib
from uuid import uuid4

from fastapi import HTTPException
from fastapi.security import HTTPAuthorizationCredentials

from app.core.config import settings
from app.schemas import SendOtpRequest, VerifyOtpRequest


def _main(monkeypatch):
    monkeypatch.setenv("SUPABASE_URL", "https://example.supabase.co")
    monkeypatch.setenv("SUPABASE_ANON_KEY", "test-anon-key")
    monkeypatch.setenv("SUPABASE_SERVICE_ROLE_KEY", "test-service-role-key")
    monkeypatch.setenv("LLM_API_KEY", "test-llm-key")
    settings.cache_clear()
    return importlib.import_module("app.main")


def test_send_otp_returns_generic_message_and_challenge_id(monkeypatch):
    main = _main(monkeypatch)
    expected = {"challenge_id": str(uuid4()), "message": "If the address is eligible, a sign-in code has been sent."}
    monkeypatch.setattr(main, "send_login_otp", lambda _email: expected)
    try:
        response = main.send_otp(SendOtpRequest(email="person@example.test"))
        assert response == expected
    finally:
        settings.cache_clear()


def test_verify_otp_returns_bearer_session(monkeypatch):
    main = _main(monkeypatch)
    expected = {"access_token": "opaque-token", "token_type": "bearer", "user": {"id": "db-user"}}
    monkeypatch.setattr(main, "verify_login_otp", lambda challenge, code: expected)
    try:
        response = main.verify_otp(VerifyOtpRequest(challenge_id=str(uuid4()), code="123456"))
        assert response == expected
    finally:
        settings.cache_clear()


def test_logout_revokes_custom_token(monkeypatch):
    main = _main(monkeypatch)
    called = []
    monkeypatch.setattr(main, "revoke_session_token", lambda token: called.append(token) or True)
    credentials = HTTPAuthorizationCredentials(scheme="Bearer", credentials="A" * 43)
    try:
        assert main.logout(credentials) == {"success": True, "server_revoked": True}
        assert called == ["A" * 43]
    finally:
        settings.cache_clear()


def test_logout_requires_bearer(monkeypatch):
    main = _main(monkeypatch)
    try:
        try:
            main.logout(None)
        except HTTPException as exc:
            assert exc.status_code == 401
        else:
            raise AssertionError("Missing bearer must be rejected")
    finally:
        settings.cache_clear()



def test_logout_routes_custom_token_without_fixed_length(monkeypatch):
    main = _main(monkeypatch)
    called = []
    monkeypatch.setattr(main, "revoke_session_token", lambda token: called.append(token) or True)
    credentials = HTTPAuthorizationCredentials(scheme="Bearer", credentials="opaque-token")
    try:
        assert main.logout(credentials) == {"success": True, "server_revoked": True}
        assert called == ["opaque-token"]
    finally:
        settings.cache_clear()


def test_logout_jwt_requires_client_signout_and_does_not_revoke(monkeypatch):
    main = _main(monkeypatch)
    called = []
    monkeypatch.setattr(main, "revoke_session_token", lambda token: called.append(token) or True)
    credentials = HTTPAuthorizationCredentials(
        scheme="Bearer", credentials="header.payload.signature"
    )
    try:
        assert main.logout(credentials) == {
            "success": True,
            "server_revoked": False,
            "client_sign_out_required": True,
        }
        assert called == []
    finally:
        settings.cache_clear()


def test_logout_rejects_malformed_token_shape(monkeypatch):
    main = _main(monkeypatch)
    called = []
    monkeypatch.setattr(main, "revoke_session_token", lambda token: called.append(token) or True)
    credentials = HTTPAuthorizationCredentials(
        scheme="Bearer", credentials="header..signature"
    )
    try:
        try:
            main.logout(credentials)
        except HTTPException as exc:
            assert exc.status_code == 401
        else:
            raise AssertionError("Malformed token must be rejected")
        assert called == []
    finally:
        settings.cache_clear()
