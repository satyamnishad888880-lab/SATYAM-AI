const MAX_ENTRIES = 40;
const entries = [];
let installed = false;

function safeMessage(value) {
  return String(value || "Unknown error")
    .replace(/https?:\/\/[^\s"'<>]+/gi, "[url]")
    .replace(/(?:Bearer\s+)[A-Za-z0-9._~+/-]+=*/gi, "Bearer [redacted]")
    .replace(/(token|key|secret|authorization|otp|code)(\s*[:=]\s*)[^\s,;]+/gi, "$1$2[redacted]")
    .slice(0, 240);
}

export function recordStartupEvent(type, detail = {}) {
  const entry = {
    at: new Date().toISOString(),
    type: safeMessage(type),
    detail: Object.fromEntries(
      Object.entries(detail).slice(0, 8).map(([key, value]) => [
        safeMessage(key),
        typeof value === "string" ? safeMessage(value) : value == null || typeof value === "number" || typeof value === "boolean" ? value : safeMessage(value?.name || typeof value)
      ])
    )
  };
  entries.push(entry);
  if (entries.length > MAX_ENTRIES) entries.shift();
  return entry;
}

export function getStartupDiagnostics() {
  return {
    app: "SATYAM AI",
    capturedAt: new Date().toISOString(),
    platform: typeof navigator !== "undefined" ? safeMessage(navigator.userAgent) : "unknown",
    online: typeof navigator !== "undefined" ? navigator.onLine : null,
    supabaseConfigured: Boolean(import.meta.env.VITE_SUPABASE_URL && import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY),
    apiConfigured: Boolean(import.meta.env.VITE_API_BASE_URL),
    events: entries.slice()
  };
}

export function installStartupDiagnostics() {
  if (installed || typeof window === "undefined") return;
  installed = true;
  recordStartupEvent("startup", {
    platform: window.Capacitor?.getPlatform?.() || "web",
    native: Boolean(window.Capacitor?.isNativePlatform?.()),
    viewport: window.innerWidth + "x" + window.innerHeight
  });
  window.addEventListener("error", (event) => {
    recordStartupEvent("window.error", {
      name: event.error?.name || "Error",
      message: safeMessage(event.message),
      source: event.filename ? event.filename.split("/").pop() : "unknown",
      line: Number(event.lineno) || null,
      column: Number(event.colno) || null
    });
  });
  window.addEventListener("unhandledrejection", (event) => {
    recordStartupEvent("unhandledrejection", {
      name: event.reason?.name || "UnhandledRejection",
      message: safeMessage(event.reason?.message || event.reason)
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
