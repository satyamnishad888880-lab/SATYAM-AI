import { readFile, writeFile } from "node:fs/promises";
const path = "android/app/src/main/AndroidManifest.xml";
let xml = await readFile(path, "utf8");
if (!xml.includes('android:scheme="satyamai"')) {
  const activity = /(<activity\b(?=[^>]*android:name="\.MainActivity")[^>]*>)([\s\S]*?)(<\/activity>)/;
  if (!activity.test(xml)) throw new Error("Capacitor MainActivity not found; deep-link intent filter was not installed.");
  const filter = "\n            <intent-filter>\n" +
    "                <action android:name=\"android.intent.action.VIEW\" />\n" +
    "                <category android:name=\"android.intent.category.DEFAULT\" />\n" +
    "                <category android:name=\"android.intent.category.BROWSABLE\" />\n" +
    "                <data android:scheme=\"satyamai\" android:host=\"login-callback\" />\n" +
    "            </intent-filter>\n        ";
  xml = xml.replace(activity, (match, open, body, close) => open + body + filter + close);
  await writeFile(path, xml);
}
if (!xml.includes('android:scheme="satyamai"') || !xml.includes('android:host="login-callback"')) {
  throw new Error("Native auth deep-link intent filter verification failed.");
}
console.log("Verified satyamai://login-callback Android intent filter.");
