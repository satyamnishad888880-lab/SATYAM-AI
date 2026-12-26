import React from "react";
import { getStartupDiagnostics, recordStartupEvent } from "../lib/startupDiagnostics.js";

export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error, info) {
    recordStartupEvent("react.error.boundary", {
      name: error?.name || "RenderError",
      message: error?.message || "React render failed",
      component: info?.componentStack?.split("\n")[1]?.trim() || "unknown"
    });
  }

  downloadDiagnostics = () => {
    const report = getStartupDiagnostics();
    const blob = new Blob([JSON.stringify(report, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "satyam-ai-diagnostics.json";
    link.click();
    URL.revokeObjectURL(url);
  };

  render() {
    if (!this.state.hasError) return this.props.children;
    return (
      <main className="startup-error-screen" role="alert">
        <div className="startup-error-card">
          <div className="startup-error-eyebrow">SATYAM AI · RECOVERY MODE</div>
          <h1>Something went wrong</h1>
          <p>The app hit a startup/render error. Your sign-in data has not been included in diagnostics.</p>
          <button className="primary-btn" onClick={() => window.location.reload()}>Restart app</button>
          <button className="secondary-btn" onClick={this.downloadDiagnostics}>Export safe diagnostics</button>
          <small>Share the exported JSON with support. It excludes tokens, OTPs and chat content.</small>
        </div>
      </main>
    );
  }
}
