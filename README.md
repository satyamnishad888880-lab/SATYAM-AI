# SATYAM AI — JARVIS Dashboard

React + Vite frontend for SATYAM AI by Satyam Nishad.

## Frontend
- Responsive black/blue JARVIS-style dashboard.
- Supabase Auth email + password sign-in and account creation.
- Password recovery by secure Supabase recovery link; a valid recovery session is required before accepting a new password.
- Supabase session persistence and automatic token refresh.
- Streaming chat client using Server-Sent Events (SSE).
- Stop generation and retry support. Retry reuses the original idempotency key.
- Voice input/output through browser speech APIs where supported.
- Photo input for JPG, PNG, and WebP (5 MB each; up to four images per message).
- Ephemeral chat: messages remain in React memory only.
- Optional BYOK provider key stored in browser localStorage; never sent in the chat JSON body or URL.

## Environment
Set these frontend build-time variables:
- `VITE_SUPABASE_URL`: Supabase project URL.
- `VITE_SUPABASE_PUBLISHABLE_KEY`: Supabase publishable key (legacy anon key is supported for compatibility).
- `VITE_API_BASE_URL`: protected Python chat API origin.
- `VITE_AUTH_REDIRECT_URL` (optional): exact HTTPS URL allowed in Supabase Auth URL Configuration. Defaults to the current app origin.

Never put a Supabase service-role/secret key, database password, or model-provider secret in a `VITE_` variable.

## Authentication flow
- Existing users sign in using `supabase.auth.signInWithPassword({ email, password })`.
- New users use `supabase.auth.signUp({ email, password })`. If email confirmation is enabled in Supabase, the user follows the confirmation link and then signs in with the password. No six-digit OTP or magic-link sign-in is used in the main login path.
- Forgot password calls `resetPasswordForEmail` with the configured redirect URL.
- The app listens for the Supabase `PASSWORD_RECOVERY` event and only then displays the new-password form. After a successful password update, the current sessions are signed out and the user signs in again.
- Supabase Auth stores password hashes and manages sessions; SATYAM AI does not store raw passwords.
- Configure the Supabase Auth Site URL and exact allowed redirect URLs for the web deployment and Android callback before testing recovery on those platforms.

## Chat API contract
`POST /api/v1/chat/stream`

Required headers:
- `Authorization: Bearer <Supabase access token>`
- `Idempotency-Key: <unique request key>`
- `Accept: text/event-stream`
- `Content-Type: application/json`

The backend must validate the Supabase bearer token, enforce per-user conversation ownership, and make idempotency keys user-scoped. Chat content remains ephemeral and is not written to chat tables or object storage.

The frontend expects `globalThis.__SATYAM_AUTH__.getAccessToken()`; this adapter now returns the current Supabase access token.

## BYOK and provider
- BYOK is optional and sent over HTTPS in `X-Satyam-Provider-Key`, never in the JSON body or URL.
- The backend uses its configured OpenAI-compatible `LLM_BASE_URL` and `LLM_MODEL`; BYOK changes only the credential.
- Do not expose backend provider secrets in frontend variables.

## Android debug APK
- Native package ID: `com.satyam.ai`.
- Configure the three required frontend variables as GitHub Actions secrets/variables before building.
- Android recovery deep-link handling and allowed callback URL must be validated on a real device before treating password recovery as production-ready.
- The workflow creates a debug APK artifact; it does not deploy the web app or change Supabase settings.