from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def test_custom_auth_endpoints_exist_and_supabase_auth_is_not_used_for_login():
    source = (ROOT / "app" / "main.py").read_text()
    service = (ROOT / "app" / "auth_service.py").read_text()
    assert '@app.post("/api/auth/send-otp")' in source
    assert '@app.post("/api/auth/verify-otp")' in source
    assert '@app.get("/api/auth/me")' in source
    assert '@app.post("/api/auth/logout")' in source
    assert "signInWithOtp" not in source
    assert "verifyOtp" not in source
    assert "auth.admin" not in service
    assert 'table("users")' in service
    assert 'table("sessions")' in service


def test_otp_migration_has_sat_owned_tables_atomic_single_use_and_rls():
    sql = (ROOT / "migrations" / "20261231_custom_otp_auth.sql").read_text().lower()
    assert "create table if not exists public.users" in sql
    assert "create table if not exists public.otp_codes" in sql
    assert "create table if not exists public.sessions" in sql
    assert "for update" in sql
    assert "consumed_at" in sql
    assert "enable row level security" in sql
    assert "grant execute" in sql


def test_email_provider_supports_gmail_smtp_and_resend_switch():
    service = (ROOT / "app" / "auth_service.py").read_text()
    config = (ROOT / "app" / "core" / "config.py").read_text()
    assert "SMTP_SSL" in service
    assert "starttls" in service
    assert 'provider == "resend"' in service
    assert "smtp_app_password" in config
