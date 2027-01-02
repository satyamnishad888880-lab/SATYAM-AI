# SATYAM AI FastAPI backend

## SATYAM-owned email OTP and sessions

SATYAM AI owns the email OTP flow, account registry and sessions. Runtime login/signup does not call Supabase Auth: no `signInWithOtp`, `verifyOtp`, Admin API, magic link, password auth, or Supabase Auth session. The backend uses Supabase Postgres through its server-only service-role client as a database transport; identity records live in `public.users`, codes in `public.otp_codes`, and sessions in `public.sessions`.

- `POST /api/auth/send-otp`: creates a cryptographically random 6-digit code, stores a salted + peppered SHA-256 digest, and sends it through the configured SMTP or Resend provider.
- `POST /api/auth/verify-otp`: atomically consumes the code, upserts a SATYAM-owned user, then issues a SATYAM-signed HttpOnly cookie.
- `GET /api/auth/me`: validates the SATYAM session and returns the account, profile and preferences.
- `POST /api/auth/logout`: revokes the session and clears the cookie.
- `POST /api/v1/chat/stream`: accepts the same SATYAM HttpOnly cookie; it does not verify Supabase Auth bearer tokens.

The browser never receives the service-role key, OTP pepper, session signing key, SMTP App Password or Resend key. The session cookie is Secure, HttpOnly and SameSite=None. Frontend requests use `credentials: include`. `https://localhost` is always an allowed origin for the Capacitor Android app; `CORS_ORIGINS` supplies any additional exact frontend origins. POST requests with an Origin outside this allowlist are rejected.

## OTP email providers

Gmail SMTP is the initial provider:
- `OTP_EMAIL_PROVIDER=smtp`
- `SMTP_HOST=smtp.gmail.com`
- `SMTP_PORT=587` (STARTTLS) or `465` (implicit TLS)
- `SMTP_EMAIL` is the business Gmail sender address
- `SMTP_APP_PASSWORD` is the Google App Password, not the normal Gmail password
- `SMTP_FROM_NAME=SATYAM AI`

To switch later, set `OTP_EMAIL_PROVIDER=resend`, then configure `RESEND_API_KEY` and `RESEND_FROM_EMAIL` for a verified sender/domain. No frontend changes are required.

## Required Render backend environment

Required:
- `SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY` (backend only; Postgres data transport and service-role access)
- `LLM_API_KEY`
- `OTP_EMAIL_PROVIDER=smtp`
- `SMTP_HOST=smtp.gmail.com`
- `SMTP_PORT=587` (or 465)
- `SMTP_EMAIL`
- `SMTP_APP_PASSWORD`
- `OTP_PEPPER` (random high-entropy secret, 32+ bytes)
- `SESSION_SIGNING_KEY` (different random high-entropy secret, 32+ bytes)
- `CORS_ORIGINS` (comma-separated exact frontend origins; `https://localhost` is always allowed)

Optional:
- `LLM_BASE_URL` (default OpenAI-compatible endpoint)
- `LLM_MODEL` (default `gpt-4o-mini`)
- `SESSION_TTL_DAYS` (default 30)
- `IDEMPOTENCY_LEASE_SECONDS` (default 120)
- `SMTP_FROM_NAME` (default `SATYAM AI`)
- `RESEND_API_KEY` and `RESEND_FROM_EMAIL` (only when provider is Resend)

Frontend build variable: `VITE_API_BASE_URL` points to the backend and belongs on the frontend build environment. Never put backend secrets in any `VITE_*` variable. Do not configure `DATABASE_URL`, `SESSION_SECRET`, or `JWT_SECRET`; this implementation does not read them.

## Database migration

`migrations/20261231_custom_otp_auth.sql` creates `public.users`, `public.otp_codes`, and `public.sessions`, adds the atomic single-use OTP function, and repoints existing public user foreign keys to `public.users`. It includes a one-time import of existing account IDs/emails from `auth.users` solely to preserve current game data; no runtime login/signup path uses `auth.users`. The migration has NOT been applied to any live database. Review the SQL, backup and rollback plan before applying it.

RLS is enabled on the three private auth tables and anon/authenticated grants are revoked. The service-role client bypasses RLS, so every protected backend query must derive `user_id` from the verified SATYAM session and scope the query to that UUID. Do not accept a client-supplied user ID. Existing public RLS policies based on `auth.uid()` do not authenticate the custom cookie; the browser must not query user-owned tables directly. Access them only through backend routes that enforce SATYAM session ownership.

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

The existing chat streaming implementation has an older persisted-chat contract and remains separately governed. This auth change does not alter chat persistence.
