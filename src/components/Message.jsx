import { useState } from "react";
import { AudioLines, Copy, Check } from "lucide-react";

function renderContent(content) {
  const chunks = String(content || "").split(/```([\w+-]*)\n([\s\S]*?)```/g);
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
  return <div className="code-snippet"><div><span>{language || "CODE"}</span><button onClick={copy}>{copied ? <Check size={12}/> : <Copy size={12}/>} {copied ? "Copied" : "Copy code"}</button></div><pre><code>{code.replace(/\n$/, "")}</code></pre></div>;
}

export default function Message({ message }) {
  const [copied, setCopied] = useState(false);
  const isAssistant = message.role === "assistant";
  const copy = async () => {
    try { await navigator.clipboard.writeText(message.content || ""); setCopied(true); setTimeout(() => setCopied(false), 1200); } catch {}
  };
  return <div className={`message-row ${message.role}`}>
    <div className="message-avatar">{isAssistant ? <AudioLines size={17}/> : "S"}</div>
    <div className="message-body">
      <div className="message-meta"><span className="message-author">{isAssistant ? "SATYAM" : "YOU"}</span>
        {isAssistant && message.content && <button className="tiny-action" onClick={copy} aria-label="Copy message">{copied ? <Check size={13}/> : <Copy size={13}/>}</button>}
      </div>
      {message.content ? renderContent(message.content) : message.streaming ? <p className="message-content">Thinking…</p> : null}
      {message.streaming && <span className="stream-cursor" aria-label="Generating"/>}
    </div>
  </div>;
}
