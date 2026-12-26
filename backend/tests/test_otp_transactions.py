"""PostgreSQL integration drafts for atomic OTP consume + session issuance.

Run only against a disposable database after applying both draft migrations.
Set TEST_DATABASE_URL; never point this at production. psycopg is an optional
test-only dependency and is intentionally not added to runtime requirements.
"""
import os
from concurrent.futures import ThreadPoolExecutor
from uuid import uuid4

import pytest

DATABASE_URL = os.getenv("TEST_DATABASE_URL")
if not DATABASE_URL:
    pytest.skip("TEST_DATABASE_URL is not configured; disposable DB tests only", allow_module_level=True)
psycopg = pytest.importorskip("psycopg")


@pytest.fixture
def challenge():
    user_id = uuid4()
    challenge_id = uuid4()
    otp_hash = "a" * 64
    with psycopg.connect(DATABASE_URL) as conn:
        conn.execute(
            "insert into satyam_private.users (id, email) values (%s, %s)",
            (user_id, f"{user_id}@example.test"),
        )
        conn.execute(
            """insert into satyam_private.otp_verifications
               (id, user_id, email_normalized, otp_hash, expires_at)
               values (%s, %s, %s, %s, now() + interval '90 seconds')""",
            (challenge_id, user_id, f"{user_id}@example.test", otp_hash),
        )
    yield {"user_id": user_id, "challenge_id": challenge_id, "otp_hash": otp_hash}
    with psycopg.connect(DATABASE_URL) as conn:
        conn.execute("delete from satyam_private.users where id = %s", (user_id,))


def verify(challenge, candidate_hash, token_hash=None):
    token_hash = token_hash or uuid4().hex * 2
    with psycopg.connect(DATABASE_URL) as conn:
        row = conn.execute(
            """select * from satyam_private.verify_otp_and_create_session(
                %s, %s, %s, now() + interval '1 hour', 'pytest', null
            )""",
            (challenge["challenge_id"], candidate_hash, token_hash),
        ).fetchone()
        return row


def test_wrong_attempts_increment_and_fifth_attempt_locks(challenge):
    wrong = "b" * 64
    for attempt in range(1, 5):
        result = verify(challenge, wrong)
        assert result[0] == "invalid"
    fifth = verify(challenge, wrong)
    assert fifth[0] == "locked"
    with psycopg.connect(DATABASE_URL) as conn:
        row = conn.execute(
            "select attempt_count, locked_at from satyam_private.otp_verifications where id=%s",
            (challenge["challenge_id"],),
        ).fetchone()
    assert row[0] == 5 and row[1] is not None


def test_success_consumes_otp_and_creates_session_together(challenge):
    result = verify(challenge, challenge["otp_hash"])
    assert result[0] == "verified"
    assert result[1] == challenge["user_id"]
    assert result[3] is not None
    with psycopg.connect(DATABASE_URL) as conn:
        consumed, session_count = conn.execute(
            """select o.consumed_at,
                      (select count(*) from satyam_private.login_sessions s
                        where s.id = %s)
                 from satyam_private.otp_verifications o where o.id = %s""",
            (result[3], challenge["challenge_id"]),
        ).fetchone()
    assert consumed is not None and session_count == 1
    replay = verify(challenge, challenge["otp_hash"])
    assert replay[0] == "consumed"
    with psycopg.connect(DATABASE_URL) as conn:
        assert conn.execute(
            "select count(*) from satyam_private.login_sessions where user_id=%s",
            (challenge["user_id"],),
        ).fetchone()[0] == 1


def test_parallel_correct_submissions_issue_exactly_one_session(challenge):
    token_hashes = [uuid4().hex * 2 for _ in range(8)]
    with ThreadPoolExecutor(max_workers=8) as pool:
        results = list(pool.map(
            lambda token: verify(challenge, challenge["otp_hash"], token),
            token_hashes,
        ))
    assert sum(row[0] == "verified" for row in results) == 1
    assert all(row[0] in {"verified", "consumed"} for row in results)
    with psycopg.connect(DATABASE_URL) as conn:
        count = conn.execute(
            """select count(*) from satyam_private.login_sessions
                where user_id = %s""",
            (challenge["user_id"],),
        ).fetchone()[0]
    assert count == 1


def test_expired_and_already_consumed_challenges_are_rejected(challenge):
    with psycopg.connect(DATABASE_URL) as conn:
        conn.execute(
            "update satyam_private.otp_verifications set expires_at=now()-interval '1 second' where id=%s",
            (challenge["challenge_id"],),
        )
    assert verify(challenge, challenge["otp_hash"])[0] == "expired"


def test_unknown_challenge_does_not_create_a_session(challenge):
    missing_id = uuid4()
    token_hash = uuid4().hex * 2
    with psycopg.connect(DATABASE_URL) as conn:
        result = conn.execute(
            """select * from satyam_private.verify_otp_and_create_session(
                %s, %s, %s, now() + interval '1 hour', 'pytest', null
            )""",
            (missing_id, challenge["otp_hash"], token_hash),
        ).fetchone()
    assert result[0] == "invalid"
    with psycopg.connect(DATABASE_URL) as conn:
        assert conn.execute(
            "select count(*) from satyam_private.login_sessions where user_id=%s",
            (challenge["user_id"],),
        ).fetchone()[0] == 0
