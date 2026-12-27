"""One-shot, guarded runner for the isolated Railway staging OTP migrations.

Default mode is a no-connection dry run. Applying migrations requires BOTH
--apply and an explicit OTP_MIGRATION_CONFIRM value. This is intentionally
separate from the normal OTP API service.
"""
from __future__ import annotations

import argparse
import hashlib
import os
import re
from pathlib import Path
from urllib.parse import urlparse

import psycopg

MIGRATIONS = (
    "20261227_custom_otp_engine.sql",
    "20261227_02_custom_otp_security_functions.sql",
    "20261227_03_custom_otp_least_privilege.sql",
)
EXPECTED_TARGET = "satyam-ai-otp-staging/staging"
CONFIRM_VALUE = "RUN_OTP_MIGRATIONS_ON_SATYAM_AI_STAGING"


def migration_body(sql: str) -> str:
    """Remove outer transaction markers while preserving leading/trailing SQL comments."""
    begin = re.search(r"(?im)^[ \t]*begin[ \t]*;[ \t]*(?:\r?\n)?", sql)
    commits = list(re.finditer(r"(?im)^[ \t]*commit[ \t]*;[ \t]*(?:\r?\n)?", sql))
    if begin is None or not commits or commits[-1].start() <= begin.end():
        raise RuntimeError("Migration transaction wrapper is missing or malformed")
    end = commits[-1]
    return sql[:begin.start()] + sql[begin.end():end.start()] + sql[end.end():]

def load_migrations() -> list[tuple[str, str, str]]:
    root = Path(__file__).resolve().parent / "migrations"
    loaded = []
    for name in MIGRATIONS:
        path = root / name
        if not path.is_file():
            raise RuntimeError(f"Required migration file is missing: {name}")
        raw = path.read_text(encoding="utf-8")
        digest = hashlib.sha256(raw.encode("utf-8")).hexdigest()
        loaded.append((name, digest, migration_body(raw)))
    return loaded


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--apply", action="store_true", help="apply migrations (requires a separate confirmation token)")
    parser.add_argument("--dry-run", action="store_true", help="validate files only; this is the default")
    args = parser.parse_args()

    migrations = load_migrations()
    print(f"Validated {len(migrations)} migration files in the required order:")
    for name, digest, _ in migrations:
        print(f"- {name} sha256={digest}")

    if not args.apply:
        print("DRY RUN ONLY: no database connection opened; no SQL executed.")
        return 0

    if os.environ.get("OTP_MIGRATION_TARGET") != EXPECTED_TARGET:
        raise RuntimeError("Refusing to apply: OTP_MIGRATION_TARGET does not exactly match the staging project/environment.")
    if os.environ.get("OTP_MIGRATION_CONFIRM") != CONFIRM_VALUE:
        raise RuntimeError("Refusing to apply: explicit OTP_MIGRATION_CONFIRM token is missing.")
    dsn = os.environ.get("DATABASE_ADMIN_URL")
    if not dsn:
        raise RuntimeError("Refusing to apply: DATABASE_ADMIN_URL is not set.")
    host = urlparse(dsn).hostname
    if host != "postgres.railway.internal":
        raise RuntimeError("Refusing to apply: database host is not the expected private Railway Postgres endpoint.")

    with psycopg.connect(dsn, autocommit=False) as conn:
        identity = conn.execute(
            "select current_database() as db_name, current_user as db_user"
        ).fetchone()
        print(f"Connected to private staging database: database={identity[0]}, role={identity[1]}")

        ledger_exists = conn.execute(
            "select to_regclass('satyam_private.schema_migrations')"
        ).fetchone()[0]
        schema_exists = conn.execute(
            "select exists (select 1 from information_schema.schemata where schema_name='satyam_private')"
        ).fetchone()[0]
        if schema_exists and ledger_exists is None:
            raise RuntimeError(
                "Refusing to apply: satyam_private exists without the runner ledger; state may be partial or manually changed."
            )

        for index, (name, digest, body) in enumerate(migrations):
            if ledger_exists is not None:
                prior = conn.execute(
                    "select checksum from satyam_private.schema_migrations where migration_name=%s",
                    (name,),
                ).fetchone()
                if prior:
                    if prior[0] != digest:
                        raise RuntimeError(f"Refusing to continue: checksum changed for already-applied migration {name}.")
                    print(f"Already applied; checksum matches: {name}")
                    continue

            with conn.transaction():
                conn.execute(body, prepare=False)
                if index == 0 and ledger_exists is None:
                    conn.execute(
                        """create table satyam_private.schema_migrations (
                               migration_name text primary key,
                               checksum text not null,
                               applied_at timestamptz not null default now()
                           )"""
                    )
                    conn.execute("revoke all on satyam_private.schema_migrations from public")
                    ledger_exists = "satyam_private.schema_migrations"
                conn.execute(
                    "insert into satyam_private.schema_migrations (migration_name, checksum) values (%s, %s)",
                    (name, digest),
                )
            print(f"Applied successfully: {name}")

    print("All three staging OTP migrations completed.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
