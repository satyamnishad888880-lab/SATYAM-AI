"""Email OTP signup/login and opaque session service for isolated staging."""
from __future__ import annotations

import secrets
import logging
import hashlib
from uuid import UUID, uuid4
from datetime import datetime, timedelta, timezone
from email_validator import validate_email, EmailNotValidError
import httpx
import psycopg
from psycopg.rows import dict_row

import os
import base64
from types import SimpleNamespace
from app.core.otp_crypto import issue_session_token, otp_hmac, verify_otp_hmac, hash_session_token

logger = logging.getLogger(__name__)


def _log_verify_diagnostic(cfg, branch: str, challenge_id) -> None:
    if cfg.railway_environment_name == "staging":
        challenge_ref = hashlib.sha256(str(challenge_id).encode("utf-8")).hexdigest()[:12]
        logger.warning("otp_verify_diag branch=%s challenge_ref=%s", branch, challenge_ref)


GENERIC_SEND_RESPONSE = {
    "message": "If the address is eligible, a sign-in code has been sent.",
    "status": "otp_sent",
}


def _config():
    cfg = SimpleNamespace(
        database_admin_url=os.environ.get("DATABASE_ADMIN_URL"),
        otp_login_password_b64=os.environ.get("OTP_LOGIN_PASSWORD_B64"),
        otp_pepper=os.environ.get("OTP_PEPPER"),
        resend_api_key=os.environ.get("RESEND_API_KEY"),
        resend_from_email=os.environ.get("RESEND_FROM_EMAIL"),
        session_ttl_days=int(os.environ.get("SESSION_TTL_DAYS", "30")),
        otp_quota_bypass_emails=os.environ.get("OTP_QUOTA_BYPASS_EMAILS", ""),
        railway_environment_name=os.environ.get("RAILWAY_ENVIRONMENT_NAME", ""),
    )
    required = {
        "DATABASE_ADMIN_URL": cfg.database_admin_url,
        "OTP_LOGIN_PASSWORD_B64": cfg.otp_login_password_b64,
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
    # Build the least-privilege DSN from the staging-only admin URL's host,
    # database and TLS settings, replacing credentials with the dedicated
    # login role and its independently provisioned random password.
    dsn = psycopg.conninfo.make_conninfo(
        cfg.database_admin_url,
        user="satyam_authenticator_login",
        password=base64.urlsafe_b64decode(cfg.otp_login_password_b64 + "=" * (-len(cfg.otp_login_password_b64) % 4)).decode("utf-8"),
    )
    conn = psycopg.connect(dsn, row_factory=dict_row)
    conn.execute("SET ROLE satyam_authenticator")
    return conn


def normalize_email(value: str) -> str:
    try:
        return validate_email(value.strip(), check_deliverability=False).normalized.lower()
    except (EmailNotValidError, AttributeError):
        raise ValueError("Enter a valid email address")


def _lock_email(cur, normalized: str) -> None:
    # A stable transaction-scoped lock serializes signup/login challenge
    # decisions for one normalized email. The unique index remains the final
    # integrity guard if any writer bypasses this service.
    cur.execute(
        "select pg_advisory_xact_lock(hashtextextended(%s, 0))",
        (normalized,),
    )


def send_login_otp(email: str) -> dict:
    logger.warning(
        "send_login_otp_entered code_filename=%s",
        send_login_otp.__code__.co_filename,
    )
    cfg = _config()
    normalized = normalize_email(email)
    code = f"{secrets.randbelow(1_000_000):06d}"
    digest = otp_hmac(code, cfg.otp_pepper.encode("utf-8"))
    challenge_id = uuid4()

    # Quota reservation, email serialization, and challenge insert are one
    # transaction. Unknown, disabled, deleted, and over-quota addresses all
    # receive the same response to prevent account enumeration.
    with _connect() as conn:
        with conn.cursor() as cur:
            bypass_emails = {
                item.strip().lower()
                for item in cfg.otp_quota_bypass_emails.split(",")
                if item.strip()
            }
            if cfg.railway_environment_name == "staging" and normalized in bypass_emails:
                logger.warning("otp_send_quota_bypass reason=staging_email_allowlist")
                quota = True
            else:
                cur.execute(
                    "select satyam_private.reserve_daily_otp_quota(%s) as allowed",
                    (normalized,),
                )
                quota = cur.fetchone()["allowed"]
            if not quota:
                logger.warning("otp_send_early_return reason=quota_denied")
                return {"challenge_id": str(challenge_id), **GENERIC_SEND_RESPONSE}

            _lock_email(cur, normalized)
            cur.execute(
                """select id, status from satyam_private.users
                    where email_normalized=%s""",
                (normalized,),
            )
            user = cur.fetchone()
            if user and user["status"] != "active":
                logger.warning("otp_send_early_return reason=inactive_user")
                return {"challenge_id": str(challenge_id), **GENERIC_SEND_RESPONSE}

            purpose = "login" if user else "signup"
            cur.execute(
                """insert into satyam_private.otp_verifications
                   (id, user_id, email_normalized, purpose, otp_hash, expires_at)
                   values (%s, %s, %s, %s, %s, now() + interval '2 minutes')""",
                (challenge_id, user["id"] if user else None, normalized, purpose, digest),
            )

    # Correlation ID is generated locally for this provider attempt; it is
    # safe to log and does not expose the email, OTP, or challenge identifier.
    request_id = str(uuid4())

    # Provider failure is generic. Lock the challenge and do not refund quota.
    try:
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
        status_code = response.status_code
        resend_id = None
        try:
            provider_payload = response.json()
            if isinstance(provider_payload, dict):
                candidate_id = provider_payload.get("id")
                if isinstance(candidate_id, str):
                    resend_id = candidate_id
        except ValueError:
            # A non-JSON provider response is not needed for safe diagnostics.
            pass
        delivery_failed = response.is_error
        logger.warning(
            "otp_send_provider_result request_id=%s status_code=%s resend_id=%s delivery_failed=%s",
            request_id,
            status_code,
            resend_id,
            delivery_failed,
        )
    except httpx.HTTPError as exc:
        # A timeout may have an ambiguous provider outcome; invalidate the
        # challenge rather than leave a possibly delivered code usable.
        status_code = getattr(getattr(exc, "response", None), "status_code", None)
        logger.warning(
            "otp_send_provider_error request_id=%s status_code=%s resend_id=%s error_type=%s",
            request_id,
            status_code,
            None,
            type(exc).__name__,
        )
        delivery_failed = True

    if delivery_failed:
        with _connect() as conn:
            conn.execute(
                """update satyam_private.otp_verifications
                      set locked_at=clock_timestamp()
                    where id=%s and consumed_at is null""",
                (challenge_id,),
            )
    return {"challenge_id": str(challenge_id), **GENERIC_SEND_RESPONSE}


def verify_login_otp(challenge_id: str, code: str) -> dict:
    cfg = _config()
    if len(code) != 6 or not code.isascii() or not code.isdigit():
        _log_verify_diagnostic(cfg, "guard_code", challenge_id)
        raise ValueError("Invalid or expired sign-in code")
    try:
        challenge_uuid = UUID(challenge_id)
    except (ValueError, TypeError, AttributeError):
        _log_verify_diagnostic(cfg, "guard_uuid", challenge_id)
        raise ValueError("Invalid or expired sign-in code")

    issued = issue_session_token()
    pepper = cfg.otp_pepper.encode("utf-8")
    expires_at = datetime.now(timezone.utc) + timedelta(days=cfg.session_ttl_days)

    # The challenge row lock protects attempts/consumption. The email advisory
    # lock serializes signup verification so only one user can be created.
    # User creation, OTP consumption, and session insertion commit atomically.
    with _connect() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """select id, user_id, email_normalized, purpose, otp_hash, expires_at,
                          attempt_count, max_attempts, consumed_at, locked_at
                     from satyam_private.otp_verifications
                    where id = %s
                    for update""",
                (challenge_uuid,),
            )
            challenge = cur.fetchone()
            if not challenge:
                logger.warning("otp_verify_failure: row_missing")
                _log_verify_diagnostic(cfg, "row_missing", challenge_uuid)
                raise ValueError("Invalid or expired sign-in code")
            if challenge["consumed_at"] is not None:
                logger.warning("otp_verify_failure: consumed")
                _log_verify_diagnostic(cfg, "consumed", challenge_uuid)
                raise ValueError("Invalid or expired sign-in code")
            if challenge["attempt_count"] >= challenge["max_attempts"]:
                logger.warning("otp_verify_failure: attempts_exhausted")
                _log_verify_diagnostic(cfg, "attempts_exhausted", challenge_uuid)
                raise ValueError("Invalid or expired sign-in code")
            if challenge["locked_at"] is not None:
                logger.warning("otp_verify_failure: locked_at_set")
                _log_verify_diagnostic(cfg, "locked_at_set", challenge_uuid)
                raise ValueError("Invalid or expired sign-in code")
            if challenge["expires_at"] <= datetime.now(timezone.utc):
                logger.warning("otp_verify_failure: expired")
                _log_verify_diagnostic(cfg, "expired", challenge_uuid)
                raise ValueError("Invalid or expired sign-in code")

            if not verify_otp_hmac(code, challenge["otp_hash"], pepper):
                cur.execute(
                    """update satyam_private.otp_verifications
                          set attempt_count = attempt_count + 1,
                              locked_at = case
                                  when attempt_count + 1 >= max_attempts
                                  then clock_timestamp()
                                  else locked_at
                              end
                        where id = %s""",
                    (challenge_uuid,),
                )
                conn.commit()
                logger.warning("otp_verify_failure: hmac_mismatch")
                _log_verify_diagnostic(cfg, "hmac_mismatch", challenge_uuid)
                raise ValueError("Invalid or expired sign-in code")

            _lock_email(cur, challenge["email_normalized"])
            if challenge["purpose"] == "signup":
                cur.execute(
                    """select id, status from satyam_private.users
                        where email_normalized=%s
                        for update""",
                    (challenge["email_normalized"],),
                )
                existing = cur.fetchone()
                if existing:
                    if existing["status"] != "active":
                        _log_verify_diagnostic(cfg, "user_inactive", challenge_uuid)
                        raise ValueError("Invalid or expired sign-in code")
                    user_id = existing["id"]
                else:
                    cur.execute(
                        """insert into satyam_private.users
                           (email, email_verified_at, status)
                           values (%s, clock_timestamp(), 'active')
                           on conflict (email_normalized) do nothing
                           returning id""",
                        (challenge["email_normalized"],),
                    )
                    created = cur.fetchone()
                    if created:
                        user_id = created["id"]
                    else:
                        # Another transaction may have created this email
                        # after the lookup above. Re-read under row lock and
                        # accept only an active account.
                        cur.execute(
                            """select id, status from satyam_private.users
                                where email_normalized=%s
                                for update""",
                            (challenge["email_normalized"],),
                        )
                        raced_user = cur.fetchone()
                        if not raced_user or raced_user["status"] != "active":
                            _log_verify_diagnostic(cfg, "user_inactive", challenge_uuid)
                            raise ValueError("Invalid or expired sign-in code")
                        user_id = raced_user["id"]
            elif challenge["purpose"] == "login" and challenge["user_id"]:
                cur.execute(
                    """select id, status from satyam_private.users
                        where id=%s
                        for update""",
                    (challenge["user_id"],),
                )
                login_user = cur.fetchone()
                if login_user and login_user["status"] == "active":
                    user_id = login_user["id"]
                elif login_user:
                    _log_verify_diagnostic(cfg, "user_inactive", challenge_uuid)
                    raise ValueError("Invalid or expired sign-in code")
                elif cfg.railway_environment_name == "staging":
                    # A staging login challenge can outlive a deleted/replaced
                    # bootstrap user row. Reconcile by the verified challenge
                    # email under the same advisory lock; never revive inactive
                    # accounts, and never auto-provision outside staging.
                    cur.execute(
                        """select id, status from satyam_private.users
                            where email_normalized=%s
                            for update""",
                        (challenge["email_normalized"],),
                    )
                    email_user = cur.fetchone()
                    if email_user and email_user["status"] == "active":
                        user_id = email_user["id"]
                    elif email_user:
                        _log_verify_diagnostic(cfg, "user_inactive", challenge_uuid)
                        raise ValueError("Invalid or expired sign-in code")
                    else:
                        cur.execute(
                            """insert into satyam_private.users
                               (email, email_verified_at, status)
                               values (%s, clock_timestamp(), 'active')
                               on conflict (email_normalized) do nothing
                               returning id""",
                            (challenge["email_normalized"],),
                        )
                        bootstrapped = cur.fetchone()
                        if bootstrapped:
                            user_id = bootstrapped["id"]
                        else:
                            # A concurrent writer won the unique-email race.
                            cur.execute(
                                """select id, status from satyam_private.users
                                    where email_normalized=%s
                                    for update""",
                                (challenge["email_normalized"],),
                            )
                            raced_user = cur.fetchone()
                            if not raced_user or raced_user["status"] != "active":
                                _log_verify_diagnostic(cfg, "user_inactive", challenge_uuid)
                                raise ValueError("Invalid or expired sign-in code")
                            user_id = raced_user["id"]
                    _log_verify_diagnostic(cfg, "user_bootstrap_recovered", challenge_uuid)
                else:
                    _log_verify_diagnostic(cfg, "user_missing", challenge_uuid)
                    raise ValueError("Invalid or expired sign-in code")
            else:
                _log_verify_diagnostic(cfg, "purpose_mismatch", challenge_uuid)
                raise ValueError("Invalid or expired sign-in code")

            cur.execute(
                """update satyam_private.otp_verifications
                      set consumed_at = clock_timestamp()
                    where id = %s and consumed_at is null and locked_at is null""",
                (challenge_uuid,),
            )
            if cur.rowcount != 1:
                _log_verify_diagnostic(cfg, "consume_rowcount", challenge_uuid)
                raise ValueError("Invalid or expired sign-in code")

            cur.execute(
                """insert into satyam_private.login_sessions
                   (user_id, session_token_hash, expires_at, user_agent, ip_hash)
                   values (%s, %s, %s, %s, %s)
                   returning id""",
                (user_id, issued.token_hash, expires_at, None, None),
            )
            if not cur.fetchone():
                raise RuntimeError("Session issuance failed")

    return {
        "status": "authenticated",
        "access_token": issued.raw_token,
        "token_type": "bearer",
        "expires_at": expires_at.isoformat(),
        "user": {"id": str(user_id), "email": challenge["email_normalized"]},
    }


def verify_session_token(raw_token: str) -> dict:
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
