import { readdir, readFile } from "node:fs/promises";
import path from "node:path";

const expected = "https://otp-api-staging.up.railway.app";
const assetsDir = "dist/assets";
const files = (await readdir(assetsDir)).filter((name) => name.endsWith(".js"));
if (!files.length) throw new Error("No JavaScript assets found in dist/assets.");

const bundles = await Promise.all(files.map((name) => readFile(path.join(assetsDir, name), "utf8")));
const combined = bundles.join("\n");
if (!combined.includes(expected)) {
  throw new Error("The approved staging API URL was not found in the built Android JavaScript bundle.");
}
const loopbackMarkers = [
  "http://localhost", "https://localhost",
  "http://127.0.0.1", "https://127.0.0.1"
];
if (loopbackMarkers.some((marker) => combined.includes(marker))) {
  throw new Error("A localhost/loopback URL was found in the built Android JavaScript bundle.");
}
if (combined.includes("https://satyam-ai-1.onrender.com")) {
  throw new Error("The obsolete Render API URL is still present in the Android JavaScript bundle.");
}
console.log("Android bundle endpoint verified: approved HTTPS staging API; no localhost/loopback or obsolete Render URL.");
