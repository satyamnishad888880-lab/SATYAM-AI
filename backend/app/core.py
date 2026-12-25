from functools import lru_cache
from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic_settings import BaseSettings, SettingsConfigDict
from supabase import create_client

class Settings(BaseSettings):
    supabase_url: str
    supabase_anon_key: str
    supabase_service_role_key: str
    llm_base_url: str = "https://api.openai.com/v1"
    llm_api_key: str
    llm_model: str = "gpt-4o-mini"
    cors_origins: str = "http://localhost:5173"
    idempotency_lease_seconds: int = 120
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")
    @property
    def allowed_origins(self):
        return [x.strip() for x in self.cors_origins.split(",") if x.strip()]

@lru_cache
def settings():
    return Settings()

bearer = HTTPBearer(auto_error=False)
@lru_cache
def auth_client():
    s = settings()
    return create_client(s.supabase_url, s.supabase_anon_key)

def require_user(credentials: HTTPAuthorizationCredentials | None = Depends(bearer)):
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise HTTPException(401, "Bearer access token required")
    try:
        user = auth_client().auth.get_user(credentials.credentials).user
        if not user or not user.id:
            raise ValueError("Missing user")
        # user_id comes only from Supabase's verified token response.
        return {"user_id": str(user.id)}
    except Exception as exc:
        raise HTTPException(401, "Invalid or expired access token") from exc
