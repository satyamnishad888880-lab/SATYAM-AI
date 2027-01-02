import { useState } from "react";
import { AudioLines, Copy, Check, RotateCcw, Volume2 } from "lucide-react";

function renderContent(content) {
  const chunks = String(content || "").split(/```([\\w+-]*)\\n([\\s\\S]*?)```/g);
  const output = [];
  for (let i = 0; i < chunks.length; i++) {
    if (i % 3 === 0) {
      if (chunks[i]) output.push(<p className="message-content" key={`text-${i}`}>{chunks[i]}</p>);
    } else if (i % 3 === 1) {
      output.push(<CodeSnippet key={`code-${i}`} language={chunks[i]} code={chunks[i + 1]}/>);
      i++;
    }
  }
  return output;
}

function CodeSnippet({ language, code }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try { await navigator.clipboard.writeText(code); setCopied(true); setTimeout(() => setCopied(false), 1200); } catch {}
  };
  return <div className="code-snippet"><div><span>{language || "CODE"}</span><button onClick={copy}>{copied ? <Check size={12}/> : <Copy size={12}/>} {copied ? "Copied" : "Copy code"}</button></div><pre><code>{code.replace(/\\n$/, "")}</code></pre></div>;
}

export default function Message({ message, onRetry, onSpeak }) {
  const [copied, setCopied] = useState(false);
  const isAssistant = message.role === "assistant";
  const copy = async () => {
    try { await navigator.clipboard.writeText(message.content || ""); setCopied(true); setTimeout(() => setCopied(false), 1200); } catch {}
  };
  const speak = async () => { if (message.content) { try { await onSpeak?.(message.content); } catch {} } };
  return <div className={`message-row ${message.role}`}>
    {isAssistant && <div className="message-avatar"><AudioLines size={16}/></div>}
    <div className="message-body">
      {isAssistant ? <div className="message-meta"><span className="message-author">SATYAM</span></div> : null}
      {message.content ? renderContent(message.content) : message.streaming ? <p className="message-content thinking-label">Thinking<span className="thinking-dots"><i/><i/><i/></span></p> : null}
      {message.streaming && <span className="stream-cursor" aria-label="Generating"/>}
      {isAssistant && !message.streaming && message.content && <div className="message-actions">
        <button className="tiny-action" onClick={copy} aria-label="Copy reply" title="Copy">{copied ? <Check size={15}/> : <Copy size={15}/>}</button>
        <button className="tiny-action" onClick={onRetry} aria-label="Retry reply" title="Retry"><RotateCcw size={15}/></button>
        <button className="tiny-action" onClick={speak} aria-label="Speak reply" title="Speak"><Volume2 size={15}/></button>
      </div>}
    </div>
  </div>;
}
