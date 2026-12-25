import { useEffect, useRef, useState } from "react";
import { AlertCircle, KeyRound, RotateCcw, Volume2, X, Eye, EyeOff } from "lucide-react";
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

export default function Chat({ byokKey, setByokKey, responseStyle, setResponseStyle, voiceProfile, initialDraft, onInitialDraftConsumed, haptics, language = "en" }) {
  const [conversationId, setConversationId] = useState(makeId);
  const [messages, setMessages] = useState([
    { id: "welcome", role: "assistant", content: SATYAM_IDENTITY + " Backend connect hone ke baad main streaming chat ke liye ready hoon." }
  ]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState("");
  const [lastRequest, setLastRequest] = useState(null);
  const [keyDraft, setKeyDraft] = useState("");
  const [keyModalOpen, setKeyModalOpen] = useState(false);
  const [showKeyDraft, setShowKeyDraft] = useState(false);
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
        setNotice("{t(language,"generationStopped")}");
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
    if (!latest || !speakText(latest.content, { voiceProfile })) setNotice("{t(language,"speechUnavailable")}");
  };

  return <section className="chat-panel">
    <div className="section-heading"><div><div className="eyebrow">{t(language,"conversation")}</div><h1>{t(language,"talkToSatyam")}</h1><p>{t(language,"ephemeral")}</p></div>
      <div className="chat-header-actions"><label className="style-chip">{t(language,"vibe")} <select aria-label="Optional response style" value={responseStyle} onChange={event => setResponseStyle(event.target.value)}><option value="adaptive">{t(language,"adaptive")}</option><option value="concise">{t(language,"quick")}</option><option value="detailed">{t(language,"detailed")}</option><option value="technical">{t(language,"technical")}</option><option value="focused">{t(language,"focused")}</option><option value="playful">{t(language,"playful")}</option><option value="flirty">{t(language,"flirty")}</option></select></label><button className={byokKey ? "key-btn active" : "key-btn"} onClick={() => { setKeyDraft(""); setShowKeyDraft(false); setKeyModalOpen(true); }} aria-label={t(language,"useApiKey")} title={byokKey ? "Your API key is active for this session" : t(language,"useApiKey")}><KeyRound size={15}/>{byokKey && <span>BYOK</span>}</button><button className="secondary-btn" onClick={() => { if (!busy) { setConversationId(makeId()); setMessages([{id:"welcome",role:"assistant",content:SATYAM_IDENTITY}]); setLastRequest(null); setError(null); setNotice(""); } }}>{t(language,"newChat")}</button></div>
    </div>
    {keyModalOpen && <div className="key-modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) setKeyModalOpen(false); }}><section className="key-modal" role="dialog" aria-modal="true" aria-labelledby="byok-title"><div className="key-modal-head"><div><div className="eyebrow">OPTIONAL · BRING YOUR OWN KEY</div><h2 id="byok-title">{t(language,"useApiKey")}</h2></div><button className="key-close" onClick={() => setKeyModalOpen(false)} aria-label={t(language,"close")}><X size={17}/></button></div><p>{t(language,"keyIntro")}</p><label className="key-input-label" htmlFor="byok-api-key">{t(language,"providerKey")}</label><div className="key-input-row"><input id="byok-api-key" className="key-input" type={showKeyDraft ? "text" : "password"} autoComplete="off" spellCheck="false" placeholder={byokKey ? t(language,"replaceKey") : t(language,"pasteKey")} value={keyDraft} onChange={event => setKeyDraft(event.target.value)} /><button className="key-reveal-btn" type="button" onClick={() => setShowKeyDraft(value => !value)} aria-label={showKeyDraft ? t(language,"hideKey") : t(language,"revealKey")}>{showKeyDraft ? <EyeOff size={16}/> : <Eye size={16}/>}</button></div><div className="key-security-note"><span className="status-dot green"/> {t(language,"keyStored")}</div><div className="key-modal-actions"><button className="secondary-btn" onClick={() => { setByokKey(""); setKeyDraft(""); setKeyModalOpen(false); }}>{t(language,"clearKey")}</button><button className="primary-btn" disabled={!keyDraft.trim()} onClick={() => { setByokKey(keyDraft.trim()); setKeyDraft(""); setKeyModalOpen(false); }}>{t(language,"saveKey")}</button></div></section></div>}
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
