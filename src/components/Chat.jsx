import { useEffect, useRef, useState } from "react";
import { AlertCircle, RotateCcw, Volume2 } from "lucide-react";
import Message from "./Message.jsx";
import Composer from "./Composer.jsx";
import { createIdempotencyKey, streamChat } from "../lib/api.js";
import { speakText } from "../lib/voice.js";
import { toApiError } from "../lib/errors.js";

function makeId() {
  return globalThis.crypto?.randomUUID?.() || `conv-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export default function Chat() {
  const [conversationId, setConversationId] = useState(makeId);
  const [messages, setMessages] = useState([
    { id: "welcome", role: "assistant", content: "Namaste! Main SATYAM hoon, ek AI assistant. Mujhe Satyam Nishad ne banaya hai. Backend connect hone ke baad main streaming chat ke liye ready hoon." }
  ]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState("");
  const [lastRequest, setLastRequest] = useState(null);
  const abortRef = useRef(null);
  const bottomRef = useRef(null);

  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: "smooth" }); }, [messages]);

  const runRequest = async (request) => {
    const controller = new AbortController();
    abortRef.current = controller;
    setBusy(true);
    setError(null);
    setNotice("");
    setMessages(current => [...current, { id: request.assistantId, role: "assistant", content: "", streaming: true }]);
    try {
      for await (const event of streamChat({ ...request, signal: controller.signal })) {
        if (event.type === "text_delta" || event.type === "delta" || event.type === "message") {
          const delta = event.delta ?? event.text ?? event.content ?? "";
          if (delta) setMessages(current => current.map(item => item.id === request.assistantId
            ? { ...item, content: item.content + delta, streaming: true } : item));
        } else if (event.type === "tool_status") {
          setNotice(event.message || event.status || "SATYAM is using a tool…");
        } else if (event.type === "message_complete" || event.type === "done") {
          setMessages(current => current.map(item => item.id === request.assistantId ? { ...item, streaming: false } : item));
        } else if (event.type === "error") {
          throw new Error(event.message || "The assistant reported an error.");
        }
      }
      setMessages(current => current.map(item => item.id === request.assistantId ? { ...item, streaming: false } : item));
    } catch (caught) {
      const normalized = toApiError(caught);
      setMessages(current => current.map(item => item.id === request.assistantId ? { ...item, streaming: false } : item));
      if (normalized.code === "ABORTED" || controller.signal.aborted) {
        setNotice("Generation stopped. You can retry the same request.");
      } else {
        setError(normalized);
      }
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
      setBusy(false);
    }
  };

  const send = (message, attachments) => {
    const request = {
      conversationId,
      message,
      attachments,
      idempotencyKey: createIdempotencyKey(),
      assistantId: makeId()
    };
    setLastRequest(request);
    setMessages(current => [...current, { id: makeId(), role: "user", content: message || "Please inspect the attached file." }]);
    runRequest(request);
  };

  const retry = () => {
    if (!lastRequest || busy) return;
    setMessages(current => current.filter(item => item.id !== lastRequest.assistantId));
    runRequest(lastRequest); // Reuses the same idempotency key for safe retry.
  };

  const stop = () => abortRef.current?.abort();
  const speakLatest = () => {
    const latest = [...messages].reverse().find(item => item.role === "assistant" && item.content);
    if (!latest || !speakText(latest.content)) setNotice("Speech output is unavailable in this browser.");
  };

  return <section className="chat-panel">
    <div className="section-heading"><div><div className="eyebrow">CONVERSATION</div><h1>Talk to SATYAM</h1><p>Streaming interface · secure backend connection required.</p></div>
      <button className="secondary-btn" onClick={() => { if (!busy) { setConversationId(makeId()); setMessages([{id:"welcome",role:"assistant",content:"New conversation ready. Sign-in and backend connection are required to chat."}]); setLastRequest(null); setError(null); setNotice(""); } }}>New chat</button>
    </div>
    <div className="chat-window" aria-live="polite">
      {messages.map(message => <Message key={message.id} message={message}/>)}
      <div ref={bottomRef}/>
    </div>
    {error && <div className="error-panel" role="alert"><AlertCircle size={17}/><div><strong>{error.message}</strong><small>{error.code}{error.status ? ` · HTTP ${error.status}` : ""}</small></div>
      {error.retryable && <button className="secondary-btn" onClick={retry} disabled={busy}><RotateCcw size={14}/> Retry</button>}</div>}
    {notice && <div className="chat-notice">{notice}{notice.toLowerCase().includes("stopped") && lastRequest && <button className="retry-inline" onClick={retry} disabled={busy}><RotateCcw size={12}/> Retry same request</button>}</div>}
    <Composer onSend={send} onStop={stop} busy={busy} onNotice={setNotice}/>
    <div className="composer-foot"><span>Bearer auth + Idempotency-Key required</span><button className="voice-btn" onClick={speakLatest}><Volume2 size={14}/> Speak latest</button></div>
  </section>;
}
