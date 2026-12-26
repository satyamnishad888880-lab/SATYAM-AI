import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// This branch is a temporary diagnostic build: retain readable function and
// component names and emit source maps so Android WebView ReferenceErrors can
// be mapped back to their original source. Do not carry this setting into a
// production release without reviewing source-map exposure and bundle size.
export default defineConfig({
  plugins: [react()],
  build: {
    minify: false,
    sourcemap: true
  }
});
