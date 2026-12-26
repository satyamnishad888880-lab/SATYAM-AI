import React from "react";
import { createRoot } from "react-dom/client";
import App from "./App.jsx";
import ErrorBoundary from "./components/ErrorBoundary.jsx";
import "./lib/auth.js";
import { installStartupDiagnostics, recordStartupEvent } from "./lib/startupDiagnostics.js";
import "./styles.css";
import "./startup-diagnostics.css";

installStartupDiagnostics();
recordStartupEvent("react.entry.loaded");

const rootElement = document.getElementById("root");
if (!rootElement) {
  recordStartupEvent("startup.root.missing");
  document.body.innerHTML = '<main class="startup-error-screen"><section class="startup-error-card"><h1>SATYAM AI could not start</h1><p>The app root element is missing. Please reinstall the latest debug build.</p></section></main>';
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
