const required = ["VITE_API_BASE_URL"];
const missing = required.filter((name) => !process.env[name]?.trim());
if (missing.length) {
  console.error("Android build blocked. Missing required configuration: " + missing.join(", "));
  process.exit(1);
}

const expected = "https://otp-api-staging.up.railway.app";
try {
  const api = new URL(process.env.VITE_API_BASE_URL);
  if (api.protocol !== "https:") throw new Error("VITE_API_BASE_URL must use HTTPS.");
  if (api.origin !== expected || api.pathname !== "/" || api.search || api.hash) {
    throw new Error("Android staging APK must use the approved OTP API origin: " + expected);
  }
} catch (error) {
  console.error("Invalid Android API configuration: " + error.message);
  process.exit(1);
}
console.log("Android staging API configuration validated.");
