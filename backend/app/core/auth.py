from fastapi import Request
from app.auth_service import current_user

def require_user(request: Request):
    # SATYAM AI's own HttpOnly session cookie is the only accepted identity.
    return current_user(request)
