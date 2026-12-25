# SATYAM AI — JARVIS Dashboard

React + Vite frontend for SATYAM AI by Satyam Nishad.

## Frontend features
- Responsive black/blue JARVIS-style dashboard.
- Streaming chat client using Server-Sent Events (SSE).
- Stop generation and retry support. Retry reuses the original idempotency key.
- Conversation ID is retained for the active chat so the backend can load multi-turn context.
- Voice input/output through browser speech APIs where supported.
- File attachment validation and base64 preparation (10 MB limit; backend upload/storage is not connected).
- Centralized API error handling.
- User-facing personality guidance uses neutral forms of address and keeps SATYAM clearly identified as an AI.

## Run
Install Node.js, then run:

```bash
npm install
npm run dev -- --host 0.0.0.0
```

Set `VITE_API_BASE_URL` to the protected Python API origin before running the frontend. Do not put provider secrets or Supabase service-role keys in Vite environment variables.

## Streaming API contract

`POST /api/v1/chat/stream`

Required headers:
- `Authorization: Bearer <Supabase access token>`
- `Idempotency-Key: <unique request key>`
- `Accept: text/event-stream`
- `Content-Type: application/json`

Example request body:

```json
{
  "conversation_id": "stable-conversation-id",
  "message": "Help me debug this code",
  "attachments": []
}
```

Expected SSE event types: `message_start`, `text_delta`, `tool_status`, `message_complete`, and `error`. A text delta may be sent as JSON with `type` and `delta`, or as an SSE event named `text_delta` with a `data:` payload. The server must validate the bearer token, enforce per-user conversation ownership, and make idempotency keys user-scoped. Reusing the same key on retry must not create a duplicate assistant response.

The frontend expects an auth adapter at `globalThis.__SATYAM_AUTH__.getAccessToken()`. This is intentionally not wired to Supabase until the separate auth/RLS review. Without an authenticated session, chat will show a sign-in-required error rather than silently sending an unauthenticated request.

## Important integration status
This branch contains frontend work only. No Supabase schema, RLS, backend code, provider configuration, secrets, or database migrations were changed. Multi-turn persistence and long-term memory require the separately reviewed backend/Supabase integration. File bytes are prepared in the browser request but no storage service or server-side file scanning has been connected yet.

The frontend personality guidance lives in `src/lib/personality.js`; it is not a server-side system prompt. The backend system prompt must be reviewed and updated separately during backend integration.


## Email-first sign-in (OTP + magic link)
- App launch is gated by Supabase Auth. Signed-out users see email entry first; successful verification opens Chat directly.
- Email OTP is verified with `verifyOtp({ email, token, type: "email" })`. Magic-link callbacks use the Supabase client's PKCE URL detection and restore the session before the chat renders.
- Set frontend `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, and optionally `VITE_AUTH_REDIRECT_URL` (defaults to the current origin). Add the redirect URL to the Supabase Auth URL allow-list and configure the email template to include the six-digit `{{ .Token }}` code as well as its confirmation link.
- For a native Android WebView wrapper, register the chosen callback scheme/host in the Android intent filter and forward the full callback URL to the WebView. This repository currently contains no Android manifest or native wrapper, so native APK intent-filter wiring must be completed in that wrapper; browser/WebView PKCE callback handling is implemented here.
- Chat remains ephemeral: messages live in React memory only. The chat API continues to require a verified Supabase bearer token.

## Optional BYOK (bring your own API key)
- The chat header key button accepts an optional provider API key. If no key is supplied, the backend uses its configured server-side `LLM_API_KEY`.
- The key is saved in this browser profile's localStorage so it survives reloads/reopens; Settings and the chat-header key control can replace or clear it. It is never written to the application database, chat JSON, URL, or frontend build bundle.
- localStorage is device/browser storage, not a secure secret vault: anyone with access to the unlocked browser profile, and successful same-origin XSS, may be able to read it. Use a trusted HTTPS origin, protect the device, and clear the key on shared devices.
- For each chat request, the browser sends the key over HTTPS in the `X-Satyam-Provider-Key` request header, never in the JSON body or URL. The backend uses it only for that provider call and does not persist or application-log it. The key is not returned in SSE responses or error messages.
- The optional BYOK header does not replace or weaken the required Supabase `Authorization: Bearer` header. Chat content remains ephemeral and is not written to chat tables.
- BYOK uses the backend's configured OpenAI-compatible `LLM_BASE_URL` and `LLM_MODEL`; it changes the credential, not the provider endpoint/model. Use only a trusted HTTPS deployment. Infrastructure/proxy access logs should be configured not to record the custom key header.
