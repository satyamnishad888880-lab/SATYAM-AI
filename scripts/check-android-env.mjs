const required = ["VITE_SUPABASE_URL", "VITE_SUPABASE_PUBLISHABLE_KEY", "VITE_API_BASE_URL"];
const missing = required.filter((name) => !process.env[name]?.trim());
if (missing.length) {
  console.error("Android build blocked. Configure these GitHub Actions secrets/variables: " + missing.join(", "));
  process.exit(1);
}
for (const name of ["VITE_SUPABASE_URL", "VITE_API_BASE_URL"]) {
  try {
    const url = new URL(process.env[name]);
    if (url.protocol !== "https:") throw new Error(name + " must use HTTPS.");
  } catch (error) {
    console.error("Invalid Android environment configuration: " + error.message);
    process.exit(1);
  }
}
if (!/^sb_publishable_[A-Za-z0-9_-]+$/.test(process.env.VITE_SUPABASE_PUBLISHABLE_KEY) && !/^[A-Za-z0-9_-]+$/.test(process.env.VITE_SUPABASE_PUBLISHABLE_KEY)) {
  console.error("VITE_SUPABASE_PUBLISHABLE_KEY does not look like a publishable/anon key.");
  process.exit(1);
}
console.log("Supabase password-auth Android environment configuration validated.");
