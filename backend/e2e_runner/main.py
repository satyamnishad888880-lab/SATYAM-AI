from __future__ import annotations

import os
import secrets
import sys
import time
from datetime import datetime, timezone

import httpx
import psycopg

PROJECT_ID = "42bd48bf-6836-427d-955f-f3aabf129186"
ENVIRONMENT_ID = "f29da029-a95c-4cb8-ad8b-b9b3cb14b6e2"
API_SERVICE_ID = "141ee302-29e7-4911-b1a3-548873d4f970"
API_BASE = "https://otp-api-staging.up.railway.app"
STAGE = "preflight"


def require(name: str) -> str:
    value = os.environ.get(name, "").strip()
    if not value:
        raise RuntimeError(f"missing_{name}")
    return value


def db_read(query: str, params: tuple = ()):
    dsn = require("E2E_DB_READONLY_URL")
    with psycopg.connect(dsn, connect_timeout=10) as conn:
        conn.execute("SET TRANSACTION READ ONLY")
        with conn.cursor() as cur:
            cur.execute(query, params)
            rows = cur.fetchall()
        conn.rollback()
    return rows


def assert_target():
    expected = {
        "E2E_ENABLED": "true",
        "E2E_TARGET_ENV": "staging",
        "E2E_RAILWAY_PROJECT_ID": PROJECT_ID,
        "E2E_RAILWAY_ENVIRONMENT_ID": ENVIRONMENT_ID,
        "E2E_OTP_API_SERVICE_ID": API_SERVICE_ID,
    }
    for key, value in expected.items():
        if os.environ.get(key, "").strip().lower() != value.lower():
            raise RuntimeError(f"target_guard_failed_{key}")
    if require("E2E_OTP_API_BASE_URL").rstrip("/") != API_BASE:
        raise RuntimeError("api_url_guard_failed")
    domain = require("E2E_ALLOWED_INBOX_DOMAIN").lower()
    if not domain.endswith(".resend.app"):
        raise RuntimeError("inbox_domain_must_be_generated_resend_app")
    if require("E2E_CLEANUP_ENABLED").lower() != "false":
        raise RuntimeError("automatic_cleanup_blocked_until_cleanup_role_is_reviewed")
    if not require("E2E_DB_READONLY_URL"):
        raise RuntimeError("readonly_database_url_missing")
    return domain, require("E2E_ALLOWED_INBOX_PREFIX").lower()


def inbox_address(domain: str, prefix: str) -> str:
    return f"{prefix}-{secrets.token_hex(8)}@{domain}"


def claim_code(client: httpx.Client, receiver_url: str, shared: str, email: str, after: float) -> str:
    deadline = time.monotonic() + 100
    while time.monotonic() < deadline:
        response = client.post(
            receiver_url.rstrip("/") + "/internal/claim",
            headers={"X-E2E-Shared-Secret": shared},
            json={"email": email, "after": after},
            timeout=10,
        )
        if response.status_code == 200:
            code = response.json().get("code", "")
            if len(code) == 6 and code.isascii() and code.isdigit():
                return code
            raise RuntimeError("receiver_returned_invalid_code_shape")
        if response.status_code != 204:
            raise RuntimeError(f"receiver_claim_http_{response.status_code}")
        time.sleep(2)
    raise RuntimeError("inbound_email_timeout")


def send_code(client: httpx.Client, email: str) -> tuple[str, float]:
    watermark = time.time()
    response = client.post(API_BASE + "/api/v1/auth/send-otp", json={"email": email}, timeout=20)
    if response.status_code != 200:
        raise RuntimeError(f"send_otp_http_{response.status_code}")
    challenge_id = response.json().get("challenge_id")
    if not challenge_id:
        raise RuntimeError("challenge_id_missing")
    return str(challenge_id), watermark


def verify_code(client: httpx.Client, challenge_id: str, code: str) -> httpx.Response:
    return client.post(
        API_BASE + "/api/v1/auth/verify-otp",
        json={"challenge_id": challenge_id, "code": code},
        timeout=20,
    )


def main() -> int:
    global STAGE
    if os.environ.get("E2E_ENABLED", "false").lower() != "true":
        print("E2E_RUNNER_IDLE reason=E2E_ENABLED_not_true", flush=True)
        return 0
    try:
        domain, prefix = assert_target()
        receiver_url = require("E2E_WEBHOOK_INTERNAL_URL")
        if ".railway.internal" not in receiver_url:
            raise RuntimeError("receiver_must_use_private_railway_url")
        shared = require("E2E_WEBHOOK_SHARED_SECRET")
        email = inbox_address(domain, prefix)
        print("E2E_PREFLIGHT_PASS target=staging inbox=unique-per-run cleanup=disabled", flush=True)

        with httpx.Client() as client:
            STAGE = "signup_send"
            if db_read("select id from satyam_private.users where email_normalized=%s", (email,)):
                raise RuntimeError("unique_test_email_already_exists")
            signup_challenge, watermark = send_code(client, email)

            STAGE = "signup_verify"
            signup_code = claim_code(client, receiver_url, shared, email, watermark)
            signup_result = verify_code(client, signup_challenge, signup_code)
            if signup_result.status_code != 200 or signup_result.json().get("status") != "authenticated":
                raise RuntimeError(f"signup_verify_http_{signup_result.status_code}")
            signup_user_id = signup_result.json().get("user", {}).get("id")
            if not signup_user_id:
                raise RuntimeError("signup_user_id_missing")
            users = db_read(
                "select id::text, email_verified_at, status from satyam_private.users where email_normalized=%s",
                (email,),
            )
            if len(users) != 1 or str(users[0][0]) != signup_user_id or users[0][1] is None or users[0][2] != "active":
                raise RuntimeError("signup_database_assertion_failed")
            print("E2E_ASSERT_PASS signup_user_created_verified=true unique_user_count=1", flush=True)

            STAGE = "login_verify"
            login_challenge, watermark = send_code(client, email)
            login_code = claim_code(client, receiver_url, shared, email, watermark)
            login_result = verify_code(client, login_challenge, login_code)
            if login_result.status_code != 200 or login_result.json().get("user", {}).get("id") != signup_user_id:
                raise RuntimeError(f"login_verify_http_{login_result.status_code}")
            session_rows = db_read(
                "select count(*) from satyam_private.login_sessions where user_id=%s",
                (signup_user_id,),
            )
            if int(session_rows[0][0]) < 2:
                raise RuntimeError("login_session_assertion_failed")
            print("E2E_ASSERT_PASS login_verified=true sessions_at_least=2", flush=True)

            STAGE = "replay_rejection"
            replay = verify_code(client, login_challenge, login_code)
            if replay.status_code != 401:
                raise RuntimeError(f"consumed_challenge_replay_not_rejected_http_{replay.status_code}")
            print("E2E_ASSERT_PASS consumed_challenge_replay_rejected=true", flush=True)

            STAGE = "wrong_code_lock"
            lock_challenge, watermark = send_code(client, email)
            correct_code = claim_code(client, receiver_url, shared, email, watermark)
            wrong_code = f"{(int(correct_code) + 1) % 1000000:06d}"
            for attempt in range(1, 6):
                result = verify_code(client, lock_challenge, wrong_code)
                if result.status_code != 401:
                    raise RuntimeError(f"wrong_code_attempt_{attempt}_unexpected_http_{result.status_code}")
            lock_rows = db_read(
                "select attempt_count, max_attempts, locked_at, consumed_at "
                "from satyam_private.otp_verifications where id=%s",
                (lock_challenge,),
            )
            if len(lock_rows) != 1 or int(lock_rows[0][0]) != 5 or int(lock_rows[0][1]) != 5 or lock_rows[0][2] is None or lock_rows[0][3] is not None:
                raise RuntimeError("five_attempt_lock_database_assertion_failed")
            print("E2E_ASSERT_PASS wrong_code_attempts=5 locked=true", flush=True)
            print("E2E_RUN_PASS signup_login_lock_replay=true cleanup=disabled test_user_retained=true", flush=True)
        return 0
    except Exception as exc:
        print(f"E2E_RUN_FAIL stage={STAGE} error_type={type(exc).__name__}", flush=True)
        return 1


if __name__ == "__main__":
    sys.exit(main())
