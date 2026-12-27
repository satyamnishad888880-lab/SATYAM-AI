const required = ["VITE_API_BASE_URL"];
const missing = required.filter((name) => !process.env[name]?.trim());
if (missing.length) {
  console.error("Android build blocked. Configure this GitHub Actions secret/variable: " + missing.join(", "));
  process.exit(1);
}
try {
  const api = new URL(process.env.VITE_API_BASE_URL);
  if (api.protocol !== "https:") throw new Error("VITE_API_BASE_URL must use HTTPS.");
} catch (error) {
  console.error("Invalid Android environment configuration: " + error.message);
  process.exit(1);
}
console.log("Custom OTP Android environment configuration validated.");
