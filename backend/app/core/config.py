from functools import lru_cache
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    supabase_url: str
    supabase_anon_key: str = ""
    supabase_service_role_key: str
    llm_base_url: str = "https://api.openai.com/v1"
    llm_api_key: str
    llm_model: str = "gpt-4o-mini"
    llm_max_output_tokens: int = 2048
    cors_origins: str = "http://localhost:5173"
    idempotency_lease_seconds: int = 120
    otp_email_provider: str = "smtp"
    smtp_host: str = "smtp.gmail.com"
    smtp_port: int = 587
    smtp_email: str = ""
    smtp_app_password: str = ""
    smtp_from_name: str = "SATYAM AI"
    resend_api_key: str = ""
    resend_from_email: str = ""
    otp_pepper: str
    session_signing_key: str
    session_ttl_days: int = 30
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    @property
    def allowed_origins(self):
        origins = [x.strip() for x in self.cors_origins.split(",") if x.strip()]
        return list(dict.fromkeys([*origins, "https://localhost"]))


@lru_cache
def settings():
    return Settings()
