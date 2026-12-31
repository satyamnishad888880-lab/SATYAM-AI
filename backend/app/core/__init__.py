from fastapi import Request
from app.core.config import settings

def require_user(request: Request):
    # Lazy import avoids a package initialization cycle with auth_service.
    from app.auth_service import current_user
    return current_user(request)

__all__ = ["require_user", "settings"]
