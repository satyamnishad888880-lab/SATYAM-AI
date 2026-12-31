# SATYAM AI FastAPI backend

## Custom SATYAM AI authentication

Email OTP and sessions are owned by this backend. Supabase Auth is not used to send OTPs, verify OTPs, create browser sessions, or redirect users. The backend uses the Supabase Admin API only to create/find the canonical `auth.users` UUID after a valid OTP. This preserves existing foreign keys and signup triggers.

- `POST /api/auth/send-otp`: creates a cryptographically random 6-digit code, stores a salted + peppered SHA-256 digest, and sends the code through Resend.
- `POST /api/auth/verify-otp`: atomically consumes the code, resolves or creates the `auth.users` registry row, then issues a SATYAM-signed HttpOnly cookie.
- `GET /api/auth/me`: validates the SATYAM session and returns the account, profile and preferences.
- `POST /api/auth/logout`: revokes the session and clears the cookie.
- `POST /api/v1/chat/stream`: accepts the same SATYAM HttpOnly cookie; it no longer verifies Supabase Auth bearer tokens.

The browser never receives the session signing key, OTP pepper, service-role key, or Resend key. The session cookie is Secure, HttpOnly and SameSite=Lax. Frontend requests use `credentials: include`; there is no emailRedirectTo, callback URL, magic-link or Supabase Auth session.

## Required backend environment

- `SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY` (backend only; used for auth.users registry and protected server-side data queries)
- `LLM_API_KEY`
- `RESEND_API_KEY`
- `RESEND_FROM_EMAIL` (must be a verified sender/domain in Resend; Resend's onboarding sender is suitable only for its documented test limitations)
- `OTP_PEPPER` (random high-entropy secret, 32+ bytes)
- `SESSION_SIGNING_KEY` (independent random high-entropy secret, 32+ bytes)
- `CORS_ORIGINS` (include the exact production frontend origin)
- `SESSION_TTL_DAYS` (optional; defaults to 30)

Frontend build variable: `VITE_API_BASE_URL` pointing at the backend. Never put service-role, Resend or signing secrets in a Vite variable.

## Database migration

`migrations/20261231_custom_otp_auth.sql` creates private OTP and session tables and a row-locking single-use consume function. It has NOT been applied to any live database. Apply it only after explicit approval and a reviewed backup/rollback plan. The function is executable only by service_role; tables have RLS enabled and no anon/authenticated grants.

Existing starter-profile triggers on `auth.users` remain the source of initial profile/preferences rows. The Admin API is used only after OTP verification to preserve canonical UUIDs. No password, Supabase OTP, Supabase verifyOtp, or magic-link method is called.

## Data/RLS boundary

The current backend uses the service-role client for server-side profile/preferences reads. Therefore browser RLS does not run on those backend queries; authorization must be enforced by deriving `user_id` exclusively from the verified SATYAM session and filtering every query by that UUID. Never accept a user_id from the request body. Do not expose the service-role key. Direct browser Supabase queries must not be added unless a supported custom JWT/third-party auth integration is separately designed and reviewed.

## Local run

Python 3.11+:
```sh
cd backend
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

## Existing chat persistence

The existing chat streaming implementation has an older persisted-chat contract and remains separately governed. The custom auth change does not change the chat persistence model or apply any database migrations.
