"""Disposable PostgreSQL tests for timing-safe, transactional OTP verification."""
import os
from concurrent.futures import ThreadPoolExecutor
from types import SimpleNamespace
from uuid import uuid4

import pytest

DATABASE_URL = os.getenv("TEST_DATABASE_URL")
if not DATABASE_URL:
    pytest.skip("TEST_DATABASE_URL is not configured; disposable DB tests only", allow_module_level=True)
psycopg = pytest.importorskip("psycopg")

from psycopg.rows import dict_row
from app.core import custom_auth
from app.core.otp_crypto import otp_hmac

PEPPER = "p" * 32
VALID_CODE = "123456"


@pytest.fixture
def challenge(monkeypatch):
    monkeypatch.setattr(
        custom_auth, "_config",
        lambda: SimpleNamespace(
            database_url=DATABASE_URL, otp_pepper=PEPPER,
            session_ttl_days=1, resend_api_key="test", resend_from_email="test@example.test",
        ),
    )

    def backend_connect():
        conn = psycopg.connect(DATABASE_URL, row_factory=dict_row)
        conn.execute("SET ROLE satyam_authenticator")
        return conn

    monkeypatch.setattr(custom_auth, "_connect", backend_connect)

    user_id, challenge_id = uuid4(), uuid4()
    with psycopg.connect(DATABASE_URL) as conn:
        conn.execute(
            "insert into satyam_private.users (id, email) values (%s, %s)",
            (user_id, f"{user_id}@example.test"),
        )
        conn.execute(
            """insert into satyam_private.otp_verifications
               (id, user_id, email_normalized, otp_hash, expires_at)
               values (%s, %s, %s, %s, now() + interval '90 seconds')""",
            (challenge_id, user_id, f"{user_id}@example.test",
             otp_hmac(VALID_CODE, PEPPER.encode())),
        )
    yield {"user_id": user_id, "challenge_id": challenge_id}
    with psycopg.connect(DATABASE_URL) as conn:
        conn.execute("delete from satyam_private.users where id = %s", (user_id,))


def verify(challenge, code=VALID_CODE):
    return custom_auth.verify_login_otp(str(challenge["challenge_id"]), code)


def test_wrong_attempts_increment_and_fifth_attempt_locks(challenge):
    for attempt in range(1, 5):
        with pytest.raises(ValueError):
            verify(challenge, "654321")
    with pytest.raises(ValueError):
        verify(challenge, "654321")
    with psycopg.connect(DATABASE_URL) as conn:
        row = conn.execute(
            "select attempt_count, locked_at from satyam_private.otp_verifications where id=%s",
            (challenge["challenge_id"],),
        ).fetchone()
    assert row[0] == 5 and row[1] is not None


def test_success_consumes_otp_and_creates_session_together(challenge):
    result = verify(challenge)
    assert result["token_type"] == "bearer"
    assert result["user"]["id"] == str(challenge["user_id"])
    with psycopg.connect(DATABASE_URL) as conn:
        consumed, session_count = conn.execute(
            """select o.consumed_at,
                      (select count(*) from satyam_private.login_sessions s
                        where s.user_id = o.user_id)
                 from satyam_private.otp_verifications o where o.id = %s""",
            (challenge["challenge_id"],),
        ).fetchone()
    assert consumed is not None and session_count == 1
    with pytest.raises(ValueError):
        verify(challenge)
    with psycopg.connect(DATABASE_URL) as conn:
        assert conn.execute(
            "select count(*) from satyam_private.login_sessions where user_id=%s",
            (challenge["user_id"],),
        ).fetchone()[0] == 1


def test_parallel_correct_submissions_issue_exactly_one_session(challenge):
    def attempt(_):
        try:
            return verify(challenge)
        except ValueError:
            return None

    with ThreadPoolExecutor(max_workers=8) as pool:
        results = list(pool.map(attempt, range(8)))
    assert sum(result is not None for result in results) == 1
    with psycopg.connect(DATABASE_URL) as conn:
        count = conn.execute(
            "select count(*) from satyam_private.login_sessions where user_id=%s",
            (challenge["user_id"],),
        ).fetchone()[0]
    assert count == 1


def test_expired_challenge_is_rejected(challenge):
    with psycopg.connect(DATABASE_URL) as conn:
        conn.execute(
            "update satyam_private.otp_verifications set expires_at=now()-interval '1 second' where id=%s",
            (challenge["challenge_id"],),
        )
    with pytest.raises(ValueError):
        verify(challenge)


def test_unknown_challenge_does_not_create_a_session(challenge):
    with pytest.raises(ValueError):
        custom_auth.verify_login_otp(str(uuid4()), VALID_CODE)
    with psycopg.connect(DATABASE_URL) as conn:
        assert conn.execute(
            "select count(*) from satyam_private.login_sessions where user_id=%s",
            (challenge["user_id"],),
        ).fetchone()[0] == 0
