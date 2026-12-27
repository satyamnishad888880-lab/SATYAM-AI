"""Read-only diagnostic for SATYAM AI OTP staging bootstrap.

This program deliberately performs no DDL, DML, role changes, grants, ledger
writes, migrations, password rotation, or commits. All database sessions are
read-only and end with ROLLBACK.
"""
from __future__ import annotations

import base64
import os
import sys
import psycopg
from psycopg.conninfo import make_conninfo

LOGIN_ROLE = "satyam_authenticator_login"
RUNTIME_ROLE = "satyam_authenticator"
STAGE = "input_validation"


def emit(stage: str, outcome: str, detail: str = "") -> None:
    suffix = f" detail={detail}" if detail else ""
    print(f"STAGING_DIAGNOSTIC stage={stage} outcome={outcome}{suffix}", flush=True)


def main() -> int:
    global STAGE
    # Hard guard: this diagnostic may run only in the named Railway staging service.
    expected_identity = {
        "RAILWAY_PROJECT_ID": "42bd48bf-6836-427d-955f-f3aabf129186",
        "RAILWAY_ENVIRONMENT_ID": "f29da029-a95c-4cb8-ad8b-b9b3cb14b6e2",
        "RAILWAY_SERVICE_ID": "20b99a5b-a47e-4b05-a46b-2820246cad9f",
    }
    if any(os.environ.get(key) != value for key, value in expected_identity.items()):
        emit("staging_identity_guard", "FAIL", "project_environment_or_service_mismatch")
        return 1

    admin_url = os.environ.get("DATABASE_ADMIN_URL")
    password_b64 = os.environ.get("OTP_LOGIN_PASSWORD_B64")
    if not admin_url or not password_b64:
        emit(STAGE, "FAIL", "required_variable_missing")
        return 2

    try:
        raw = password_b64.encode("ascii")
        password = base64.urlsafe_b64decode(raw + b"=" * (-len(raw) % 4)).decode("utf-8")
        if len(password) < 40:
            emit(STAGE, "FAIL", "decoded_password_length_invalid")
            return 2
    except Exception:
        emit(STAGE, "FAIL", "password_encoding_invalid")
        return 2
    emit(STAGE, "PASS", "required_variables_present_and_encoding_valid")

    try:
        STAGE = "admin_connection_read_only"
        with psycopg.connect(admin_url, autocommit=True, connect_timeout=10) as conn:
            conn.execute("BEGIN READ ONLY")
            identity = conn.execute(
                "select current_database(), current_user"
            ).fetchone()
            schema_ok = conn.execute(
                "select exists (select 1 from information_schema.schemata "
                "where schema_name='satyam_private')"
            ).fetchone()[0]
            table_count = conn.execute(
                "select count(*) from information_schema.tables "
                "where table_schema='satyam_private' and table_name in "
                "('users','otp_verifications','otp_daily_quota','login_sessions')"
            ).fetchone()[0]
            role_rows = conn.execute(
                "select rolname from pg_roles where rolname in (%s,%s)",
                (LOGIN_ROLE, RUNTIME_ROLE),
            ).fetchall()
            ledger_exists = conn.execute(
                "select exists (select 1 from information_schema.tables "
                "where table_schema='satyam_private' "
                "and table_name='staging_otp_migration_ledger')"
            ).fetchone()[0]
            ledger_count = 0
            if ledger_exists:
                ledger_count = conn.execute(
                    "select count(*) from satyam_private.staging_otp_migration_ledger"
                ).fetchone()[0]
            conn.execute("ROLLBACK")
        emit(STAGE, "PASS",
             f"database_identity_verified=true schema_present={bool(schema_ok)} "
             f"expected_tables={table_count}/4 roles_present={len(role_rows)}/2 "
             f"otp_ledger_present={bool(ledger_exists)} otp_ledger_rows={ledger_count}")
        if not schema_ok or table_count != 4:
            emit("schema_guard", "FAIL", "expected_staging_schema_or_tables_missing")
            return 3

        # Read-only catalog inspection only: no DDL, DML, or schema changes.
        STAGE = "max_attempts_default_read_only"
        default_row = conn.execute(
            "select pg_get_expr(d.adbin, d.adrelid) "
            "from pg_attribute a "
            "join pg_class c on c.oid = a.attrelid "
            "join pg_namespace n on n.oid = c.relnamespace "
            "left join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum "
            "where n.nspname = 'satyam_private' "
            "and c.relname = 'otp_verifications' "
            "and a.attname = 'max_attempts' and not a.attisdropped"
        ).fetchone()
        default_expr = default_row[0] if default_row else None
        normalized_default = (default_expr or "").replace(" ", "").lower()
        if normalized_default not in {"5", "5::integer", "5::int", "(5)", "(5)::integer", "(5)::int"}:
            conn.execute("ROLLBACK")
            emit(STAGE, "FAIL", "max_attempts_default_missing_or_not_5")
            return 7
        conn.execute("ROLLBACK")
        emit(STAGE, "PASS", "max_attempts_default=5_read_only")

    except Exception as exc:
        emit(STAGE, "FAIL", type(exc).__name__)
        return 4

    try:
        STAGE = "dedicated_login_auth_read_only"
        login_dsn = make_conninfo(admin_url, user=LOGIN_ROLE, password=password)
        with psycopg.connect(login_dsn, autocommit=True, connect_timeout=10) as conn:
            conn.execute("BEGIN READ ONLY")
            membership = conn.execute(
                "select pg_has_role(current_user, %s, 'MEMBER')",
                (RUNTIME_ROLE,),
            ).fetchone()[0]
            conn.execute("ROLLBACK")
        emit(STAGE, "PASS", f"login_authentication_succeeded runtime_role_membership={bool(membership)}")
        if not membership:
            emit("role_membership", "FAIL", "runtime_role_membership_missing")
            return 5
    except Exception as exc:
        # Emit only structured PostgreSQL identifiers; never exception text or DSNs.
        if isinstance(exc, psycopg.Error):
            sqlstate = exc.sqlstate or "none"
            raw_error = str(exc).lower()
            categories = (
                ("password_authentication_failed", ("password authentication failed", "invalid password")),
                ("role_authentication_config", ("does not exist", "no pg_hba.conf entry", "pg_hba.conf")),
                ("hostname_resolution", ("could not translate host name", "name or service not known", "temporary failure in name resolution")),
                ("connection_refused", ("connection refused",)),
                ("connection_timeout", ("timeout expired", "connection timed out", "operation timed out")),
                ("tls_or_ssl_configuration", ("ssl error", "certificate verify failed", "no encryption")),
                ("network_unreachable", ("network is unreachable", "no route to host")),
            )
            category = next((name for name, phrases in categories if any(p in raw_error for p in phrases)), "unclassified_client_connection_error")
            diag = getattr(exc, "diag", None)
            severity = getattr(diag, "severity_nonlocalized", None) if diag else None
            safe_severity = severity if severity in {"FATAL", "ERROR", "PANIC"} else "unknown"
            emit(STAGE, "FAIL", f"exception={type(exc).__name__} sqlstate={sqlstate} severity={safe_severity} category={category}")
        else:
            emit(STAGE, "FAIL", f"exception={type(exc).__name__} sqlstate=not_applicable")
        return 6

    emit("complete", "PASS", "read_only_checks_only_no_mutations_performed")
    return 0


if __name__ == "__main__":
    sys.exit(main())
