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
  if (!supabase) {
    throw new Error("Supabase Auth is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY.");
  }
  return supabase;
}

function redirectUrl() {
  if (AUTH_REDIRECT_URL) return AUTH_REDIRECT_URL;
  return typeof window !== "undefined" ? window.location.origin : undefined;
}

function throwAuthError(error) {
  if (error) throw new Error(error.message || "Authentication request failed. Please try again.");
}

async function signInWithPassword(email, password) {
  const client = requireClient();
  const { data, error } = await client.auth.signInWithPassword({
    email: email.trim().toLowerCase(),
    password
  });
  throwAuthError(error);
  return data;
}

async function signUp(email, password) {
  const client = requireClient();
  const { data, error } = await client.auth.signUp({
    email: email.trim().toLowerCase(),
    password,
    options: { emailRedirectTo: redirectUrl() }
  });
  throwAuthError(error);
  return data;
}

async function verifySignupOtp(email, token) {
  const client = requireClient();
  const { data, error } = await client.auth.verifyOtp({
    email: email.trim().toLowerCase(),
    token: String(token).trim(),
    type: "signup"
  });
  throwAuthError(error);
  return data;
}

// Safe to retry after OTP verification: every write is an idempotent upsert
// for the authenticated user, and this function never consumes another OTP.
async function saveOnboardingProfile(displayName, age) {
  const client = requireClient();
  const normalizedName = String(displayName || "").trim();
  const numericAge = Number(age);
  if (normalizedName.length < 2 || normalizedName.length > 60) {
    throw new Error("Your profile name is invalid. Please check it and retry.");
  }
  if (!Number.isInteger(numericAge) || numericAge < 13 || numericAge > 120) {
    throw new Error("Your age is invalid. Please check it and retry.");
  }

  const { data: { user }, error: userError } = await client.auth.getUser();
  throwAuthError(userError);
  if (!user) throw new Error("Your verified session is unavailable. Sign in with your email and password, then finish profile setup.");

  const { error: profileError } = await client
    .from("player_profiles")
    .upsert({ user_id: user.id, display_name: normalizedName }, { onConflict: "user_id" });
  throwAuthError(profileError);

  const { data: preferences, error: preferencesError } = await client
    .from("player_preferences")
    .select("settings")
    .eq("user_id", user.id)
    .maybeSingle();
  throwAuthError(preferencesError);
  const currentSettings = preferences?.settings && typeof preferences.settings === "object" ? preferences.settings : {};
  const nextSettings = { ...currentSettings, onboarding: { ...(currentSettings.onboarding || {}), age: numericAge } };
  const { error: savePreferencesError } = await client
    .from("player_preferences")
    .upsert({ user_id: user.id, settings: nextSettings }, { onConflict: "user_id" });
  throwAuthError(savePreferencesError);
  return { user, completed: true };
}

async function resendSignupOtp(email) {
  const client = requireClient();
  const { data, error } = await client.auth.resend({
    type: "signup",
    email: email.trim().toLowerCase()
  });
  throwAuthError(error);
  return data;
}

async function resetPasswordForEmail(email) {
  const client = requireClient();
  const { data, error } = await client.auth.resetPasswordForEmail(
    email.trim().toLowerCase(),
    { redirectTo: redirectUrl() }
  );
  throwAuthError(error);
  return data;
}

async function updatePassword(password) {
  const client = requireClient();
  const { data, error } = await client.auth.updateUser({ password });
  throwAuthError(error);
  const { error: signOutError } = await client.auth.signOut();
  if (signOutError) {
    const { error: localSignOutError } = await client.auth.signOut({ scope: "local" });
    throwAuthError(localSignOutError);
  }
  return data;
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
  signInWithPassword,
  signUp,
  verifySignupOtp,
  saveOnboardingProfile,
  resendSignupOtp,
  resetPasswordForEmail,
  updatePassword,
  logout,
  getAccessToken,
  onAuthStateChange
});

if (typeof globalThis !== "undefined") globalThis.__SATYAM_AUTH__ = satyamAuth;