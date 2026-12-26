from functools import lru_cache
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    supabase_url: str
    supabase_anon_key: str
    supabase_service_role_key: str
    llm_base_url: str = "https://api.openai.com/v1"
    llm_api_key: str
    llm_model: str = "gpt-4o-mini"
    llm_max_output_tokens: int = 2048
    cors_origins: str = "http://localhost:5173"
    idempotency_lease_seconds: int = 120

    # Custom OTP/session service remains disabled until all server-only values
    # are configured. DATABASE_URL must point to a private Postgres endpoint.
    database_url: str | None = None
    otp_pepper: str | None = None
    resend_api_key: str | None = None
    resend_from_email: str | None = None
    session_ttl_days: int = 30

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    @property
    def allowed_origins(self):
        return [x.strip() for x in self.cors_origins.split(",") if x.strip()]


@lru_cache
def settings():
    return Settings()
