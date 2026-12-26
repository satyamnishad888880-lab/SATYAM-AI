const MAX_ENTRIES = 40;
const entries = [];
let installed = false;

const SAFE_EVENT_TYPES = new Set([
  "startup",
  "environment",
  "dom.content.loaded",
  "window.error",
  "unhandledrejection",
  "react.error.boundary",
  "react.entry.loaded",
  "react.root.rendered",
  "startup.root.missing"
]);

const SAFE_DETAIL_KEYS = new Set([
  "name",
  "component",
  "source",
  "line",
  "column",
  "platform",
  "native",
  "viewport",
  "rootFound",
  "supabaseConfigured",
  "apiConfigured"
]);

function safeIdentifier(value, fallback = "Error") {
  const normalized = String(value || "").trim();
  return /^[A-Za-z][A-Za-z0-9_$.-]{0,79}$/.test(normalized) ? normalized : fallback;
}

function safeSource(value) {
  const filename = String(value || "").split(/[\\/]/).pop() || "";
  return /^[A-Za-z0-9_.-]{1,100}$/.test(filename) ? filename : "unknown";
}

function safeDetail(key, value) {
  if (!SAFE_DETAIL_KEYS.has(key)) return undefined;
  if (key === "name" || key === "component") return safeIdentifier(value, key === "component" ? "unknown" : "Error");
  if (key === "source") return safeSource(value);
  if (key === "line" || key === "column") return Number.isFinite(Number(value)) && Number(value) > 0 ? Number(value) : null;
  if (key === "native" || key === "rootFound" || key === "supabaseConfigured" || key === "apiConfigured") return Boolean(value);
  if (key === "platform") return ["web", "android", "ios"].includes(String(value).toLowerCase()) ? String(value).toLowerCase() : "unknown";
  if (key === "viewport") return /^\\d{1,5}x\\d{1,5}$/.test(String(value)) ? String(value) : "unknown";
  return undefined;
}

export function recordStartupEvent(type, detail = {}) {
  const safeType = SAFE_EVENT_TYPES.has(type) ? type : "startup";
  const safe = {};
  for (const [key, value] of Object.entries(detail)) {
    const clean = safeDetail(key, value);
    if (clean !== undefined) safe[key] = clean;
  }
  entries.push({ at: new Date().toISOString(), type: safeType, detail: safe });
  if (entries.length > MAX_ENTRIES) entries.shift();
  return entries[entries.length - 1];
}

export function getStartupDiagnostics() {
  return {
    app: "SATYAM AI",
    capturedAt: new Date().toISOString(),
    platform: typeof window !== "undefined" && window.Capacitor?.getPlatform
      ? safeDetail("platform", window.Capacitor.getPlatform())
      : "web",
    online: typeof navigator !== "undefined" ? Boolean(navigator.onLine) : null,
    supabaseConfigured: Boolean(import.meta.env.VITE_SUPABASE_URL && import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY),
    apiConfigured: Boolean(import.meta.env.VITE_API_BASE_URL),
    events: entries.slice(-MAX_ENTRIES).map((entry) => ({
      at: entry.at,
      type: entry.type,
      detail: { ...entry.detail }
    }))
  };
}

export function installStartupDiagnostics() {
  if (installed || typeof window === "undefined") return;
  installed = true;
  const platform = window.Capacitor?.getPlatform?.() || "web";
  recordStartupEvent("startup", {
    platform,
    native: Boolean(window.Capacitor?.isNativePlatform?.()),
    viewport: window.innerWidth + "x" + window.innerHeight
  });
  window.addEventListener("error", (event) => {
    recordStartupEvent("window.error", {
      name: event.error?.name || "Error",
      source: event.filename,
      line: event.lineno,
      column: event.colno
    });
  });
  window.addEventListener("unhandledrejection", (event) => {
    recordStartupEvent("unhandledrejection", {
      name: event.reason?.name || "UnhandledRejection"
    });
  });
  window.addEventListener("DOMContentLoaded", () => {
    recordStartupEvent("dom.content.loaded", { rootFound: Boolean(document.getElementById("root")) });
  }, { once: true });
  recordStartupEvent("environment", {
    supabaseConfigured: Boolean(import.meta.env.VITE_SUPABASE_URL && import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY),
    apiConfigured: Boolean(import.meta.env.VITE_API_BASE_URL)
  });
}
