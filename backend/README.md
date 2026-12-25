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
