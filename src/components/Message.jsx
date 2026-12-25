import { useState } from "react";
import { AudioLines, Copy, Check } from "lucide-react";

export default function Message({ message }) {
  const [copied, setCopied] = useState(false);
  const isAssistant = message.role === "assistant";
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(message.content || "");
      setCopied(true);
      setTimeout(() => setCopied(false), 1200);
    } catch { /* clipboard may be unavailable on non-secure origins */ }
  };
  return <div className={`message-row ${message.role}`}>
    <div className="message-avatar">{isAssistant ? <AudioLines size={17}/> : "S"}</div>
    <div className="message-body">
      <div className="message-meta"><span className="message-author">{isAssistant ? "SATYAM" : "YOU"}</span>
        {isAssistant && message.content && <button className="tiny-action" onClick={copy} aria-label="Copy message">{copied ? <Check size={13}/> : <Copy size={13}/>}</button>}
      </div>
      <p className="message-content">{message.content || (message.streaming ? "Thinking…" : "")}</p>
      {message.streaming && <span className="stream-cursor" aria-label="Generating"/>}
    </div>
  </div>;
}
