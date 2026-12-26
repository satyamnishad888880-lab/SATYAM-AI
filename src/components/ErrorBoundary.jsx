import React from "react";
import { getStartupDiagnostics, recordSafeFailure } from "../lib/startupDiagnostics.js";

function describeEvent(event) {
  const detail = event.detail || {};
  const parts = [event.type];
  if (detail.reasonCode) parts.push("reason: " + detail.reasonCode);
  if (detail.failingCheck || detail.check) parts.push("check: " + (detail.failingCheck || detail.check));
  if (detail.component) parts.push("component: " + detail.component);
  if (detail.componentTrail && detail.componentTrail !== "unknown") parts.push("tree: " + detail.componentTrail);
  const status = detail.httpStatus ?? detail.statusCode;
  if (status != null) parts.push("HTTP: " + status);
  if (detail.name) parts.push(detail.name);
  if (detail.source) parts.push("source: " + detail.source);
  if (detail.line) parts.push("line: " + detail.line);
  return parts.join(" · ");
}

function getLatestFailure() {
  const events = getStartupDiagnostics().events || [];
  return [...events].reverse().find((event) =>
    ["startup.failure", "http.failure", "react.error.boundary"].includes(event.type)
  ) || null;
}

function displayValue(value) {
  return value === undefined || value === null || value === "" || value === "unknown"
    ? "not captured" : String(value);
}

export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, feedback: "", diagnosticsReady: false };
  }
  static getDerivedStateFromError() { return { hasError: true }; }
  componentDidCatch(error, info) {
    const componentStack = info?.componentStack || "";
    const firstComponent = componentStack.split("\n").map((line) => {
      const trimmed = line.trim();
      return trimmed.startsWith("at ") ? trimmed.slice(3).split(/[ (]/)[0]
        : trimmed.startsWith("in ") ? trimmed.slice(3).split(/[ (]/)[0] : "";
    }).find((name) => /^[A-Za-z][A-Za-z0-9_$.-]{0,79}$/.test(name));
    recordSafeFailure({
      type: "react.error.boundary", check: "app.render", error,
      component: firstComponent || "unknown", componentStack,
      statusCode: error?.status || error?.response?.status
    });
    // componentDidCatch runs after the first fallback render; trigger a second
    // render so the newly recorded safe fields are visible immediately.
    this.setState({ diagnosticsReady: true });
  }
  downloadDiagnostics = () => {
    try {
      if (typeof Blob === "undefined" || typeof URL === "undefined" || typeof URL.createObjectURL !== "function") throw new Error("Unsupported");
      const link = document.createElement("a");
      if (!("download" in link)) throw new Error("Unsupported");
      const blob = new Blob([JSON.stringify(getStartupDiagnostics(), null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      link.href = url; link.download = "satyam-ai-diagnostics.json";
      document.body.appendChild(link); link.click(); link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1500);
      this.setState({ feedback: "Download requested. If no file appears, use Copy diagnostics." });
    } catch {
      this.setState({ feedback: "Download failed or is unsupported. Use Copy diagnostics instead." });
    }
  };
  copyDiagnostics = async () => {
    const payload = JSON.stringify(getStartupDiagnostics(), null, 2);
    try {
      if (navigator.clipboard?.writeText && window.isSecureContext) await navigator.clipboard.writeText(payload);
      else {
        const field = document.createElement("textarea");
        field.value = payload; field.setAttribute("readonly", "");
        field.style.position = "fixed"; field.style.opacity = "0";
        document.body.appendChild(field); field.select();
        const copied = document.execCommand("copy"); field.remove();
        if (!copied) throw new Error("Clipboard unavailable");
      }
      this.setState({ feedback: "Safe diagnostics copied. You can paste them into support chat." });
    } catch {
      this.setState({ feedback: "Clipboard copy failed in this WebView. The event summary below is still available to share." });
    }
  };
  render() {
    if (!this.state.hasError) return this.props.children;
    const diagnostics = getStartupDiagnostics();
    const events = diagnostics.events.slice(-8).reverse();
    const failure = getLatestFailure();
    const detail = failure?.detail || {};
    const reasonCode = displayValue(detail.reasonCode);
    const failingCheck = displayValue(detail.failingCheck || detail.check);
    const component = displayValue(detail.component);
    const httpStatus = displayValue(detail.httpStatus ?? detail.statusCode);
    return (
      <main className="startup-error-screen" role="alert">
        <div className="startup-error-card">
          <div className="startup-error-eyebrow">SATYAM AI · RECOVERY MODE</div>
          <h1>Something went wrong</h1>
          <p>The app hit a startup/render error. The fields below contain allowlisted technical identifiers only.</p>
          <button className="primary-btn" onClick={() => window.location.reload()}>Restart app</button>
          <div className="startup-diagnostics-actions">
            <button className="secondary-btn" onClick={this.downloadDiagnostics}>Export safe diagnostics</button>
            <button className="secondary-btn" onClick={this.copyDiagnostics}>Copy diagnostics</button>
          </div>
          {this.state.feedback ? <p className="startup-diagnostics-feedback" role="status" aria-live="polite">{this.state.feedback}</p> : null}
          <section className="startup-event-summary" aria-label="Startup failure details">
            <h2>Failure details</h2>
            <ul>
              <li><strong>reasonCode:</strong> {reasonCode}</li>
              <li><strong>failingCheck:</strong> {failingCheck}</li>
              <li><strong>component:</strong> {component}</li>
              <li><strong>httpStatus:</strong> {httpStatus}</li>
            </ul>
            {!failure ? <p>No structured failure event was captured; these values will remain “not captured”.</p> : null}
          </section>
          <section className="startup-event-summary" aria-label="Recent startup event summary">
            <h2>Recent error / event summary</h2>
            {events.length ? <ul>{events.map((event, index) => <li key={event.at + event.type + index}>{describeEvent(event)}</li>)}</ul> : <p>No startup events were captured.</p>}
          </section>
          <small>Raw error messages/stacks, response bodies, URLs, config values, tokens, OTPs, API keys, authorization data and user content are never displayed or exported.</small>
        </div>
      </main>
    );
  }
}
