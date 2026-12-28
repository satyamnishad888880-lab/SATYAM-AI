import { errorFromResponse, isProviderKeyAuthError, normalizeErrorResponseBody, toApiError } from "./errors.js";
import { recordSafeFailure } from "./startupDiagnostics.js";

const API_BASE = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/$/, "");

export async function getAccessToken() {
  const adapter = globalThis.__SATYAM_AUTH__;
  if (!adapter || typeof adapter.getAccessToken !== "function") return null;
  return adapter.getAccessToken();
}

async function authorizedStreamRequest({ url, body, signal, apiKey }) {
  const adapter = globalThis.__SATYAM_AUTH__;
  if (!adapter || typeof adapter.getAccessToken !== "function") {
    throw Object.assign(new Error("Custom OTP sign-in is not configured."), { code: "AUTH_REQUIRED" });
  }

  let token = await adapter.getAccessToken();
  if (!token) throw Object.assign(new Error("Sign in before sending a message."), { code: "AUTH_REQUIRED" });

  const send = (accessToken) => fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Accept": "text/event-stream",
      "Authorization": "Bearer " + accessToken,
      ...(apiKey ? { "X-Satyam-Provider-Key": apiKey } : {})
    },
    body: JSON.stringify(body),
    signal
  });

  let response;
  try {
    response = await send(token);
    let errorBody = {};
    if (!response.ok) {
      try { errorBody = normalizeErrorResponseBody(await response.json()); } catch { /* response may not be JSON */ }
    }

    // Only an OTP/session 401 should trigger token refresh. A provider-key
    // 401 is explicitly tagged by the backend and must remain a BYOK error.
    if (
      response.status === 401 &&
      !isProviderKeyAuthError(response.status, errorBody) &&
      !signal?.aborted &&
      typeof adapter.refreshAccessToken === "function"
    ) {
      const refreshedToken = await adapter.refreshAccessToken();
      if (refreshedToken) {
        token = refreshedToken;
        response = await send(token);
        errorBody = {};
        if (!response.ok) {
          try { errorBody = normalizeErrorResponseBody(await response.json()); } catch { /* response may not be JSON */ }
        }
      }
    }

    if (!response.ok) recordSafeFailure({ type: "http.failure", check: "chat.api", statusCode: response.status });
    if (response.status === 401 && !isProviderKeyAuthError(response.status, errorBody)) {
      throw errorFromResponse(401, {
        code: "UNAUTHORIZED",
        message: "Your session expired. Please sign in again."
      });
    }
    if (!response.ok) throw errorFromResponse(response.status, errorBody);
    return response;
  } catch (error) {
    if (signal?.aborted) throw error;
    throw toApiError(error);
  }
}

export async function* streamChat({
  conversationId, message, attachments = [], responseStyle = "adaptive", apiKey, signal
}) {
  if (!API_BASE) {
    recordSafeFailure({ type: "startup.failure", check: "api.config", error: Object.assign(new Error("Missing configuration"), { name: "ConfigError" }) });
    throw new Error("Backend URL is not configured. Set VITE_API_BASE_URL.");
  }

  let response;
  try {
    response = await authorizedStreamRequest({
      url: API_BASE + "/api/v1/chat/stream",
      body: { conversation_id: conversationId, message, attachments, response_style: responseStyle },
      apiKey,
      signal
    });
  } catch (error) {
    recordSafeFailure({ type: "http.failure", check: "chat.api", error });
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
