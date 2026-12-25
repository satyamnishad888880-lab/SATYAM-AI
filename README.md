# SATYAM AI — JARVIS Dashboard starter

A React + Vite frontend concept for SATYAM AI, created by Satyam Nishad.

## Included
- Futuristic dark dashboard with blue holographic visual language
- Overview, Chat, Agents and Memory screens
- Browser speech input (where Web Speech API is supported)
- Browser speech output for the latest assistant message
- Responsive layout for Android/mobile and desktop
- Explicit preview labels: the AI backend is not connected yet

## Run locally
Install Node.js, then:

```bash
npm install
npm run dev -- --host 0.0.0.0
```

Open the local URL printed by Vite in the phone browser.

For a production build:

```bash
npm run build
```

## Important integration status
This is a frontend starter, not a working autonomous agent. Chat replies are local preview text. It does not call Groq/OpenRouter/Together, Supabase, or Android system APIs yet. Do not place provider secrets in browser JavaScript. The next integration step is to expose a protected Python API endpoint and call it from this frontend. Supabase row-level security and per-user ownership must be checked before enabling chat history.

## Existing project
Keep the existing Streamlit/Python app intact. Integrate this frontend on a separate branch and preserve the existing app until the new interface is tested.
