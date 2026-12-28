const API_BASE = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/$/, "");
const STORAGE_KEY = "satyam-ai-custom-session";
const listeners = new Set();
let session = loadSession();

function loadSession() {
  try {
    const saved = JSON.parse(window.localStorage.getItem(STORAGE_KEY) || "null");
    if (!saved?.access_token || !saved?.user?.id || !saved?.expires_at) return null;
    if (Date.parse(saved.expires_at) <= Date.now()) {
      window.localStorage.removeItem(STORAGE_KEY);
      return null;
    }
    return saved;
  } catch { return null; }
}

function emitAuthState(event) {
  const current = session;
  const state = { event, session: current, user: current?.user ?? null };
  for (const listener of listeners) listener(state);
}

function getSafeApiHost() {
  try { return new URL(API_BASE).host || "unavailable"; }
  catch { return "unavailable"; }
}

function logFetchDiagnostic(error, startedAt) {
  const endedAt = globalThis.performance?.now?.() ?? Date.now();
  const rawName = typeof error?.name === "string" ? error.name : "Error";
  const errorName = /^[A-Za-z][A-Za-z0-9]{0,39}$/.test(rawName) ? rawName : "Error";
  const rawMessage = typeof error?.message === "string" ? error.message : "Request failed";
  const errorMessage = rawMessage
    .replace(/https?:\/\/[^\s"'\x60]+/gi, "[url]")
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[email]")
    .replace(/\bBearer\s+[^\s,;]+/gi, "Bearer [redacted]")
    .replace(/\b(?:password|token|otp|code|challenge_id|access_token|refresh_token)\b\s*[:=]\s*[^\s,;]+/gi, "[redacted]")
    .replace(/[?&][^\s]+/g, "?[redacted]")
    .replace(/[\r\n\t]/g, " ")
    .slice(0, 160);
  let origin = "unavailable";
  try { origin = window.location.origin || "unavailable"; } catch { /* location may be unavailable */ }

  console.warn("[SATYAM_AUTH_FETCH_DIAGNOSTIC]", {
    errorName,
    errorMessage,
    durationMs: Math.max(0, Math.round(endedAt - startedAt)),
    origin,
    apiHost: getSafeApiHost()
  });
}

async function authRequest(path, body, token) {
  if (!API_BASE) throw new Error("Backend URL is not configured. Set VITE_API_BASE_URL.");
  let response;
  const startedAt = globalThis.performance?.now?.() ?? Date.now();
  try {
    response = await fetch(API_BASE + path, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(token ? { Authorization: "Bearer " + token } : {}) },
      body: JSON.stringify(body)
    });
  } catch (error) {
    logFetchDiagnostic(error, startedAt);
    throw new Error("Could not reach the sign-in service. Check your connection and try again.");
  }
  let payload = {};
  try { payload = await response.json(); } catch { /* non-JSON error response */ }
  if (!response.ok) {
    const detail = typeof payload.detail === "string" ? payload.detail : "";
    throw new Error(detail || (response.status === 401 ? "Invalid or expired sign-in code." : "Email sign-in is temporarily unavailable."));
  }
  return payload;
}

async function sendOtp(email) {
  const result = await authRequest("/api/v1/auth/send-otp", { email });
  if (!result.challenge_id) throw new Error("The sign-in service did not return a challenge. Please try again.");
  return result;
}

async function verifyOtp(challengeId, code) {
  const result = await authRequest("/api/v1/auth/verify-otp", { challenge_id: challengeId, code });
  if (!result.access_token || !result.user?.id || !result.expires_at) {
    throw new Error("The sign-in service returned an incomplete session.");
  }
  session = result;
  try { window.localStorage.setItem(STORAGE_KEY, JSON.stringify(session)); }
  catch { session = null; throw new Error("Secure session storage is unavailable on this device."); }
  emitAuthState("SIGNED_IN");
  return session;
}

async function logout() {
  const token = session?.access_token;
  if (token) {
    try { await authRequest("/api/v1/auth/logout", {}, token); }
    finally {
      session = null;
      try { window.localStorage.removeItem(STORAGE_KEY); } catch { /* storage may be unavailable */ }
      emitAuthState("SIGNED_OUT");
    }
  } else {
    session = null;
    emitAuthState("SIGNED_OUT");
  }
}

function getAccessToken() { return Promise.resolve(session?.access_token ?? null); }
function refreshAccessToken() { return Promise.resolve(null); }

function onAuthStateChange(callback) {
  if (typeof callback !== "function") throw new TypeError("Auth listener must be a function.");
  listeners.add(callback);
  callback({ event: "INITIAL_SESSION", session, user: session?.user ?? null });
  return () => listeners.delete(callback);
}

export const satyamAuth = Object.freeze({
  isConfigured: Boolean(API_BASE),
  sendOtp,
  verifyOtp,
  logout,
  getAccessToken,
  refreshAccessToken,
  onAuthStateChange
});

if (typeof globalThis !== "undefined") globalThis.__SATYAM_AUTH__ = satyamAuth;
