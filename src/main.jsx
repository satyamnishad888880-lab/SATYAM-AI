import React from "react";
import { createRoot } from "react-dom/client";
import App from "./App.jsx";
import ErrorBoundary from "./components/ErrorBoundary.jsx";
import "./lib/auth.js";
import { installStartupDiagnostics, recordStartupEvent, recordSafeFailure } from "./lib/startupDiagnostics.js";
import "./styles.css";
import "./auth.css";
import "./startup-diagnostics.css";

installStartupDiagnostics();
recordStartupEvent("react.entry.loaded");

const rootElement = document.getElementById("root");
if (!rootElement) {
  recordStartupEvent("startup.root.missing");
  recordSafeFailure({ type: "startup.failure", check: "root.element", error: Object.assign(new Error("Missing root"), { name: "ConfigError" }) });
  document.body.innerHTML = '<main class="startup-error-screen"><section class="startup-error-card"><h1>SATYAM AI could not start</h1><p>The app root is missing. Please reinstall the latest build.</p></section></main>';
} else {
  createRoot(rootElement).render(
    <React.StrictMode>
      <ErrorBoundary>
        <App />
      </ErrorBoundary>
    </React.StrictMode>
  );
  recordStartupEvent("react.root.rendered");
}
