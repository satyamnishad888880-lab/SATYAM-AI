import { useRef, useState } from "react";
import { Mic, Paperclip, Send, Square, Volume2, X } from "lucide-react";
import { createSpeechRecognition } from "../lib/voice.js";
import { readAttachment } from "../lib/files.js";

export default function Composer({ onSend, onStop, busy, onNotice }) {
  const [draft, setDraft] = useState("");
  const [listening, setListening] = useState(false);
  const [attachment, setAttachment] = useState(null);
  const fileRef = useRef(null);
  const recognitionRef = useRef(null);

  const send = () => {
    if (busy) return;
    if (!draft.trim() && !attachment) return;
    onSend(draft.trim(), attachment ? [attachment] : []);
    setDraft("");
    setAttachment(null);
    if (fileRef.current) fileRef.current.value = "";
  };
  const toggleVoice = () => {
    if (listening) { recognitionRef.current?.stop(); setListening(false); return; }
    const recognition = createSpeechRecognition({
      onText: (text) => setDraft((current) => current ? `${current} ${text}` : text),
      onState: setListening,
      onError: onNotice
    });
    if (!recognition) return;
    recognitionRef.current = recognition;
    try { recognition.start(); } catch { onNotice?.("Microphone could not start. Try again."); }
  };
  const chooseFile = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    try { setAttachment(await readAttachment(file)); }
    catch (error) { onNotice?.(error.message); event.target.value = ""; }
  };

  return <div className="composer">
    {attachment && <div className="attachment-chip"><Paperclip size={13}/><span>{attachment.name}</span><button onClick={() => { setAttachment(null); if (fileRef.current) fileRef.current.value = ""; }} aria-label="Remove attachment"><X size={13}/></button></div>}
    <textarea value={draft} onChange={(event) => setDraft(event.target.value)}
      onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); send(); } }}
      placeholder="Message SATYAM… (Shift + Enter for a new line)" aria-label="Message SATYAM"/>
    <div className="composer-actions">
      <div className="composer-tools">
        <button className={`voice-btn ${listening ? "listening" : ""}`} onClick={toggleVoice}><Mic size={16}/><span>{listening ? "Listening…" : "Voice"}</span></button>
        <button className="voice-btn" onClick={() => fileRef.current?.click()} disabled={busy}><Paperclip size={15}/><span>Attach</span></button>
        <input ref={fileRef} type="file" hidden onChange={chooseFile} accept=".txt,.md,.csv,.json,.pdf,.js,.jsx,.ts,.tsx,.py,.html,.css"/>
      </div>
      <div className="composer-right">
        {busy ? <button className="stop-btn" onClick={onStop} aria-label="Stop generation"><Square size={14}/> Stop</button> :
          <button className="send-btn" onClick={send} aria-label="Send message" disabled={!draft.trim() && !attachment}><Send size={17}/></button>}
      </div>
    </div>
  </div>;
}
