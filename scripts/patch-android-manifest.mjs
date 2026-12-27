import { readFile, writeFile } from "node:fs/promises";

const path = "android/app/src/main/AndroidManifest.xml";
let xml = await readFile(path, "utf8");
const legacyFilter = /\s*<intent-filter\b[^>]*>[\s\S]*?<data\b[^>]*android:scheme="satyamai"[^>]*\/>[\s\S]*?<\/intent-filter>/g;
if (legacyFilter.test(xml)) {
  xml = xml.replace(legacyFilter, "");
  await writeFile(path, xml);
}
if (/android:scheme="satyamai"|android:host="login-callback"/.test(xml)) {
  throw new Error("Legacy magic-link deep-link declaration remains in AndroidManifest.xml.");
}
console.log("Verified no SATYAM AI magic-link deep-link intent filter.");
