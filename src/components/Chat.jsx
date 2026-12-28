import { useEffect, useRef, useState } from "react";
import { AlertCircle, RotateCcw, Volume2 } from "lucide-react";
import Message from "./Message.jsx";
import Composer from "./Composer.jsx";
import { streamChat } from "../lib/api.js";
import { speakText } from "../lib/voice.js";
import { toApiError } from "../lib/errors.js";
import { SATYAM_IDENTITY } from "../lib/personality.js";
import { translate as t } from "../lib/i18n.js";

function makeId() {
  return globalThis.crypto?.randomUUID?.() || "conv-" + Date.now() + "-" + Math.random().toString(36).slice(2);
}

export default function Chat({ byokKey, responseStyle, voiceProfile, initialDraft, onInitialDraftConsumed, haptics, language = "en" }) {
  const [conversationId, setConversationId] = useState(makeId);
  const [messages, setMessages] = useState([
    { id: "welcome", role: "assistant", content: SATYAM_IDENTITY + " Backend connect hone ke baad main streaming chat ke liye ready hoon." }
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
      for await (const event of streamChat({ ...request, apiKey: byokKey, signal: controller.signal })) {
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
      if (haptics && typeof navigator !== "undefined" && navigator.vibrate) navigator.vibrate(18);
    } catch (caught) {
      const normalized = toApiError(caught);
      setMessages(current => current.map(item => item.id === request.assistantId ? { ...item, streaming: false } : item));
      if (normalized.code === "ABORTED" || controller.signal.aborted) {
        setNotice(t(language,"generationStopped"));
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
      responseStyle,
      assistantId: makeId()
    };
    setLastRequest(request);
    setMessages(current => [...current, { id: makeId(), role: "user", content: message || "Please inspect the attached file." }]);
    runRequest(request);
  };

  const retry = () => {
    if (!lastRequest || busy) return;
    setMessages(current => current.filter(item => item.id !== lastRequest.assistantId));
    runRequest(lastRequest); // A retry is a new, non-deduplicated generation.
  };

  const stop = () => abortRef.current?.abort();
  const speakLatest = () => {
    const latest = [...messages].reverse().find(item => item.role === "assistant" && item.content);
    if (!latest || !speakText(latest.content, { voiceProfile })) setNotice(t(language,"speechUnavailable"));
  };

  return <section className="chat-panel">
    <div className="section-heading"><div><div className="eyebrow">{t(language,"conversation")}</div><h1>{t(language,"talkToSatyam")}</h1><p>{t(language,"ephemeral")}</p></div>
      <div className="chat-header-actions"><button className="secondary-btn" onClick={() => { if (!busy) { setConversationId(makeId()); setMessages([{id:"welcome",role:"assistant",content:SATYAM_IDENTITY}]); setLastRequest(null); setError(null); setNotice(""); } }}>{t(language,"newChat")}</button></div>
    </div>
    <div className="chat-window" aria-live="polite">
      {messages.map(message => <Message key={message.id} message={message}/>)}
      <div ref={bottomRef}/>
    </div>
    {error && <div className="error-panel" role="alert"><AlertCircle size={17}/><div><strong>{error.message}</strong><small>{error.code}{error.status ? " · HTTP " + error.status : ""}</small></div>
      {error.retryable && <button className="secondary-btn" onClick={retry} disabled={busy}><RotateCcw size={14}/> Retry</button>}</div>}
    {notice && <div className="chat-notice">{notice}{notice.toLowerCase().includes("stopped") && lastRequest && <button className="retry-inline" onClick={retry} disabled={busy}><RotateCcw size={12}/> Retry prompt</button>}</div>}
    <Composer onSend={send} onStop={stop} busy={busy} onNotice={setNotice} initialDraft={initialDraft} onInitialDraftConsumed={onInitialDraftConsumed} language={language}/>
    <div className="composer-foot"><span>Ephemeral session · no chat history saved</span><button className="voice-btn" onClick={speakLatest}><Volume2 size={14}/> Speak latest</button></div>
  </section>;
}
