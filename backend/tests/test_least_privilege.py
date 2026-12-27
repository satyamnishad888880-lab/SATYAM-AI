"""Least-privilege checks against the disposable PostgreSQL CI database."""
import os

import pytest

DATABASE_URL = os.getenv("TEST_DATABASE_URL")
if not DATABASE_URL:
    pytest.skip("TEST_DATABASE_URL is not configured; disposable DB tests only", allow_module_level=True)
psycopg = pytest.importorskip("psycopg")


def test_runtime_role_is_non_bypass_and_has_only_required_grants():
    with psycopg.connect(DATABASE_URL) as conn:
        rows = conn.execute(
            """select r.rolcanlogin, r.rolbypassrls,
                      l.rolcanlogin, l.rolbypassrls,
                      pg_has_role('satyam_authenticator_login',
                                  'satyam_authenticator', 'MEMBER')"""
            " from pg_roles r cross join pg_roles l"
            " where r.rolname='satyam_authenticator'"
            " and l.rolname='satyam_authenticator_login'"
        ).fetchone()
    assert rows == (False, False, True, False, True)

    with psycopg.connect(DATABASE_URL) as conn:
        conn.execute("set local role satyam_authenticator")
        grants = conn.execute(
            """select
                has_column_privilege(current_user, 'satyam_private.users', 'id', 'SELECT'),
                has_column_privilege(current_user, 'satyam_private.users', 'password_hash', 'SELECT'),
                has_column_privilege(current_user, 'satyam_private.users', 'phone_number', 'SELECT'),
                has_column_privilege(current_user, 'satyam_private.otp_verifications', 'otp_hash', 'SELECT'),
                has_column_privilege(current_user, 'satyam_private.otp_verifications', 'attempt_count', 'UPDATE'),
                has_column_privilege(current_user, 'satyam_private.login_sessions', 'user_id', 'SELECT'),
                has_column_privilege(current_user, 'satyam_private.login_sessions', 'ip_hash', 'SELECT'),
                has_column_privilege(current_user, 'satyam_private.login_sessions', 'last_seen_at', 'UPDATE'),
                has_table_privilege(current_user, 'satyam_private.login_sessions', 'DELETE'),
                has_table_privilege(current_user, 'satyam_private.login_attempts', 'SELECT'),
                has_table_privilege(current_user, 'satyam_private.otp_daily_quota', 'DELETE'),
                has_function_privilege(current_user, 'satyam_private.verify_login_session(text)', 'EXECUTE'),
                has_function_privilege(current_user, 'satyam_private.revoke_login_session(text)', 'EXECUTE'),
                has_function_privilege(current_user, 'satyam_private.create_login_session(uuid,text,timestamptz,text,text)', 'EXECUTE'),
                has_function_privilege(current_user, 'satyam_private.rotate_login_session(text,text,timestamptz,text,text)', 'EXECUTE')
            """
        ).fetchone()
    assert grants == (True, False, False, True, True, True, False, True, False, False, False, True, True, False, False)


@pytest.mark.parametrize("role", ["anon", "authenticated", "service_role"])
def test_browser_and_bypass_roles_cannot_read_private_auth_tables(role):
    with psycopg.connect(DATABASE_URL) as conn:
        with pytest.raises(psycopg.errors.InsufficientPrivilege):
            with conn.transaction():
                conn.execute(f"set local role {role}")
                conn.execute("select * from satyam_private.users limit 1")


def test_runtime_role_can_read_private_user_but_cannot_delete():
    with psycopg.connect(DATABASE_URL) as conn:
        conn.execute("set local role satyam_authenticator")
        conn.execute("select id from satyam_private.users limit 1")
        with pytest.raises(psycopg.errors.InsufficientPrivilege):
            with conn.transaction():
                conn.execute("delete from satyam_private.users where false")
