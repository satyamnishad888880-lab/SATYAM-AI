import { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.satyam.ai",
  appName: "SATYAM AI",
  webDir: "dist",
  bundledWebRuntime: false,
  // Capacitor's HTTPS asset origin is not an auth callback or app deep link.
  server: {
    androidScheme: "https"
  }
};

export default config;
