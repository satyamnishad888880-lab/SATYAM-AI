"""One-shot credential bootstrap and permission migration for Railway staging only.

This runner is deliberately scoped to the isolated SATYAM AI OTP staging
Postgres. It never prints connection strings, passwords, OTPs or tokens.
"""
from __future__ import annotations

import base64
import hashlib
import os
import psycopg
from psycopg import sql

ROLE = "satyam_authenticator_login"
RUNTIME_ROLE = "satyam_authenticator"
CURRENT_STAGE = "startup"

MIGRATIONS = {
    "20261227_04_staging_otp_signup_permissions.sql": [
        """grant insert (email, email_verified_at, status)
            on satyam_private.users to satyam_authenticator""",
        """drop policy if exists satyam_backend_users_signup_insert
            on satyam_private.users""",
        """create policy satyam_backend_users_signup_insert
            on satyam_private.users for insert to satyam_authenticator
            with check (
                status = 'active'
                and email_verified_at is not null
                and email_verified_at <= clock_timestamp()
            )""",
    ],
    "20261227_05_staging_otp_purpose_read.sql": [
        """grant select (id, user_id, email_normalized, purpose, otp_hash,
                      expires_at, attempt_count, max_attempts,
                      consumed_at, locked_at)
            on satyam_private.otp_verifications to satyam_authenticator""",
    ],
}


def safe_fail(exc: Exception) -> None:
    # Do not echo driver diagnostics because they may contain connection data.
    print(f"STAGING_BOOTSTRAP_FAILED type={type(exc).__name__}")
    raise SystemExit(1)


def main() -> None:
    global CURRENT_STAGE
    CURRENT_STAGE = "input_validation"
    admin_url = os.environ.get("DATABASE_ADMIN_URL")
    password_b64 = os.environ.get("OTP_LOGIN_PASSWORD_B64")
    if not admin_url or not password_b64:
        raise RuntimeError("Required staging bootstrap inputs are missing")
    password = base64.urlsafe_b64decode(password_b64 + "=" * (-len(password_b64) % 4)).decode("utf-8")
    if len(password) < 40:
        raise RuntimeError("Required staging bootstrap inputs are missing or invalid")

    CURRENT_STAGE = "admin_database_connection"
    with psycopg.connect(admin_url, autocommit=False) as conn:
        CURRENT_STAGE = "schema_guard"
        # Refuse to run against a database without the expected isolated schema.
        schema = conn.execute(
            "select exists (select 1 from information_schema.schemata "
            "where schema_name='satyam_private')"
        ).fetchone()[0]
        tables = conn.execute(
            "select count(*) from information_schema.tables "
            "where table_schema='satyam_private' "
            "and table_name in ('users','otp_verifications','otp_daily_quota','login_sessions')"
        ).fetchone()[0]
        if not schema or tables != 4:
            raise RuntimeError("Expected OTP staging schema is not present")

        CURRENT_STAGE = "role_password_rotation"
        runtime_role_exists = conn.execute(
            "select exists (select 1 from pg_roles where rolname=%s)",
            (RUNTIME_ROLE,),
        ).fetchone()[0]
        if not runtime_role_exists:
            conn.execute("create role satyam_authenticator nologin noinherit nobypassrls")

        login_role_exists = conn.execute(
            "select exists (select 1 from pg_roles where rolname=%s)",
            (ROLE,),
        ).fetchone()[0]
        if not login_role_exists:
            conn.execute("create role satyam_authenticator_login login noinherit nobypassrls")
        conn.execute(
            sql.SQL("alter role {} with login noinherit nobypassrls password {}").format(
                sql.Identifier(ROLE), sql.Literal(password)
            )
        )
        conn.execute(
            sql.SQL("grant {} to {}").format(
                sql.Identifier(RUNTIME_ROLE), sql.Identifier(ROLE)
            )
        )

        CURRENT_STAGE = "migration_ledger_and_permissions"
        # Preserve the existing public staging_schema_migrations ledger.
        # Track these isolated OTP grants in a dedicated private ledger so
        # the older three-entry ledger is not misinterpreted or rewritten.
        conn.execute("""
            create table if not exists satyam_private.staging_otp_migration_ledger (
                migration_name text primary key,
                checksum_sha256 text not null,
                applied_at timestamptz not null default clock_timestamp()
            )
        """)

        legacy = conn.execute("""
            select count(*) from information_schema.tables
             where table_schema='public' and table_name='staging_schema_migrations'
        """).fetchone()[0]
        legacy_rows = 0
        if legacy:
            legacy_rows = conn.execute(
                "select count(*) from public.staging_schema_migrations"
            ).fetchone()[0]

        conn.execute("grant usage on schema satyam_private to satyam_authenticator")
        for name, statements in MIGRATIONS.items():
            checksum = hashlib.sha256("\\n".join(statements).encode("utf-8")).hexdigest()
            prior = conn.execute(
                "select checksum_sha256 from satyam_private.staging_otp_migration_ledger "
                "where migration_name=%s",
                (name,),
            ).fetchone()
            if prior and prior[0] != checksum:
                raise RuntimeError("Migration checksum mismatch")
            if not prior:
                for statement in statements:
                    conn.execute(statement)
                conn.execute(
                    "insert into satyam_private.staging_otp_migration_ledger "
                    "(migration_name, checksum_sha256) values (%s,%s)",
                    (name, checksum),
                )

        CURRENT_STAGE = "permission_verification"
        checks = conn.execute("""
            select
              pg_has_role('satyam_authenticator_login','satyam_authenticator','MEMBER'),
              has_column_privilege('satyam_authenticator',
                'satyam_private.otp_verifications','purpose','SELECT'),
              (has_column_privilege('satyam_authenticator',
                'satyam_private.users','email','INSERT')
               and has_column_privilege('satyam_authenticator',
                'satyam_private.users','email_verified_at','INSERT')
               and has_column_privilege('satyam_authenticator',
                'satyam_private.users','status','INSERT')),
              exists (select 1 from pg_policies
                where schemaname='satyam_private'
                  and tablename='users'
                  and policyname='satyam_backend_users_signup_insert')
        """).fetchone()
        print(
            "STAGING_PERMISSION_CHECKS "
            f"login_member={bool(checks[0])} "
            f"purpose_select={bool(checks[1])} "
            f"users_insert={bool(checks[2])} "
            f"signup_policy={bool(checks[3])}",
            flush=True,
        )
        if not all(checks):
            raise RuntimeError("Staging permission verification failed")
        conn.commit()

    print(
        "STAGING_BOOTSTRAP_OK "
        f"role_password_rotated=true permissions_verified=true "
        f"otp_migrations={len(MIGRATIONS)} "
        f"legacy_ledger_rows_preserved={legacy_rows}"
    )


if __name__ == "__main__":
    try:
        main()
    except SystemExit:
        raise
    except Exception as exc:
        print(f"STAGING_BOOTSTRAP_STAGE={CURRENT_STAGE}")
        safe_fail(exc)
