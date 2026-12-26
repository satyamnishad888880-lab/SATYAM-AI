const MAX_ENTRIES = 40;
const entries = [];
let installed = false;

const SAFE_EVENT_TYPES = new Set([
  "startup", "environment", "dom.content.loaded", "window.error",
  "unhandledrejection", "react.error.boundary", "react.entry.loaded",
  "react.root.rendered", "startup.root.missing", "startup.failure",
  "http.failure"
]);
const SAFE_DETAIL_KEYS = new Set([
  "name", "component", "componentTrail", "source", "line", "column",
  "platform", "native", "viewport", "rootFound", "supabaseConfigured",
  "apiConfigured", "reasonCode", "check", "failingCheck", "statusCode",
  "httpStatus"
]);
const SAFE_REASON_CODES = new Set([
  "syntax_error", "type_error", "reference_error", "module_load_error",
  "network_error", "config_missing", "http_error", "runtime_error",
  "unclassified_error"
]);
const SAFE_CHECKS = new Set([
  "app.render", "startup.window", "startup.promise", "supabase.config",
  "api.config", "chat.api", "root.element", "react.render"
]);

function safeIdentifier(value, fallback = "unknown") {
  const normalized = String(value || "").trim();
  return /^[A-Za-z][A-Za-z0-9_$.-]{0,79}$/.test(normalized) ? normalized : fallback;
}
function safeSource(value) {
  const filename = String(value || "").split(/[\\/]/).pop() || "";
  return /^[A-Za-z0-9_.-]{1,100}$/.test(filename) ? filename : "unknown";
}
function safeComponentTrail(value) {
  const names = String(value || "").split("\n").map((line) => {
    const trimmed = line.trim();
    const candidate = trimmed.startsWith("at ") ? trimmed.slice(3).split(/[ (]/)[0]
      : trimmed.startsWith("in ") ? trimmed.slice(3).split(/[ (]/)[0] : "";
    return /^[A-Za-z][A-Za-z0-9_$.-]{0,79}$/.test(candidate) ? candidate : "";
  }).filter(Boolean).slice(0, 5);
  return names.length ? names.join(" > ") : "unknown";
}
function safeReasonCode(error) {
  const name = String(error?.name || "");
  if (name === "ConfigError") return "config_missing";
  const message = String(error?.message || "").toLowerCase();
  if (name === "SyntaxError") return "syntax_error";
  if (name === "ReferenceError") return "reference_error";
  if (name === "TypeError") return "type_error";
  if (/failed to fetch|networkerror|network request failed|load failed/.test(message)) return "network_error";
  if (/dynamically imported module|importing a module script failed|chunkloaderror|module script/.test(message)) return "module_load_error";
  return "unclassified_error";
}
function safeStatus(value) {
  const status = Number(value);
  return Number.isInteger(status) && status >= 100 && status <= 599 ? status : null;
}
function safeDetail(key, value) {
  if (!SAFE_DETAIL_KEYS.has(key)) return undefined;
  if (key === "name" || key === "component") return safeIdentifier(value, key === "component" ? "unknown" : "Error");
  if (key === "componentTrail") return safeComponentTrail(value);
  if (key === "source") return safeSource(value);
  if (key === "line" || key === "column") return Number.isFinite(Number(value)) && Number(value) > 0 ? Number(value) : null;
  if (key === "statusCode" || key === "httpStatus") return value == null ? null : safeStatus(value);
  if (key === "reasonCode") return SAFE_REASON_CODES.has(value) ? value : "unclassified_error";
  if (key === "check" || key === "failingCheck") return SAFE_CHECKS.has(value) ? value : "startup.window";
  if (["native", "rootFound", "supabaseConfigured", "apiConfigured"].includes(key)) return Boolean(value);
  if (key === "platform") return ["web", "android", "ios"].includes(String(value).toLowerCase()) ? String(value).toLowerCase() : "unknown";
  if (key === "viewport") return /^\d{1,5}x\d{1,5}$/.test(String(value)) ? String(value) : "unknown";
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
export function recordSafeFailure({ type = "startup.failure", check, error, component, componentStack, statusCode } = {}) {
  const httpStatus = safeStatus(statusCode);
  const failingCheck = SAFE_CHECKS.has(check) ? check : "startup.window";
  const reasonCode = httpStatus !== null ? "http_error" : safeReasonCode(error);
  return recordStartupEvent(type, {
    check: failingCheck, failingCheck, name: error?.name || "Error", reasonCode,
    component: component || "unknown", componentTrail: componentStack || "",
    statusCode: httpStatus, httpStatus
  });
}
export function getStartupDiagnostics() {
  return {
    app: "SATYAM AI",
    capturedAt: new Date().toISOString(),
    platform: typeof window !== "undefined" && window.Capacitor?.getPlatform
      ? safeDetail("platform", window.Capacitor.getPlatform()) : "web",
    online: typeof navigator !== "undefined" ? Boolean(navigator.onLine) : null,
    supabaseConfigured: Boolean(import.meta.env.VITE_SUPABASE_URL && import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY),
    apiConfigured: Boolean(import.meta.env.VITE_API_BASE_URL),
    events: entries.slice(-MAX_ENTRIES).map((entry) => ({
      at: entry.at, type: entry.type, detail: { ...entry.detail }
    }))
  };
}
export function installStartupDiagnostics() {
  if (installed || typeof window === "undefined") return;
  installed = true;
  const platform = window.Capacitor?.getPlatform?.() || "web";
  recordStartupEvent("startup", {
    platform, native: Boolean(window.Capacitor?.isNativePlatform?.()),
    viewport: window.innerWidth + "x" + window.innerHeight
  });
  window.addEventListener("error", (event) => {
    recordSafeFailure({
      type: "startup.failure", check: "startup.window",
      error: event.error || { name: "WindowError", message: event.message },
      statusCode: event.error?.status || event.error?.response?.status
    });
    recordStartupEvent("window.error", {
      name: event.error?.name || "Error", source: event.filename,
      line: event.lineno, column: event.colno
    });
  });
  window.addEventListener("unhandledrejection", (event) => {
    recordSafeFailure({ type: "startup.failure", check: "startup.promise", error: event.reason });
  });
  window.addEventListener("DOMContentLoaded", () => {
    recordStartupEvent("dom.content.loaded", { rootFound: Boolean(document.getElementById("root")) });
  }, { once: true });
  const supabaseConfigured = Boolean(import.meta.env.VITE_SUPABASE_URL && import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY);
  const apiConfigured = Boolean(import.meta.env.VITE_API_BASE_URL);
  recordStartupEvent("environment", { supabaseConfigured, apiConfigured });
  if (!supabaseConfigured) recordSafeFailure({ type: "startup.failure", check: "supabase.config", error: Object.assign(new Error("Missing configuration"), { name: "ConfigError" }) });
  if (!apiConfigured) recordSafeFailure({ type: "startup.failure", check: "api.config", error: Object.assign(new Error("Missing configuration"), { name: "ConfigError" }) });
}
