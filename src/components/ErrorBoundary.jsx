import React from "react";
import { getStartupDiagnostics, recordStartupEvent } from "../lib/startupDiagnostics.js";

function describeEvent(event) {
  const detail = event.detail || {};
  const parts = [event.type];
  if (detail.name) parts.push(detail.name);
  if (detail.component) parts.push("component: " + detail.component);
  if (detail.source) parts.push("source: " + detail.source);
  if (detail.line) parts.push("line: " + detail.line);
  return parts.join(" · ");
}

export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, feedback: "" };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error, info) {
    recordStartupEvent("react.error.boundary", {
      name: error?.name || "RenderError",
      component: info?.componentStack?.split("\n")[1]?.trim()?.replace(/^at\s+/, "") || "unknown"
    });
  }

  downloadDiagnostics = () => {
    try {
      if (typeof Blob === "undefined" || typeof URL === "undefined" || typeof URL.createObjectURL !== "function") {
        throw new Error("Download is not supported in this WebView.");
      }
      const link = document.createElement("a");
      if (!("download" in link)) throw new Error("File download is not supported in this WebView.");
      const blob = new Blob([JSON.stringify(getStartupDiagnostics(), null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      link.href = url;
      link.download = "satyam-ai-diagnostics.json";
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1500);
      this.setState({ feedback: "Download requested. If no file appears, use Copy diagnostics." });
    } catch {
      this.setState({ feedback: "Download failed or is unsupported. Use Copy diagnostics instead." });
    }
  };

  copyDiagnostics = async () => {
    const payload = JSON.stringify(getStartupDiagnostics(), null, 2);
    try {
      if (navigator.clipboard?.writeText && window.isSecureContext) {
        await navigator.clipboard.writeText(payload);
      } else {
        const field = document.createElement("textarea");
        field.value = payload;
        field.setAttribute("readonly", "");
        field.style.position = "fixed";
        field.style.opacity = "0";
        document.body.appendChild(field);
        field.select();
        const copied = document.execCommand("copy");
        field.remove();
        if (!copied) throw new Error("Clipboard unavailable");
      }
      this.setState({ feedback: "Safe diagnostics copied. You can paste them into support chat." });
    } catch {
      this.setState({ feedback: "Clipboard copy failed in this WebView. The event summary below is still available to share." });
    }
  };

  render() {
    if (!this.state.hasError) return this.props.children;
    const events = getStartupDiagnostics().events.slice(-6).reverse();
    return (
      <main className="startup-error-screen" role="alert">
        <div className="startup-error-card">
          <div className="startup-error-eyebrow">SATYAM AI · RECOVERY MODE</div>
          <h1>Something went wrong</h1>
          <p>The app hit a startup/render error. Diagnostics contain event names and technical identifiers only—not tokens, OTPs, or chat content.</p>
          <button className="primary-btn" onClick={() => window.location.reload()}>Restart app</button>
          <div className="startup-diagnostics-actions">
            <button className="secondary-btn" onClick={this.downloadDiagnostics}>Export safe diagnostics</button>
            <button className="secondary-btn" onClick={this.copyDiagnostics}>Copy diagnostics</button>
          </div>
          {this.state.feedback ? <p className="startup-diagnostics-feedback" role="status" aria-live="polite">{this.state.feedback}</p> : null}
          <section className="startup-event-summary" aria-label="Recent startup event summary">
            <h2>Recent error / event summary</h2>
            {events.length ? (
              <ul>{events.map((event, index) => <li key={event.at + event.type + index}>{describeEvent(event)}</li>)}</ul>
            ) : <p>No startup events were captured.</p>}
          </section>
          <small>Only allowlisted technical fields are included. No error message text, tokens, OTPs, API keys, authorization data, or chat content is collected.</small>
        </div>
      </main>
    );
  }
}
