import { isSupabaseConfigured, supabase } from "./supabase.js";
import { App } from "@capacitor/app";
import { Capacitor } from "@capacitor/core";

let subscription = null;
const listeners = new Set();
let nativeDeepLinkListener = null;
let initialUrlHandled = false;

function emitAuthState(event, session) {
  const state = { event, session, user: session?.user ?? null };
  for (const listener of listeners) listener(state);
}

async function handleNativeAuthUrl(rawUrl) {
  if (!supabase || typeof rawUrl !== "string") return false;
  let url;
  try { url = new URL(rawUrl); } catch { return false; }
  if (url.protocol !== "satyamai:" || url.hostname !== "login-callback") return false;
  // Supabase PKCE magic links return a one-time ?code=...; exchange it for the
  // same persisted session used by the browser flow. Never log the callback URL.
  const { error } = await supabase.auth.exchangeCodeForSession(rawUrl);
  if (error) throw error;
  return true;
}

if (Capacitor.isNativePlatform() && supabase) {
  nativeDeepLinkListener = App.addListener("appUrlOpen", ({ url }) => {
    void handleNativeAuthUrl(url).catch(() => {
      // Do not expose authorization codes or callback URLs in logs/UI.
    });
  });
  void App.getLaunchUrl().then(({ url } = {}) => {
    if (url && !initialUrlHandled) {
      initialUrlHandled = true;
      return handleNativeAuthUrl(url);
    }
  }).catch(() => {});
}

async function getAccessToken() {
  if (!supabase) return null;
  const { data, error } = await supabase.auth.getSession();
  if (error) throw error;
  return data.session?.access_token ?? null;
}

async function refreshAccessToken() {
  if (!supabase) return null;
  const { data, error } = await supabase.auth.refreshSession();
  if (error) throw error;
  return data.session?.access_token ?? null;
}

function onAuthStateChange(callback) {
  if (typeof callback !== "function") throw new TypeError("Auth listener must be a function.");
  listeners.add(callback);
  if (!supabase) {
    callback({ event: "INITIAL_SESSION", session: null, user: null });
    return () => listeners.delete(callback);
  }

  if (!subscription) {
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      emitAuthState(event, session);
    });
    subscription = data.subscription;
  }

  void supabase.auth.getSession().then(({ data, error }) => {
    if (!error && listeners.has(callback)) {
      callback({ event: "INITIAL_SESSION", session: data.session, user: data.session?.user ?? null });
    }
  }).catch(() => {});

  return () => {
    listeners.delete(callback);
    if (listeners.size === 0 && subscription) {
      subscription.unsubscribe();
      subscription = null;
    }
  };
}

export const satyamAuth = Object.freeze({
  isConfigured: isSupabaseConfigured,
  getAccessToken,
  refreshAccessToken,
  onAuthStateChange
});

if (typeof globalThis !== "undefined") {
  globalThis.__SATYAM_AUTH__ = satyamAuth;
}
