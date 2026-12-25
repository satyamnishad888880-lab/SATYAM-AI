import { isSupabaseConfigured, supabase } from "./supabase.js";

let subscription = null;
const listeners = new Set();

function emitAuthState(event, session) {
  const state = { event, session, user: session?.user ?? null };
  for (const listener of listeners) listener(state);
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
      // Keep this callback synchronous; consumers should schedule their own async work.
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
