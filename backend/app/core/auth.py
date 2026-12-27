from functools import lru_cache
import re

from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from supabase import create_client

from app.core.config import settings
from app.core.custom_auth import verify_session_token

bearer = HTTPBearer(auto_error=False)
_BASE64URL_SEGMENT = re.compile(r"^[A-Za-z0-9_-]+$")
_JWT_SEGMENT_COUNT = 3


def classify_bearer_token(token: str) -> str | None:
    """Classify token shape without verifying it or relying on token length.

    JWT-shaped values are sent only to Supabase Auth. Dotless base64url
    candidates are sent only to the custom-session verifier, which performs
    canonical encoding validation and the database-backed session check.
    Everything else is rejected without calling either verifier.
    """
    if not isinstance(token, str) or not token:
        return None

    if token.count(".") == 2:
        segments = token.split(".")
        if len(segments) == _JWT_SEGMENT_COUNT and all(
            _BASE64URL_SEGMENT.fullmatch(segment) for segment in segments
        ):
            return "supabase_jwt"
        return None

    if "." not in token and _BASE64URL_SEGMENT.fullmatch(token):
        return "custom_session"

    return None


@lru_cache
def auth_client():
    config = settings()
    return create_client(config.supabase_url, config.supabase_anon_key)


def require_user(credentials: HTTPAuthorizationCredentials | None = Depends(bearer)):
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise HTTPException(status_code=401, detail="Bearer access token required")

    token = credentials.credentials
    token_type = classify_bearer_token(token)

    if token_type == "custom_session":
        try:
            # Custom verification includes canonical token validation and
            # server-side session/revocation/expiry checks. Never JWT-fallback.
            return verify_session_token(token)
        except Exception as exc:
            raise HTTPException(status_code=401, detail="Invalid or expired session") from exc

    if token_type == "supabase_jwt":
        try:
            verified = auth_client().auth.get_user(token).user
            if verified is None or not verified.id:
                raise ValueError("Supabase Auth returned no verified user")
            return {"user_id": str(verified.id)}
        except Exception as exc:
            raise HTTPException(status_code=401, detail="Invalid or expired bearer token") from exc

    raise HTTPException(status_code=401, detail="Invalid or expired bearer token")
