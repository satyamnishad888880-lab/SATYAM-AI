# SATYAM AI — secure runtime configuration and Android APK setup

## A. Custom-auth PostgreSQL runtime credentials (backend only)

This is a configuration note, not a request to apply a migration or connect to the live Supabase database.

The restricted PostgreSQL roles are introduced by the separately reviewed custom-auth migration. Only after that migration has been separately approved and applied to the intended environment:

1. Set a unique, high-entropy password for `satyam_authenticator_login` out-of-band in the database provider's secure SQL/credential interface. Do not put the password in chat, a commit, a PR, a workflow log, or a checked-in `.env` file.
2. Configure the backend host's secret `DATABASE_URL` to connect as `satyam_authenticator_login`, never as `postgres` or `service_role`. URL-encode reserved characters in the password.
3. The backend must execute `SET ROLE satyam_authenticator` for each connection, as implemented in the custom-auth branch. Keep `DATABASE_URL` server-side only; never use a `VITE_*` prefix.
4. Keep `OTP_PEPPER`, `RESEND_API_KEY`, and `RESEND_FROM_EMAIL` as backend-host secrets. `OTP_PEPPER` must be a random secret of at least 32 bytes.
5. Do not copy these backend-only secrets into GitHub Actions Android build secrets. The Android build does not need direct database credentials or the OTP pepper.

Credential template (documentation only; do not paste a real password here):

`postgresql://satyam_authenticator_login:<URL_ENCODED_PASSWORD>@<DB_HOST>:5432/<DB_NAME>?sslmode=require`

No password or DATABASE_URL value has been generated, stored, or applied by this change. No database connection, migration, or Edge Function deployment was performed.

## B. Android build-time frontend configuration

The Android web bundle needs these real values in GitHub Actions repository secrets or variables:

- `VITE_SUPABASE_URL` — HTTPS Supabase project URL.
- `VITE_SUPABASE_PUBLISHABLE_KEY` — publishable/anon client key; never a service-role key.
- `VITE_API_BASE_URL` — HTTPS public backend API base URL.

The workflow validates presence and HTTPS URL shape before dependency installation/build. A successful shape check does not prove that the endpoints or credentials are valid; a successful build only proves compilation and packaging.

Do not add `DATABASE_URL`, `OTP_PEPPER`, `RESEND_API_KEY`, or `SUPABASE_SERVICE_ROLE_KEY` to the Android frontend environment.

## C. Secret verification limitation

GitHub does not reveal secret values through its repository API. This repository integration cannot confirm whether the three Android values are configured or whether their values are correct. The branch workflow performs a non-printing preflight when it runs. If any value is absent or malformed, it stops before building. Never print secrets to prove they exist.

## D. Scope and safety

- This setup lives on `feat/android-apk-workflow-draft`, based on the current `main` commit.
- `main` and PR #14 are not modified.
- PR #15 remains Draft and unmerged.
- No live DB migration, password provisioning, Edge deployment, release signing, Play Store upload, or paid service action is included.
