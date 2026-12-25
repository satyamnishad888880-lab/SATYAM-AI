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
- User-facing personality guidance avoids the unwanted “madam” address and keeps SATYAM clearly identified as an AI.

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
