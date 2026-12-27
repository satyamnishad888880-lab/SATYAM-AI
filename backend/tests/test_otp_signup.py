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
        resend_from_email = "onboarding@example.test"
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

    result = otp_auth.send_login_otp("New.User@example.test")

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

    result = otp_auth.send_login_otp("disabled@example.test")

    assert result["status"] == "otp_sent"
    assert called == []
    assert not any("insert into satyam_private.users" in statement for statement, _ in conn.cursor_instance.statements)


def test_signup_verification_creates_user_consumes_otp_and_issues_session(monkeypatch, config):
    user_id = uuid4()
    challenge = {
        "id": uuid4(),
        "user_id": None,
        "email_normalized": "new@example.test",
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
    assert result["user"]["email"] == "new@example.test"
    sql = [statement for statement, _ in conn.cursor_instance.statements]
    assert any(statement.startswith("insert into satyam_private.users") for statement in sql)
    assert any(statement.startswith("update satyam_private.otp_verifications") for statement in sql)
    assert any(statement.startswith("insert into satyam_private.login_sessions") for statement in sql)


def test_signup_race_uses_existing_active_user_without_duplicate_insert(monkeypatch, config):
    user_id = uuid4()
    challenge = {
        "id": uuid4(),
        "user_id": None,
        "email_normalized": "race@example.test",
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
        "email_normalized": "inactive@example.test",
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
        "email_normalized": "wrong@example.test",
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
