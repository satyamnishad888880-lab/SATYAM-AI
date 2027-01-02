import { useState } from "react";
import { AudioLines, Copy, Check, RotateCcw, Volume2, Trash2 } from "lucide-react";

function safeHref(value) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : null;
  } catch { return null; }
}

function renderInline(source, keyPrefix) {
  const pattern = /(\*\*[^*]+\*\*|__[^_]+__|\*[^*\n]+\*|_[^_\n]+_|\x60[^\x60\n]+\x60|\[[^\]]+\]\(https?:\/\/[^\s)]+\)|https?:\/\/[^\s]+)/g;
  const nodes = [];
  let last = 0, match, index = 0;
  while ((match = pattern.exec(source))) {
    if (match.index > last) nodes.push(source.slice(last, match.index));
    const token = match[0];
    if (token.startsWith("**") || token.startsWith("__")) {
      nodes.push(<strong key={keyPrefix + index}>{token.slice(2, -2)}</strong>);
    } else if (token.startsWith("*") || token.startsWith("_")) {
      nodes.push(<em key={keyPrefix + index}>{token.slice(1, -1)}</em>);
    } else if (token.startsWith("`")) {
      nodes.push(<code className="inline-code" key={keyPrefix + index}>{token.slice(1, -1)}</code>);
    } else if (token.startsWith("[")) {
      const split = token.match(/^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/);
      const href = split && safeHref(split[2]);
      nodes.push(href ? <a key={keyPrefix + index} href={href} target="_blank" rel="noopener noreferrer">{split[1]}</a> : token);
    } else {
      const href = safeHref(token);
      nodes.push(href ? <a key={keyPrefix + index} href={href} target="_blank" rel="noopener noreferrer">{token}</a> : token);
    }
    last = pattern.lastIndex;
    index++;
  }
  if (last < source.length) nodes.push(source.slice(last));
  return nodes;
}

function CodeSnippet({ language, code }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await copyText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1200);
    } catch { /* Clipboard may be restricted by the device. */ }
  };
  return <div className="code-snippet">
    <div><span>{language || "CODE"}</span><button onClick={copy} aria-label="Copy code">{copied ? <Check size={12}/> : <Copy size={12}/>} {copied ? "Copied" : "Copy code"}</button></div>
    <pre><code>{code.replace(/\n$/, "")}</code></pre>
  </div>;
}

async function copyText(value) {
  if (navigator.clipboard?.writeText) return navigator.clipboard.writeText(value);
  const field = document.createElement("textarea");
  field.value = value;
  field.setAttribute("readonly", "");
  field.style.position = "fixed";
  field.style.opacity = "0";
  document.body.appendChild(field);
  field.select();
  const copied = document.execCommand("copy");
  field.remove();
  if (!copied) throw new Error("Clipboard unavailable");
}

function renderMarkdown(content) {
  const lines = String(content || "").replace(/\r\n?/g, "\n").split("\n");
  const blocks = [];
  let i = 0, key = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) { i++; continue; }
    const fence = line.match(/^\s*```([\w.+-]*)\s*$/);
    if (fence) {
      const code = [];
      i++;
      while (i < lines.length && !/^\s*```\s*$/.test(lines[i])) code.push(lines[i++]);
      if (i < lines.length) i++;
      blocks.push(<CodeSnippet key={"code-" + key++} language={fence[1]} code={code.join("\n")}/>);
      continue;
    }
    const heading = line.match(/^\s{0,3}(#{1,6})\s+(.+)$/);
    if (heading) {
      const level = heading[1].length;
      const Tag = "h" + level;
      blocks.push(<Tag key={"heading-" + key++}>{renderInline(heading[2], "h" + key + "-")}</Tag>);
      i++;
      continue;
    }
    if (/^\s*>/.test(line)) {
      const quote = [];
      while (i < lines.length && /^\s*>/.test(lines[i])) quote.push(lines[i++].replace(/^\s*>\s?/, ""));
      blocks.push(<blockquote key={"quote-" + key++}>{quote.map((part,n)=><p key={n}>{renderInline(part, "q" + key + "-" + n + "-")}</p>)}</blockquote>);
      continue;
    }
    if (/^\s*[-*+]\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i])) items.push(lines[i++].replace(/^\s*[-*+]\s+/, ""));
      blocks.push(<ul key={"ul-" + key++}>{items.map((part,n)=><li key={n}>{renderInline(part, "ul" + key + "-" + n + "-")}</li>)}</ul>);
      continue;
    }
    if (/^\s*\d+[.)]\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i])) items.push(lines[i++].replace(/^\s*\d+[.)]\s+/, ""));
      blocks.push(<ol key={"ol-" + key++}>{items.map((part,n)=><li key={n}>{renderInline(part, "ol" + key + "-" + n + "-")}</li>)}</ol>);
      continue;
    }
    const paragraph = [line];
    i++;
    while (i < lines.length && lines[i].trim() && !/^\s*```/.test(lines[i]) && !/^\s{0,3}#{1,6}\s/.test(lines[i]) && !/^\s*>/.test(lines[i]) && !/^\s*[-*+]\s+/.test(lines[i]) && !/^\s*\d+[.)]\s+/.test(lines[i])) paragraph.push(lines[i++]);
    blocks.push(<p className="message-content" key={"p-" + key++}>{paragraph.map((part,n)=><span key={n}>{n>0 && <br/>}{renderInline(part, "p" + key + "-" + n + "-")}</span>)}</p>);
  }
  return blocks;
}

export default function Message({ message, onRetry, onSpeak, onDelete }) {
  const [copied, setCopied] = useState(false);
  const isAssistant = message.role === "assistant";
  const copy = async () => {
    try {
      await copyText(message.content || "");
      setCopied(true);
      setTimeout(() => setCopied(false), 1200);
    } catch { /* Clipboard may be restricted by the device. */ }
  };
  const speak = async () => {
    if (message.content) { try { await onSpeak?.(message.content); } catch {} }
  };
  return <div className={`message-row ${message.role}`}>
    {isAssistant && <div className="message-avatar"><AudioLines size={16}/></div>}
    <div className="message-body">
      {isAssistant && <div className="message-meta"><span className="message-author">SATYAM</span></div>}
      {message.content ? renderMarkdown(message.content) : message.streaming ? <p className="message-content thinking-label">Thinking<span className="thinking-dots"><i/><i/><i/></span></p> : null}
      {message.streaming && <span className="stream-cursor" aria-label="Generating"/>}
      {!message.streaming && message.content && <div className="message-actions">
        <button className="tiny-action" onClick={copy} aria-label="Copy message" title="Copy">{copied ? <Check size={15}/> : <Copy size={15}/>}</button>
        {isAssistant && <><button className="tiny-action" onClick={onRetry} aria-label="Retry reply" title="Retry"><RotateCcw size={15}/></button><button className="tiny-action" onClick={speak} aria-label="Speak reply" title="Speak"><Volume2 size={15}/></button></>}
        <button className="tiny-action delete-message-action" onClick={onDelete} aria-label="Delete message" title="Delete"><Trash2 size={14}/></button>
      </div>}
    </div>
  </div>;
}
