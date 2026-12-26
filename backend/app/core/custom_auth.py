"""Draft-only custom email OTP and opaque session service.

Requires a private PostgreSQL connection string. Never expose DATABASE_URL,
OTP_PEPPER, RESEND_API_KEY, or raw session tokens to the browser or logs.
"""
from __future__ import annotations

import secrets
from uuid import uuid4
from datetime import datetime, timedelta, timezone
from email_validator import validate_email, EmailNotValidError
import httpx
import psycopg
from psycopg.rows import dict_row

from app.core.config import settings
from app.core.otp_crypto import issue_session_token, otp_hmac, hash_session_token

GENERIC_SEND_RESPONSE = {"message": "If the address is eligible, a sign-in code has been sent."}


def _config():
    cfg = settings()
    required = {
        "DATABASE_URL": cfg.database_url,
        "OTP_PEPPER": cfg.otp_pepper,
        "RESEND_API_KEY": cfg.resend_api_key,
        "RESEND_FROM_EMAIL": cfg.resend_from_email,
    }
    missing = [name for name, value in required.items() if not value]
    if missing:
        raise RuntimeError("Custom OTP service is not configured: " + ", ".join(missing))
    return cfg


def _connect():
    cfg = _config()
    return psycopg.connect(cfg.database_url, row_factory=dict_row)


def normalize_email(value: str) -> str:
    try:
        return validate_email(value.strip(), check_deliverability=False).normalized.lower()
    except (EmailNotValidError, AttributeError):
        raise ValueError("Enter a valid email address")


def send_login_otp(email: str) -> dict:
    cfg = _config()
    normalized = normalize_email(email)
    code = f"{secrets.randbelow(1_000_000):06d}"
    digest = otp_hmac(code, cfg.otp_pepper.encode("utf-8"))
    challenge_id = uuid4()

    # Reserve quota and create the challenge in one PostgreSQL transaction.
    # A generic response prevents account-existence disclosure.
    with _connect() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "select satyam_private.reserve_daily_otp_quota(%s) as allowed",
                (normalized,),
            )
            quota = cur.fetchone()["allowed"]
            cur.execute(
                "select id from satyam_private.users where email_normalized=%s and status='active'",
                (normalized,),
            )
            user = cur.fetchone()
            if not quota or not user:
                return {"challenge_id": str(challenge_id), **GENERIC_SEND_RESPONSE}
            cur.execute(
                """insert into satyam_private.otp_verifications
                   (id, user_id, email_normalized, purpose, otp_hash, expires_at)
                   values (%s, %s, %s, 'login', %s, now() + interval '2 minutes')""",
                (challenge_id, user["id"], normalized, digest),
            )

    # Provider failure is deliberately generic to the caller. The reserved
    # quota is not refunded, preventing repeated provider-failure abuse.
    response = httpx.post(
        "https://api.resend.com/emails",
        headers={"Authorization": f"Bearer {cfg.resend_api_key}", "Content-Type": "application/json"},
        json={
            "from": cfg.resend_from_email,
            "to": [normalized],
            "subject": "Your SATYAM AI sign-in code",
            "text": f"Your SATYAM AI sign-in code is {code}. It expires in 2 minutes. Do not share it.",
        },
        timeout=15.0,
    )
    if response.is_error:
        with _connect() as conn:
            conn.execute(
                """update satyam_private.otp_verifications
                      set locked_at=clock_timestamp()
                    where id=%s and consumed_at is null""",
                (challenge_id,),
            )
        return {"challenge_id": str(challenge_id), **GENERIC_SEND_RESPONSE}
    return {"challenge_id": str(challenge_id), **GENERIC_SEND_RESPONSE}


def verify_login_otp(challenge_id: str, code: str) -> dict:
    cfg = _config()
    if len(code) != 6 or not code.isascii() or not code.isdigit():
        raise ValueError("Invalid or expired sign-in code")
    try:
        challenge_uuid = __import__("uuid").UUID(challenge_id)
    except (ValueError, TypeError, AttributeError):
        raise ValueError("Invalid or expired sign-in code")

    issued = issue_session_token()
    candidate_hash = otp_hmac(code, cfg.otp_pepper.encode("utf-8"))
    expires_at = datetime.now(timezone.utc) + timedelta(days=cfg.session_ttl_days)

    # One SQL function call; OTP consumption and session insert commit/rollback
    # together. Raw bearer token is never sent to PostgreSQL.
    with _connect() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """select * from satyam_private.verify_otp_and_create_session(
                    %s, %s, %s, %s, %s, %s
                )""",
                (
                    challenge_uuid,
                    candidate_hash,
                    issued.token_hash,
                    expires_at,
                    None,
                    None,
                ),
            )
            result = cur.fetchone()
    if not result or result["result"] != "verified":
        raise ValueError("Invalid or expired sign-in code")
    return {
        "access_token": issued.raw_token,
        "token_type": "bearer",
        "expires_at": expires_at.isoformat(),
        "user": {"id": str(result["verified_user_id"]), "email": result["verified_email"]},
    }


def verify_session_token(raw_token: str) -> dict:
    # Hashing validates canonical base64url format and never stores the raw token.
    token_hash = hash_session_token(raw_token)
    with _connect() as conn:
        row = conn.execute(
            "select * from satyam_private.verify_login_session(%s)",
            (token_hash,),
        ).fetchone()
    if not row or row["result"] != "valid" or not row["verified_user_id"]:
        raise ValueError("Invalid or expired session")
    return {"user_id": str(row["verified_user_id"])}


def revoke_session_token(raw_token: str) -> bool:
    token_hash = hash_session_token(raw_token)
    with _connect() as conn:
        row = conn.execute(
            "select satyam_private.revoke_login_session(%s) as revoked",
            (token_hash,),
        ).fetchone()
    return bool(row and row["revoked"])
