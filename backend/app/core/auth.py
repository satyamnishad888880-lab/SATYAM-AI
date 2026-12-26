from functools import lru_cache
import re

from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from supabase import create_client

from app.core.config import settings
from app.core.custom_auth import verify_session_token

bearer = HTTPBearer(auto_error=False)
_CUSTOM_TOKEN = re.compile(r"^[A-Za-z0-9_-]{43}$")


@lru_cache
def auth_client():
    config = settings()
    return create_client(config.supabase_url, config.supabase_anon_key)


def require_user(credentials: HTTPAuthorizationCredentials | None = Depends(bearer)):
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise HTTPException(status_code=401, detail="Bearer access token required")

    token = credentials.credentials

    # Opaque custom tokens are routed only to the custom verifier. A failed
    # custom check MUST NOT fall through to Supabase Auth.
    if _CUSTOM_TOKEN.fullmatch(token):
        try:
            return verify_session_token(token)
        except Exception as exc:
            raise HTTPException(status_code=401, detail="Invalid or expired session") from exc

    # Existing Supabase Auth JWTs remain supported during the migration window.
    # Only JWT-shaped tokens are eligible for this path.
    if token.count(".") != 2:
        raise HTTPException(status_code=401, detail="Invalid or expired bearer token")
    try:
        verified = auth_client().auth.get_user(token).user
        if verified is None or not verified.id:
            raise ValueError("Supabase Auth returned no verified user")
        return {"user_id": str(verified.id), "auth_method": "supabase"}
    except Exception as exc:
        raise HTTPException(status_code=401, detail="Invalid or expired bearer token") from exc
