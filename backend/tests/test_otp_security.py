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


def test_otp_verification_uses_constant_time_comparison_in_backend():
    source = (Path(__file__).parents[1] / "app" / "core" / "custom_auth.py").read_text(encoding="utf-8")
    migration = (Path(__file__).parents[1] / "migrations" / "20261227_03_custom_otp_least_privilege.sql").read_text(encoding="utf-8").lower()
    security_migration = (Path(__file__).parents[1] / "migrations" / "20261227_02_custom_otp_security_functions.sql").read_text(encoding="utf-8").lower()
    assert "for update" in source.lower()
    assert "verify_otp_hmac(code, challenge[\"otp_hash\"], pepper)" in source
    assert "hmac.compare_digest" in (Path(__file__).parents[1] / "app" / "core" / "otp_crypto.py").read_text(encoding="utf-8")
    assert "drop function if exists satyam_private.verify_otp_and_create_session" in migration
    assert "otp_hash <>" not in migration
    assert "otp_hash <>" not in security_migration
    assert "verify_otp_and_create_session" not in security_migration


def test_least_privilege_migration_revokes_broad_grants():
    migration = (Path(__file__).parents[1] / "migrations" / "20261227_03_custom_otp_least_privilege.sql").read_text(encoding="utf-8").lower()
    assert "create role satyam_authenticator nologin noinherit nobypassrls" in migration
    assert "create role satyam_authenticator_login login noinherit nobypassrls" in migration
    assert "revoke all on all tables in schema satyam_private from public, anon, authenticated, service_role" in migration
    assert "grant select (id, user_id, email_normalized, otp_hash, expires_at" in migration
    assert "grant select (id, user_id, session_token_hash, expires_at, revoked_at, family_id)" in migration
    assert "grant update (revoked_at, last_seen_at)" in migration
    assert "grant select on satyam_private.users" not in migration
    assert "grant select, insert, update, delete" not in migration
    assert "grant execute on function satyam_private.verify_login_session(text) to satyam_authenticator" in migration
