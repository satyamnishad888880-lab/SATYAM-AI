from functools import lru_cache
from supabase import create_client
from app.core import settings

@lru_cache
def db():
    s = settings()
    # Server-only service role client. Never expose this client/key to the browser.
    return create_client(s.supabase_url, s.supabase_service_role_key)
