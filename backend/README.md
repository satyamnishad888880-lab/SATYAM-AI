# SATYAM AI FastAPI backend

Python 3.11+ starter matching the React client's `POST /api/v1/chat/stream` SSE contract.

## Local run (from repository root)

```bash
cd backend
python -m venv .venv
source .venv/bin/activate
# Windows PowerShell: .venv\\Scripts\\Activate.ps1
pip install -r requirements.txt
cp .env.example .env
# Edit .env with Supabase and LLM provider values.
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

Health: http://localhost:8000/health  
API docs: http://localhost:8000/docs

Set `VITE_API_BASE_URL=http://localhost:8000` in the frontend environment and restart Vite.

## Database migration prerequisite

Before deploying this backend revision, apply `backend/migrations/20261225_complete_chat_request.sql` to the same Supabase project. It creates a service-role-only PostgreSQL function that validates and locks the active lease, inserts the assistant message, and marks the idempotency record completed in one transaction. If a worker's lease was reclaimed, the function raises before inserting the assistant message. The transaction lock also serializes completion against a concurrent lease reclaim.

## Security and idempotency

- `app/core/auth.py` verifies the bearer token with Supabase Auth and derives the user ID only from the verified user object. Request-body `user_id` is not part of the schema and is never used.
- `app/core/config.py` contains backend settings. Service-role credentials are backend-only; never place them in a `VITE_*` variable.
- A conversation is created for the verified user if it does not exist; an existing conversation owned by someone else is returned as not found.
- Idempotency is scoped by `(user_id, key)`. A different payload hash returns HTTP 409. A live processing lease returns HTTP 409. Expired processing records and failed records can be reclaimed with compare-and-swap on the old `created_at`.
- Completion is delegated to the transactional `complete_chat_request` function. The database checks the exact lease token and performs assistant-message insertion plus idempotency completion atomically, preventing stale workers from leaving orphan assistant messages.
- Lease duration defaults to 120 seconds (`IDEMPOTENCY_LEASE_SECONDS`). Before production, add lease heartbeats for long generations and database-backed concurrent-worker integration tests.
- Attachments are deliberately rejected until an authenticated upload/storage contract exists.

## Stale-worker fencing smoke checklist

Run this against a non-production Supabase project after applying the migration:

1. Worker A claims an idempotency key and records lease token A.
2. Let A's lease expire; worker B reclaims the same key and records lease token B.
3. Ask worker A to complete using token A. The RPC must fail, no assistant message containing A's late answer may be inserted, and B's processing lease must remain unchanged.
4. Ask worker B to complete using token B. Exactly one assistant message should be inserted and the idempotency row should become `completed` with that message ID as `response_ref`.
5. Retry B's same request/key. The saved response should replay without a second assistant message.

The pytest unit test verifies that the backend routes completion through the atomic RPC and performs no separate message insert when the lease is stale. The database concurrency steps above still require execution against Supabase; they are not claimed as passed by the unit test.

## Current limitations

This is a starter, not production-hardened. Provider retries, rate limiting, usage quotas, disconnect cancellation, lease heartbeat, structured observability, and full integration tests remain future work. A worker crash is recoverable after the lease expires; it is not immediately resumed.


## Custom email OTP and dual bearer-auth draft

This branch contains a draft custom OTP flow. It is not production-enabled until
the migrations are reviewed and applied to a disposable PostgreSQL database,
all integration tests pass, and the frontend auth transition is implemented.

Server-only settings:
- `DATABASE_URL`: private PostgreSQL connection string. Do not use a browser
  variable and never expose it to Vite. Use the dedicated `satyam_authenticator_login` PostgreSQL login role;
  the backend immediately executes `SET ROLE satyam_authenticator` per connection.
  Never connect this service as `postgres` or `service_role`.
- `OTP_PEPPER`: high-entropy server secret of at least 32 bytes.
- `RESEND_API_KEY` and `RESEND_FROM_EMAIL`: server-side email delivery.
- `SESSION_TTL_DAYS`: custom opaque session lifetime (default 30).

Routes:
- `POST /api/v1/auth/send-otp`: reserves the per-email quota, stores a keyed
  OTP digest, and sends the code through Resend. Responses use a generic
  message and always return a challenge ID to reduce account enumeration.
- `POST /api/v1/auth/verify-otp`: locks the challenge row, checks its HMAC
  using Python `hmac.compare_digest`, records failed attempts or consumes the
  challenge, and inserts the session within one database transaction. Only
  the raw 256-bit token is returned; the digest is never compared in SQL.
- `POST /api/v1/auth/logout`: revokes custom sessions server-side. During
  dual support, Supabase JWT logout still requires the frontend Supabase
  sign-out because this endpoint does not claim to revoke that JWT.

Dual-auth routing is token-shape based: canonical 43-character base64url
opaque tokens go only to the custom verifier; three-segment JWTs go only to
Supabase Auth. A failed custom-token verification never falls back to Supabase.

### Disposable PostgreSQL integration test plan

Never set `TEST_DATABASE_URL` to the live Supabase project.

1. Start an isolated PostgreSQL 16 instance (for example, a temporary
   GitHub Actions service container or disposable local container).
2. Create a fresh test database and apply, in order,
   `20261227_custom_otp_engine.sql` and
   `20261227_02_custom_otp_security_functions.sql`, and
   `20261227_03_custom_otp_least_privilege.sql`.
3. Install backend test dependencies, including the psycopg driver.
4. Set `TEST_DATABASE_URL` only for that disposable database and run
   `pytest backend/tests/test_otp_transactions.py backend/tests/test_session_auth.py -q`.
5. Confirm wrong-attempt locking, expired/consumed challenge rejection,
   concurrent correct submissions producing exactly one session, session
   rotation, reuse-family revocation, expiry, and logout revocation.
6. Destroy the disposable database/container and unset the test URL.

The CI workflow applies all three migrations only to its disposable PostgreSQL
16 service. OTP comparison is performed in Python with `hmac.compare_digest`
while the challenge row remains locked in the same transaction as attempt
accounting/consumption and session insertion. The third migration removes the
broad `service_role` table grants and creates a NOLOGIN, NOBYPASSRLS runtime
role plus a separate NOINHERIT login role. A database administrator must set
the login password out of band and configure `DATABASE_URL` for that login;
the application then switches to `satyam_authenticator` on each connection.
The runtime role receives column-level SELECT on only the user ID, normalized
email, and status; narrow SELECT/INSERT/UPDATE columns on OTP, quota, and
session tables; and only the required function EXECUTE grants. Password hashes,
phone numbers, session IP/user-agent metadata, DELETE, TRUNCATE, and
`login_attempts` are not readable or writable by this role; it has no BYPASSRLS. Browser
roles and service_role have no grants on the private auth tables.

This remains a draft: CI proof against disposable PostgreSQL does not apply
migrations to the live project, provision a production database password, or
complete the frontend AuthGate transition. Live migration and deployment still
require separate explicit approval.
