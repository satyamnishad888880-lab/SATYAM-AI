import { errorFromResponse, toApiError } from "./errors.js";

const API_BASE = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/$/, "");

export async function getAccessToken() {
  // Supabase auth will provide this adapter during the separately reviewed integration.
  // Never read a service-role key or store a long-lived secret in frontend code.
  const adapter = globalThis.__SATYAM_AUTH__;
  if (!adapter || typeof adapter.getAccessToken !== "function") return null;
  return adapter.getAccessToken();
}

export function createIdempotencyKey() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  return `sat-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export async function* streamChat({
  conversationId, message, attachments = [], idempotencyKey, signal
}) {
  if (!API_BASE) throw new Error("Backend URL is not configured. Set VITE_API_BASE_URL.");
  const token = await getAccessToken();
  if (!token) {
    const error = new Error("Sign-in is required before sending messages. Auth integration is not connected yet.");
    error.code = "AUTH_REQUIRED";
    throw error;
  }
  if (!idempotencyKey) throw new Error("Missing idempotency key.");

  let response;
  try {
    response = await fetch(`${API_BASE}/api/v1/chat/stream`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Accept": "text/event-stream",
        "Authorization": `Bearer ${token}`,
        "Idempotency-Key": idempotencyKey
      },
      body: JSON.stringify({ conversation_id: conversationId, message, attachments }),
      signal
    });
  } catch (error) {
    throw toApiError(error);
  }

  if (!response.ok) {
    let body = {};
    try { body = await response.json(); } catch { /* non-JSON error body */ }
    throw errorFromResponse(response.status, body);
  }
  if (!response.body) throw new Error("This browser does not support streaming responses.");

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let eventName = "message";

  const parseBlock = (block) => {
    let data = [];
    eventName = "message";
    for (const line of block.split(/\r?\n/)) {
      if (line.startsWith("event:")) eventName = line.slice(6).trim();
      else if (line.startsWith("data:")) data.push(line.slice(5).trimStart());
    }
    if (!data.length) return null;
    const raw = data.join("\n");
    if (raw === "[DONE]") return { type: "message_complete" };
    try {
      const parsed = JSON.parse(raw);
      return { type: parsed.type || eventName, ...parsed };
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
