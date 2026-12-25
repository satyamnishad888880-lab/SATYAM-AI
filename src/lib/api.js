import { errorFromResponse, toApiError } from "./errors.js";

const API_BASE = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/$/, "");

export async function getAccessToken() {
  const adapter = globalThis.__SATYAM_AUTH__;
  if (!adapter || typeof adapter.getAccessToken !== "function") return null;
  return adapter.getAccessToken();
}

export function createIdempotencyKey() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  return `sat-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

async function authorizedStreamRequest({ url, body, idempotencyKey, signal }) {
  const adapter = globalThis.__SATYAM_AUTH__;
  if (!adapter || typeof adapter.getAccessToken !== "function") {
    throw Object.assign(new Error("Supabase sign-in is not configured."), { code: "AUTH_REQUIRED" });
  }

  let token = await adapter.getAccessToken();
  if (!token) throw Object.assign(new Error("Sign in before sending a message."), { code: "AUTH_REQUIRED" });

  const send = (accessToken) => fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Accept": "text/event-stream",
      "Authorization": `Bearer ${accessToken}`,
      "Idempotency-Key": idempotencyKey
    },
    body: JSON.stringify(body),
    signal
  });

  let response;
  try {
    response = await send(token);
    if (response.status === 401 && !signal?.aborted && typeof adapter.refreshAccessToken === "function") {
      const refreshedToken = await adapter.refreshAccessToken();
      if (refreshedToken) {
        token = refreshedToken;
        response = await send(token); // exactly one retry; same idempotency key
      }
    }
  } catch (error) {
    if (signal?.aborted) throw error;
    throw toApiError(error);
  }

  if (response.status === 401) {
    throw errorFromResponse(401, { code: "UNAUTHORIZED", message: "Your session expired. Please sign in again." });
  }
  if (!response.ok) {
    let errorBody = {};
    try { errorBody = await response.json(); } catch { /* response may not be JSON */ }
    throw errorFromResponse(response.status, errorBody);
  }
  return response;
}

export async function* streamChat({
  conversationId, message, attachments = [], idempotencyKey, signal
}) {
  if (!API_BASE) throw new Error("Backend URL is not configured. Set VITE_API_BASE_URL.");
  if (!idempotencyKey) throw new Error("Missing idempotency key.");

  let response;
  try {
    response = await authorizedStreamRequest({
      url: `${API_BASE}/api/v1/chat/stream`,
      body: { conversation_id: conversationId, message, attachments },
      idempotencyKey,
      signal
    });
  } catch (error) {
    throw toApiError(error);
  }
  if (!response.body) throw new Error("This browser does not support streaming responses.");

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  const parseBlock = (block) => {
    let eventName = "message";
    const data = [];
    for (const line of block.split(/\r?\n/)) {
      if (line.startsWith("event:")) eventName = line.slice(6).trim();
      else if (line.startsWith("data:")) data.push(line.slice(5).trimStart());
    }
    if (!data.length) return null;
    const raw = data.join("\n");
    if (raw === "[DONE]") return { type: "message_complete" };
    try {
      const parsed = JSON.parse(raw);
      return { ...parsed, type: parsed.type || eventName };
    } catch {
      return { type: eventName, delta: raw };
    }
  };

  try {
    while (true) {
      const { value, done } = await reader.read();
      buffer += decoder.decode(value || new Uint8Array(), { stream: !done });
      let boundary;
      while ((boundary = buffer.search(/\r?\n\r?\n/)) !== -1) {
        const block = buffer.slice(0, boundary);
        const separator = buffer.slice(boundary).match(/^\r?\n\r?\n/)[0];
        buffer = buffer.slice(boundary + separator.length);
        const event = parseBlock(block);
        if (event) {
          if (event.type === "error") throw new Error(event.message || "The assistant stream returned an error.");
          yield event;
        }
      }
      if (done) break;
    }
    if (buffer.trim()) {
      const event = parseBlock(buffer);
      if (event) yield event;
    }
  } catch (error) {
    if (signal?.aborted) throw error;
    throw toApiError(error);
  } finally {
    reader.releaseLock();
  }
}
