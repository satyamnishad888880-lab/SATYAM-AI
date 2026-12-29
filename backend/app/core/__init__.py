"""Core package exports with lazy legacy integrations.

The OTP-only staging app imports modules under ``app.core`` without needing
Supabase authentication or the shared application settings. Keep the legacy
exports available to callers, but do not import them during package startup.
"""

__all__ = ["auth_client", "require_user", "settings"]


def __getattr__(name: str):
    if name in ("auth_client", "require_user"):
        from app.core import auth

        return getattr(auth, name)
    if name == "settings":
        from app.core.config import settings

        return settings
    raise AttributeError(f"module {__name__!r} has no attribute {name!r}")
