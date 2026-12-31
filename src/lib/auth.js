const API_BASE = (import.meta.env.VITE_API_BASE_URL || "").replace(/\\/$/, "");
const listeners = new Set();
let currentSession = null;

function apiUrl(path) {
  if (!API_BASE) throw new Error("SATYAM AI backend URL is not configured.");
  return API_BASE + path;
}
async function request(path, options = {}) {
  let response;
  try {
    response = await fetch(apiUrl(path), {
      ...options,
      credentials: "include",
      headers: { "Content-Type": "application/json", ...(options.headers || {}) }
    });
  } catch {
    throw new Error("Could not reach SATYAM AI. Check your connection and try again.");
  }
  let body = {};
  try { body = await response.json(); } catch { /* non-JSON response */ }
  if (!response.ok) throw new Error(body.detail || body.message || "Request failed. Please try again.");
  return body;
}
function emit(event, session = currentSession) {
  for (const callback of listeners) callback({ event, session, user: session?.user ?? null });
}
function normalizeEmail(email) {
  const value = String(email || "").trim().toLowerCase();
  if (!value || !/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(value)) {
    throw new Error("Enter a valid email address.");
  }
  return value;
}
async function sendEmailOtp(email) {
  return request("/api/auth/send-otp", { method: "POST", body: JSON.stringify({ email: normalizeEmail(email) }) });
}
async function verifyEmailOtp(email, code) {
  const value = normalizeEmail(email);
  const token = String(code || "").trim();
  if (!/^[0-9]{6}$/.test(token)) throw new Error("Enter the 6-digit code from your email.");
  const data = await request("/api/auth/verify-otp", {
    method: "POST", body: JSON.stringify({ email: value, code: token })
  });
  currentSession = { user: data.user, expires_at: data.expires_at };
  emit("SIGNED_IN", currentSession);
  return data;
}
async function resendEmailOtp(email) {
  return sendEmailOtp(email);
}
async function loadAccountData() {
  const data = await request("/api/auth/me", { method: "GET" });
  currentSession = { user: data.user };
  return data;
}
async function logout() {
  await request("/api/auth/logout", { method: "POST", body: "{}" });
  currentSession = null;
  emit("SIGNED_OUT", null);
}
async function getAccessToken() {
  // Session credential is HttpOnly; browser JavaScript intentionally cannot read it.
  return null;
}
function onAuthStateChange(callback) {
  if (typeof callback !== "function") throw new TypeError("Auth listener must be a function.");
  listeners.add(callback);
  let active = true;
  Promise.resolve().then(async () => {
    try {
      const data = await loadAccountData();
      if (active) emit("INITIAL_SESSION", { user: data.user });
    } catch {
      currentSession = null;
      if (active) emit("INITIAL_SESSION", null);
    }
  });
  return () => { active = false; listeners.delete(callback); };
}

export const satyamAuth = Object.freeze({
  isConfigured: Boolean(API_BASE),
  sendEmailOtp,
  verifyEmailOtp,
  resendEmailOtp,
  loadAccountData,
  logout,
  getAccessToken,
  onAuthStateChange
});
if (typeof globalThis !== "undefined") globalThis.__SATYAM_AUTH__ = satyamAuth;
