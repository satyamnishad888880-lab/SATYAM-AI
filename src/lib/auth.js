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

async function authRequest(path, body, token) {
  if (!API_BASE) throw new Error("Backend URL is not configured. Set VITE_API_BASE_URL.");
  let response;
  try {
    response = await fetch(API_BASE + path, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(token ? { Authorization: "Bearer " + token } : {}) },
      body: JSON.stringify(body)
    });
  } catch {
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
  if (!result.challenge_id || result.status !== "otp_sent") {
    throw new Error("The sign-in service did not return a valid challenge. Please try again.");
  }
  return result;
}

async function verifyOtp(challengeId, code) {
  const result = await authRequest("/api/v1/auth/verify-otp", { challenge_id: challengeId, code });
  if (result.status !== "authenticated" || result.token_type !== "bearer" ||
      !result.access_token || !result.user?.id || !result.user?.email || !result.expires_at ||
      Date.parse(result.expires_at) <= Date.now()) {
    throw new Error("The sign-in service returned an incomplete session.");
  }
  session = result;
  try { window.localStorage.setItem(STORAGE_KEY, JSON.stringify(session)); }
  catch {
    session = null;
    throw new Error("Secure session storage is unavailable on this device.");
  }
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
