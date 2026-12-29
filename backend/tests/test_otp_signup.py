from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
from uuid import uuid4

import pytest

from app.core import otp_auth


class FakeCursor:
    def __init__(self, rows):
        self.rows = list(rows)
        self.rowcount = 1
        self.statements = []

    def execute(self, query, params=None):
        self.statements.append((" ".join(query.split()), params))

    def fetchone(self):
        return self.rows.pop(0)


class FakeConnection:
    def __init__(self, rows):
        self.cursor_instance = FakeCursor(rows)
        self.committed = False

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc, tb):
        return False

    @contextmanager
    def cursor(self):
        yield self.cursor_instance

    def execute(self, query, params=None):
        self.cursor_instance.execute(query, params)

    def commit(self):
        self.committed = True


@pytest.fixture
def config(monkeypatch):
    class Config:
        otp_pepper = "p" * 40
        resend_api_key = "test-provider-key"
        resend_from_email = "onboarding@example.com"
        session_ttl_days = 30
    monkeypatch.setattr(otp_auth, "_config", lambda: Config())
    return Config()


def test_new_email_gets_signup_challenge_without_creating_user(monkeypatch, config):
    conn = FakeConnection([{"allowed": True}, None])
    monkeypatch.setattr(otp_auth, "_connect", lambda: conn)

    class Response:
        is_error = False
    monkeypatch.setattr(otp_auth.httpx, "post", lambda *args, **kwargs: Response())
    monkeypatch.setattr(otp_auth.secrets, "randbelow", lambda _n: 123456)

    result = otp_auth.send_login_otp("New.User@example.com")

    assert result["status"] == "otp_sent"
    assert result["challenge_id"]
    sql = [statement for statement, _ in conn.cursor_instance.statements]
    insert = next(statement for statement in sql if statement.startswith("insert into satyam_private.otp_verifications"))
    assert "'signup'" not in insert  # purpose is parameterized, not embedded
    params = next(params for statement, params in conn.cursor_instance.statements if statement.startswith("insert into satyam_private.otp_verifications"))
    assert params[3] == "signup"
    assert params[1] is None
    assert not any("insert into satyam_private.users" in statement for statement in sql)


def test_disabled_user_is_not_sent_signup_otp_or_reactivated(monkeypatch, config):
    conn = FakeConnection([{"allowed": True}, {"id": uuid4(), "status": "disabled"}])
    monkeypatch.setattr(otp_auth, "_connect", lambda: conn)
    called = []
    monkeypatch.setattr(otp_auth.httpx, "post", lambda *args, **kwargs: called.append(True))

    result = otp_auth.send_login_otp("disabled@example.com")

    assert result["status"] == "otp_sent"
    assert called == []
    assert not any("insert into satyam_private.users" in statement for statement, _ in conn.cursor_instance.statements)


def test_signup_verification_creates_user_consumes_otp_and_issues_session(monkeypatch, config):
    user_id = uuid4()
    challenge = {
        "id": uuid4(),
        "user_id": None,
        "email_normalized": "new@example.com",
        "purpose": "signup",
        "otp_hash": otp_auth.otp_hmac("123456", config.otp_pepper.encode()),
        "expires_at": datetime.now(timezone.utc) + timedelta(minutes=1),
        "attempt_count": 0,
        "max_attempts": 5,
        "consumed_at": None,
        "locked_at": None,
    }
    conn = FakeConnection([challenge, None, {"id": user_id}, {"id": uuid4()}])
    monkeypatch.setattr(otp_auth, "_connect", lambda: conn)

    class Issued:
        raw_token = "private-session-token"
        token_hash = "a" * 64
    monkeypatch.setattr(otp_auth, "issue_session_token", lambda: Issued())

    result = otp_auth.verify_login_otp(str(challenge["id"]), "123456")

    assert result["status"] == "authenticated"
    assert result["user"]["id"] == str(user_id)
    assert result["user"]["email"] == "new@example.com"
    sql = [statement for statement, _ in conn.cursor_instance.statements]
    assert any(statement.startswith("insert into satyam_private.users") for statement in sql)
    assert any(statement.startswith("update satyam_private.otp_verifications") for statement in sql)
    assert any(statement.startswith("insert into satyam_private.login_sessions") for statement in sql)


def test_signup_race_uses_existing_active_user_without_duplicate_insert(monkeypatch, config):
    user_id = uuid4()
    challenge = {
        "id": uuid4(),
        "user_id": None,
        "email_normalized": "race@example.com",
        "purpose": "signup",
        "otp_hash": otp_auth.otp_hmac("654321", config.otp_pepper.encode()),
        "expires_at": datetime.now(timezone.utc) + timedelta(minutes=1),
        "attempt_count": 0,
        "max_attempts": 5,
        "consumed_at": None,
        "locked_at": None,
    }
    conn = FakeConnection([challenge, {"id": user_id, "status": "active"}, {"id": uuid4()}])
    monkeypatch.setattr(otp_auth, "_connect", lambda: conn)

    class Issued:
        raw_token = "private-session-token"
        token_hash = "b" * 64
    monkeypatch.setattr(otp_auth, "issue_session_token", lambda: Issued())

    result = otp_auth.verify_login_otp(str(challenge["id"]), "654321")

    assert result["user"]["id"] == str(user_id)
    assert not any(statement.startswith("insert into satyam_private.users") for statement, _ in conn.cursor_instance.statements)


@pytest.mark.parametrize("status", ["disabled", "deleted"])
def test_signup_verification_never_reactivates_existing_inactive_user(monkeypatch, config, status):
    challenge = {
        "id": uuid4(),
        "user_id": None,
        "email_normalized": "inactive@example.com",
        "purpose": "signup",
        "otp_hash": otp_auth.otp_hmac("111222", config.otp_pepper.encode()),
        "expires_at": datetime.now(timezone.utc) + timedelta(minutes=1),
        "attempt_count": 0,
        "max_attempts": 5,
        "consumed_at": None,
        "locked_at": None,
    }
    conn = FakeConnection([challenge, {"id": uuid4(), "status": status}])
    monkeypatch.setattr(otp_auth, "_connect", lambda: conn)

    class Issued:
        raw_token = "private-session-token"
        token_hash = "c" * 64
    monkeypatch.setattr(otp_auth, "issue_session_token", lambda: Issued())

    with pytest.raises(ValueError, match="Invalid or expired"):
        otp_auth.verify_login_otp(str(challenge["id"]), "111222")
    assert not any(statement.startswith("insert into satyam_private.users") for statement, _ in conn.cursor_instance.statements)


def test_wrong_otp_increments_attempt_counter_and_commits(monkeypatch, config):
    challenge = {
        "id": uuid4(),
        "user_id": None,
        "email_normalized": "wrong@example.com",
        "purpose": "signup",
        "otp_hash": otp_auth.otp_hmac("999999", config.otp_pepper.encode()),
        "expires_at": datetime.now(timezone.utc) + timedelta(minutes=1),
        "attempt_count": 0,
        "max_attempts": 5,
        "consumed_at": None,
        "locked_at": None,
    }
    conn = FakeConnection([challenge])
    monkeypatch.setattr(otp_auth, "_connect", lambda: conn)

    class Issued:
        raw_token = "private-session-token"
        token_hash = "d" * 64
    monkeypatch.setattr(otp_auth, "issue_session_token", lambda: Issued())

    with pytest.raises(ValueError, match="Invalid or expired"):
        otp_auth.verify_login_otp(str(challenge["id"]), "000000")
    assert conn.committed
    assert any("attempt_count = attempt_count + 1" in statement for statement, _ in conn.cursor_instance.statements)


def test_expired_signup_challenge_is_rejected(monkeypatch, config):
    challenge = {
        "id": uuid4(), "user_id": None, "email_normalized": "expired@example.com",
        "purpose": "signup",
        "otp_hash": otp_auth.otp_hmac("123456", config.otp_pepper.encode()),
        "expires_at": datetime.now(timezone.utc) - timedelta(seconds=1),
        "attempt_count": 0, "max_attempts": 5, "consumed_at": None, "locked_at": None,
    }
    conn = FakeConnection([challenge])
    monkeypatch.setattr(otp_auth, "_connect", lambda: conn)
    with pytest.raises(ValueError, match="Invalid or expired"):
        otp_auth.verify_login_otp(str(challenge["id"]), "123456")
    assert len(conn.cursor_instance.statements) == 1


def test_consumed_signup_challenge_cannot_be_replayed(monkeypatch, config):
    challenge = {
        "id": uuid4(), "user_id": None, "email_normalized": "replay@example.com",
        "purpose": "signup",
        "otp_hash": otp_auth.otp_hmac("123456", config.otp_pepper.encode()),
        "expires_at": datetime.now(timezone.utc) + timedelta(minutes=1),
        "attempt_count": 0, "max_attempts": 5,
        "consumed_at": datetime.now(timezone.utc), "locked_at": None,
    }
    conn = FakeConnection([challenge])
    monkeypatch.setattr(otp_auth, "_connect", lambda: conn)
    with pytest.raises(ValueError, match="Invalid or expired"):
        otp_auth.verify_login_otp(str(challenge["id"]), "123456")
    assert len(conn.cursor_instance.statements) == 1


def test_fifth_wrong_attempt_locks_signup_challenge(monkeypatch, config):
    challenge = {
        "id": uuid4(), "user_id": None, "email_normalized": "lock@example.com",
        "purpose": "signup",
        "otp_hash": otp_auth.otp_hmac("999999", config.otp_pepper.encode()),
        "expires_at": datetime.now(timezone.utc) + timedelta(minutes=1),
        "attempt_count": 4, "max_attempts": 5, "consumed_at": None, "locked_at": None,
    }
    conn = FakeConnection([challenge])
    monkeypatch.setattr(otp_auth, "_connect", lambda: conn)
    with pytest.raises(ValueError, match="Invalid or expired"):
        otp_auth.verify_login_otp(str(challenge["id"]), "000000")
    update = next(sql for sql, _ in conn.cursor_instance.statements if sql.startswith("update satyam_private.otp_verifications"))
    assert "attempt_count + 1 >= max_attempts" in update
    assert conn.committed


def test_daily_quota_exhaustion_does_not_send_provider_email(monkeypatch, config):
    conn = FakeConnection([{"allowed": False}])
    monkeypatch.setattr(otp_auth, "_connect", lambda: conn)
    provider_calls = []
    monkeypatch.setattr(otp_auth.httpx, "post", lambda *args, **kwargs: provider_calls.append(True))
    result = otp_auth.send_login_otp("quota@example.com")
    assert result["status"] == "otp_sent"
    assert result["challenge_id"]
    assert provider_calls == []
    assert len(conn.cursor_instance.statements) == 1


def test_signup_challenge_stores_hmac_digest_not_raw_otp(monkeypatch, config):
    conn = FakeConnection([{"allowed": True}, None])
    monkeypatch.setattr(otp_auth, "_connect", lambda: conn)
    monkeypatch.setattr(otp_auth.secrets, "randbelow", lambda _n: 123456)
    class Response:
        is_error = False
    sent_payload = {}
    def fake_post(*args, **kwargs):
        sent_payload.update(kwargs["json"])
        return Response()
    monkeypatch.setattr(otp_auth.httpx, "post", fake_post)
    otp_auth.send_login_otp("hash-check@example.com")
    params = next(params for sql, params in conn.cursor_instance.statements if sql.startswith("insert into satyam_private.otp_verifications"))
    assert params[4] == otp_auth.otp_hmac("123456", config.otp_pepper.encode())
    assert params[4] != "123456"
    assert "123456" in sent_payload["text"]


def test_existing_active_email_uses_login_challenge(monkeypatch, config):
    user_id = uuid4()
    conn = FakeConnection([{"allowed": True}, {"id": user_id, "status": "active"}])
    monkeypatch.setattr(otp_auth, "_connect", lambda: conn)

    class Response:
        is_error = False
    monkeypatch.setattr(otp_auth.httpx, "post", lambda *args, **kwargs: Response())

    result = otp_auth.send_login_otp("returning@example.com")

    assert result["status"] == "otp_sent"
    params = next(
        params for sql, params in conn.cursor_instance.statements
        if sql.startswith("insert into satyam_private.otp_verifications")
    )
    assert params[1] == user_id
    assert params[3] == "login"


def test_signup_verification_serializes_email_and_migration_has_unique_guard(monkeypatch, config):
    from pathlib import Path

    user_id = uuid4()
    challenge = {
        "id": uuid4(),
        "user_id": None,
        "email_normalized": "serialized@example.com",
        "purpose": "signup",
        "otp_hash": otp_auth.otp_hmac("123456", config.otp_pepper.encode()),
        "expires_at": datetime.now(timezone.utc) + timedelta(minutes=1),
        "attempt_count": 0,
        "max_attempts": 5,
        "consumed_at": None,
        "locked_at": None,
    }
    conn = FakeConnection([challenge, None, {"id": user_id}, {"id": uuid4()}])
    monkeypatch.setattr(otp_auth, "_connect", lambda: conn)

    class Issued:
        raw_token = "private-session-token"
        token_hash = "e" * 64
    monkeypatch.setattr(otp_auth, "issue_session_token", lambda: Issued())

    result = otp_auth.verify_login_otp(str(challenge["id"]), "123456")

    assert result["user"]["id"] == str(user_id)
    sql = [statement for statement, _ in conn.cursor_instance.statements]
    assert any("pg_advisory_xact_lock(hashtextextended" in statement for statement in sql)

    migration = Path(__file__).parents[1] / "migrations" / "20261227_custom_otp_engine.sql"
    migration_sql = migration.read_text(encoding="utf-8")
    assert "create unique index users_email_normalized_uidx" in migration_sql


def test_staging_least_privilege_grant_includes_otp_purpose_column():
    from pathlib import Path

    migration = Path(__file__).parents[1] / "migrations" / "20261227_05_staging_otp_purpose_read.sql"
    sql = migration.read_text(encoding="utf-8")
    assert "grant select (id, user_id, email_normalized, purpose, otp_hash" in sql
    assert "to satyam_authenticator" in sql
    assert "live Supabase" in sql
