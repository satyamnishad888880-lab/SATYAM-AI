import os, pathlib
from urllib.parse import urlparse, urlunparse
import psycopg
from psycopg import sql
import uvicorn

ROOT = pathlib.Path(__file__).parent
MIGRATIONS = [
    "migrations/20261227_custom_otp_engine.sql",
    "migrations/20261227_02_custom_otp_security_functions.sql",
    "migrations/20261227_03_custom_otp_least_privilege.sql",
]

def main():
    admin = os.environ["DATABASE_ADMIN_URL"]
    login_password = os.environ["OTP_LOGIN_PASSWORD"]
    parsed = urlparse(admin)
    with psycopg.connect(admin, autocommit=True) as conn:
        conn.execute("create table if not exists public.staging_schema_migrations (version text primary key, applied_at timestamptz not null default now())")
        for item in MIGRATIONS:
            version = pathlib.Path(item).name
            if conn.execute("select 1 from public.staging_schema_migrations where version=%s", (version,)).fetchone():
                continue
            conn.execute((ROOT / item).read_text(), prepare=False)
            conn.execute("insert into public.staging_schema_migrations(version) values (%s)", (version,))
        conn.execute(sql.SQL("alter role satyam_authenticator_login with password {}").format(sql.Literal(login_password)))
    runtime = urlunparse(parsed._replace(netloc=f"satyam_authenticator_login:{login_password}@{parsed.hostname}:{parsed.port or 5432}"))
    os.environ["DATABASE_URL"] = runtime
    uvicorn.run("app.otp_main:app", host="0.0.0.0", port=int(os.environ.get("PORT", "8000")))

if __name__ == "__main__":
    main()
