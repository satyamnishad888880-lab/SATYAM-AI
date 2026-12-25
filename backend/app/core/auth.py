from functools import lru_cache
from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from supabase import create_client
from app.core.config import settings

bearer = HTTPBearer(auto_error=False)

@lru_cache
def auth_client():
    config = settings()
    return create_client(config.supabase_url, config.supabase_anon_key)

def require_user(credentials: HTTPAuthorizationCredentials | None = Depends(bearer)):
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise HTTPException(status_code=401, detail="Bearer access token required")
    try:
        verified = auth_client().auth.get_user(credentials.credentials).user
        if verified is None or not verified.id:
            raise ValueError("Supabase Auth returned no verified user")
        # Identity is derived exclusively from the verified bearer token.
        return {"user_id": str(verified.id)}
    except Exception as exc:
        raise HTTPException(status_code=401, detail="Invalid or expired access token") from exc
