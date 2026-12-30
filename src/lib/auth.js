import { createClient } from "@supabase/supabase-js";

const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL || "").trim();
const SUPABASE_PUBLISHABLE_KEY = (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || "").trim();
const AUTH_REDIRECT_URL = (import.meta.env.VITE_AUTH_REDIRECT_URL || "").trim();

export const supabase = SUPABASE_URL && SUPABASE_PUBLISHABLE_KEY
  ? createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
      auth: {
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: true,
        flowType: "pkce"
      }
    })
  : null;

function requireClient() {
  if (!supabase) throw new Error("Supabase Auth is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY.");
  return supabase;
}

function throwAuthError(error) {
  if (error) throw new Error(error.message || "Authentication request failed. Please try again.");
}

function normalizeEmail(email) {
  const value = String(email || "").trim().toLowerCase();
  if (!value || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
    throw new Error("Enter a valid email address.");
  }
  return value;
}

async function sendEmailOtp(email) {
  const client = requireClient();
  const { data, error } = await client.auth.signInWithOtp({
    email: normalizeEmail(email),
    options: { shouldCreateUser: true }
  });
  throwAuthError(error);
  return data;
}

async function verifyEmailOtp(email, token) {
  const client = requireClient();
  const code = String(token || "").trim();
  if (!/^[0-9]{6}$/.test(code)) throw new Error("Enter the 6-digit code from your email.");
  const { data, error } = await client.auth.verifyOtp({
    email: normalizeEmail(email),
    token: code,
    type: "email"
  });
  throwAuthError(error);
  return data;
}

async function resendEmailOtp(email) {
  return sendEmailOtp(email);
}

async function loadAccountData() {
  const client = requireClient();
  const { data: { user }, error: userError } = await client.auth.getUser();
  throwAuthError(userError);
  if (!user) throw new Error("Your verified session is unavailable. Please request a fresh email code.");
  const [profileResult, preferencesResult] = await Promise.all([
    client.from("player_profiles").select("*").eq("user_id", user.id).maybeSingle(),
    client.from("player_preferences").select("*").eq("user_id", user.id).maybeSingle()
  ]);
  throwAuthError(profileResult.error);
  throwAuthError(preferencesResult.error);
  return { user, profile: profileResult.data, preferences: preferencesResult.data };
}

async function logout() {
  const client = requireClient();
  const { error } = await client.auth.signOut();
  throwAuthError(error);
}

async function getAccessToken() {
  if (!supabase) return null;
  const { data, error } = await supabase.auth.getSession();
  if (error) return null;
  return data.session?.access_token ?? null;
}

function onAuthStateChange(callback) {
  if (typeof callback !== "function") throw new TypeError("Auth listener must be a function.");
  if (!supabase) {
    callback({ event: "INITIAL_SESSION", session: null, user: null });
    return () => {};
  }
  const { data } = supabase.auth.onAuthStateChange((event, session) => {
    callback({ event, session, user: session?.user ?? null });
  });
  return () => data.subscription.unsubscribe();
}

export const satyamAuth = Object.freeze({
  isConfigured: Boolean(supabase),
  sendEmailOtp,
  verifyEmailOtp,
  resendEmailOtp,
  loadAccountData,
  logout,
  getAccessToken,
  onAuthStateChange
});

if (typeof globalThis !== "undefined") globalThis.__SATYAM_AUTH__ = satyamAuth;
