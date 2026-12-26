import hashlib
import hmac
import re
from pathlib import Path

import pytest

from app.core.otp_crypto import (
    hash_session_token,
    issue_session_token,
    otp_hmac,
    verify_otp_hmac,
)


def test_otp_hmac_is_deterministic_and_keyed():
    pepper = b"p" * 32
    digest = otp_hmac("042731", pepper)
    assert digest == hmac.new(pepper, b"042731", hashlib.sha256).hexdigest()
    assert verify_otp_hmac("042731", digest, pepper)
    assert not verify_otp_hmac("042732", digest, pepper)
    assert not verify_otp_hmac("042731", digest, b"q" * 32)


def test_otp_rejects_bad_codes_and_weak_peppers():
    with pytest.raises(ValueError):
        otp_hmac("42731", b"p" * 32)
    with pytest.raises(ValueError):
        otp_hmac("042731", b"short")


def test_session_token_is_32_random_bytes_and_only_hash_is_db_value():
    issued = issue_session_token()
    assert len(hash_session_token(issued.raw_token)) == 64
    import base64
    assert len(base64.urlsafe_b64decode(issued.raw_token + "=")) == 32
    assert re.fullmatch(r"[A-Za-z0-9_-]{43}", issued.raw_token)
    assert re.fullmatch(r"[0-9a-f]{64}", issued.token_hash)
    assert issued.token_hash == hash_session_token(issued.raw_token)
    assert issued.raw_token not in issued.token_hash


def test_session_tokens_are_unique():
    first = issue_session_token()
    second = issue_session_token()
    assert first.raw_token != second.raw_token
    assert first.token_hash != second.token_hash


def test_session_hash_rejects_malformed_or_wrong_length_token():
    with pytest.raises(ValueError):
        hash_session_token("not-a-token")
    with pytest.raises(ValueError):
        hash_session_token("!" * 43)


def test_sql_draft_has_atomic_security_contracts():
    sql_path = Path(__file__).parents[1] / "migrations" / "20261227_02_custom_otp_security_functions.sql"
    sql = sql_path.read_text(encoding="utf-8").lower()
    assert "for update" in sql
    assert "verify_otp_and_create_session" in sql
    assert "create_login_session" in sql
    assert "revoke all on function satyam_private.create_login_session" in sql
    assert "grant execute on function satyam_private.create_login_session" in sql
    assert "revoke all on function satyam_private.verify_otp_and_create_session" in sql
    assert "grant execute on function satyam_private.verify_otp_and_create_session" in sql
    assert "attempt_count + 1 >= max_attempts" in sql
    assert "consumed_at = clock_timestamp()" in sql
    assert "family_id" in sql
    assert "reuse_detected" in sql
    assert "revoke_login_session" in sql


def test_otp_login_uses_one_atomic_database_function():
    sql_path = Path(__file__).parents[1] / "migrations" / "20261227_02_custom_otp_security_functions.sql"
    sql = sql_path.read_text(encoding="utf-8").lower()
    start = sql.index("create or replace function satyam_private.verify_otp_and_create_session")
    end = sql.index("create or replace function satyam_private.create_login_session", start)
    atomic_function = sql[start:end]
    assert "for update" in atomic_function
    assert "consumed_at = clock_timestamp()" in atomic_function
    assert "insert into satyam_private.login_sessions" in atomic_function
    assert "return query select" in atomic_function
