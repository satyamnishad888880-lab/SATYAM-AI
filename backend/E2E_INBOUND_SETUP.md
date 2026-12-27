# Staging OTP inbound receiver and E2E runner

This package is restricted to Railway project `42bd48bf-6836-427d-955f-f3aabf129186`, environment `f29da029-a95c-4cb8-ad8b-b9b3cb14b6e2`. It does not modify schema or migrations.

## Railway services

Both services use repo `satyamnishad888880-lab/SATYAM-AI`, branch `staging/otp-inbound-e2e`, root directory `/backend`, builder `RAILPACK`, build command `pip install -r requirements.txt`.

- OTP Inbound Receiver: start command `uvicorn e2e_receiver.main:app --host 0.0.0.0 --port $PORT`; healthcheck `/health`; one replica.
- OTP E2E Runner: start command `python -m e2e_runner.main`; restart policy `NEVER`; one replica. Keep `E2E_ENABLED=false` until all receiver/webhook variables are set. Redeploy the runner to start one test run.

Do not deploy either service into another environment.

## Receiver variables

- `RESEND_INBOUND_API_KEY`: Resend API key with receiving-email read access.
- `RESEND_INBOUND_WEBHOOK_SECRET`: Resend webhook signing secret (Svix `whsec_` value).
- `E2E_WEBHOOK_SHARED_SECRET`: fresh high-entropy shared secret, also set on runner.
- `E2E_INBOX_DOMAIN`: generated Resend `<id>.resend.app` domain, without `@`.
- `E2E_INBOX_LOCALPART_PREFIX`: dedicated local-part prefix, e.g. `satya-otp-e2e`.
- `E2E_EXPECTED_SENDER`: exact sender configured on the staging OTP API.
- `E2E_EMAIL_TTL_SECONDS`: `300`.

Create the Resend inbound domain using the generated Resend address; no existing DNS/MX changes are needed. Add a Resend webhook for `email.received` targeting the receiver's public HTTPS URL plus `/webhooks/resend`. Store the signing secret only in Railway variables.

## Runner variables

- `E2E_ENABLED`: initially `false`; set `true` only when ready to run.
- `E2E_TARGET_ENV`: `staging`.
- `E2E_RAILWAY_PROJECT_ID`: `42bd48bf-6836-427d-955f-f3aabf129186`.
- `E2E_RAILWAY_ENVIRONMENT_ID`: `f29da029-a95c-4cb8-ad8b-b9b3cb14b6e2`.
- `E2E_OTP_API_SERVICE_ID`: `141ee302-29e7-4911-b1a3-548873d4f970`.
- `E2E_OTP_API_BASE_URL`: `https://otp-api-staging.up.railway.app`.
- `E2E_ALLOWED_INBOX_DOMAIN`: same generated Resend domain.
- `E2E_ALLOWED_INBOX_PREFIX`: same dedicated prefix.
- `E2E_WEBHOOK_INTERNAL_URL`: receiver private Railway URL, e.g. `http://otp-inbound-receiver.railway.internal:8080`.
- `E2E_WEBHOOK_SHARED_SECRET`: same secret as receiver.
- `E2E_DB_READONLY_URL`: separate read-only staging DB connection with SELECT only on the required tables.
- `E2E_CLEANUP_ENABLED`: `false`; the runner intentionally refuses to run if set otherwise.

## Test behavior

Each run generates a unique address under the allowlisted Resend domain. The receiver verifies Svix signatures, fetches the received message through Resend's Receiving API, validates exact sender and recipient, and stores only the six-digit code in process memory for up to the configured TTL. The runner polls the private claim endpoint using a per-run timestamp watermark.

The runner tests signup and verified-user creation, login and session creation, consumed-challenge replay rejection, and five wrong attempts on a fresh challenge. It never prints OTPs, email bodies, access tokens, passwords, or database URLs.

## Cleanup safety

Automatic cleanup is deliberately disabled. No cleanup DB role or FK/dependency proof has been provisioned. Each run uses a unique email and reports only pass/fail assertions; the test-created user and rows remain in staging until a separate, reviewed cleanup operation is authorized. Do not grant the runner admin DB credentials.

## Isolation

No main branch, PR #15, humble-delight, live Supabase, or Edge Function dependency. No migrations or DDL are run by either service.
