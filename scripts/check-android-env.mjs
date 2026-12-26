const required = [
  "VITE_SUPABASE_URL",
  "VITE_SUPABASE_PUBLISHABLE_KEY",
  "VITE_API_BASE_URL"
];
const missing = required.filter((name) => !process.env[name]?.trim());
if (missing.length) {
  console.error("Android build blocked. Configure these GitHub Actions secrets/variables: " + missing.join(", "));
  process.exit(1);
}
try {
  const supabase = new URL(process.env.VITE_SUPABASE_URL);
  const api = new URL(process.env.VITE_API_BASE_URL);
  if (supabase.protocol !== "https:" || api.protocol !== "https:") {
    throw new Error("VITE_SUPABASE_URL and VITE_API_BASE_URL must use HTTPS.");
  }
} catch (error) {
  console.error("Invalid Android environment configuration: " + error.message);
  process.exit(1);
}
console.log("Android environment configuration validated.");
