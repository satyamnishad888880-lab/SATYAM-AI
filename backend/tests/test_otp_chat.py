from fastapi import HTTPException
from fastapi.security import HTTPAuthorizationCredentials

from app import otp_main


def test_custom_otp_bearer_uses_verified_database_session(monkeypatch):
    monkeypatch.setattr(
        otp_main,
        "verify_session_token",
        lambda token: {"user_id": "verified-user-id"} if token == "valid-token" else (_ for _ in ()).throw(ValueError("invalid")),
    )
    credentials = HTTPAuthorizationCredentials(scheme="Bearer", credentials="valid-token")
    assert otp_main.require_otp_user(credentials) == {"user_id": "verified-user-id"}


def test_missing_bearer_is_rejected():
    try:
        otp_main.require_otp_user(None)
        assert False, "expected HTTP 401"
    except HTTPException as exc:
        assert exc.status_code == 401


def test_invalid_custom_otp_bearer_is_rejected(monkeypatch):
    monkeypatch.setattr(otp_main, "verify_session_token", lambda _token: (_ for _ in ()).throw(ValueError("invalid")))
    credentials = HTTPAuthorizationCredentials(scheme="Bearer", credentials="bad-token")
    try:
        otp_main.require_otp_user(credentials)
        assert False, "expected HTTP 401"
    except HTTPException as exc:
        assert exc.status_code == 401


def test_staging_openapi_registers_chat_stream():
    assert "/api/v1/chat/stream" in otp_main.app.openapi()["paths"]
    assert "/api/v1/auth/send-otp" in otp_main.app.openapi()["paths"]
    assert "/api/v1/auth/verify-otp" in otp_main.app.openapi()["paths"]
