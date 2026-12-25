import { useEffect, useState } from "react";
import { Eye, EyeOff, KeyRound, ShieldCheck, Trash2, AudioLines, SlidersHorizontal, History } from "lucide-react";
import { VOICE_PROFILES } from "../lib/voice.js";

const VIBE_OPTIONS = [
  ["adaptive", "Adaptive · default"], ["concise", "Quick & simple"], ["detailed", "More detailed"],
  ["technical", "Technical"], ["focused", "Clear & focused"], ["playful", "Playful banter"],
  ["flirty", "Flirty banter · when invited"]
];

export default function Settings({ byokKey, setByokKey, responseStyle, setResponseStyle, voiceProfile, setVoiceProfile }) {
  const [revealed, setRevealed] = useState(false);
  const [draft, setDraft] = useState(byokKey || "");
  useEffect(() => setDraft(byokKey || ""), [byokKey]);
  const save = () => { const value = draft.trim(); if (value) setByokKey(value); setRevealed(false); };
  const clear = () => { setByokKey(""); setDraft(""); setRevealed(false); };
  return <section className="settings-page">
    <div className="eyebrow">PREFERENCES & SECURITY</div><h1>Settings</h1><p className="settings-lead">Your voice, conversation style, provider key and privacy status — all in one place.</p>
    <div className="settings-card">
      <div className="settings-card-heading"><span className="settings-icon"><AudioLines size={19}/></span><div><div className="eyebrow">SPEECH OUTPUT</div><h2>Voice selector · 7 profiles</h2></div><span className="settings-status active">DEVICE VOICE</span></div>
      <p className="settings-description">Choose how SATYAM reads replies aloud. The browser/device speech engine supplies the actual voice; availability and sound can vary by device.</p>
      <label className="settings-control-label" htmlFor="settings-voice">VOICE PROFILE</label>
      <select id="settings-voice" className="settings-select" value={voiceProfile} onChange={event => setVoiceProfile(event.target.value)}>
        {VOICE_PROFILES.map(profile => <option key={profile.id} value={profile.id}>{profile.label}</option>)}
      </select>
      <p className="settings-hint">Saved on this device. Use Chat → “Speak latest” to hear the selected profile.</p>
    </div>
    <div className="settings-card">
      <div className="settings-card-heading"><span className="settings-icon"><SlidersHorizontal size={19}/></span><div><div className="eyebrow">RESPONSE PERSONALITY</div><h2>VIBE selector</h2></div><span className="settings-status active">OPTIONAL</span></div>
      <p className="settings-description">Choose the explanation style and conversation mood. Adaptive is the default; flirty banter stays respectful and only when invited.</p>
      <label className="settings-control-label" htmlFor="settings-vibe">CURRENT VIBE</label>
      <select id="settings-vibe" className="settings-select" value={responseStyle} onChange={event => setResponseStyle(event.target.value)}>
        {VIBE_OPTIONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select>
      <p className="settings-hint">This preference is remembered locally and can also be changed from the Chat header.</p>
    </div>
    <div className="settings-card">
      <div className="settings-card-heading"><span className="settings-icon"><KeyRound size={19}/></span><div><div className="eyebrow">OPTIONAL · BRING YOUR OWN KEY</div><h2>🔐 API Key</h2></div><span className={byokKey ? "settings-status active" : "settings-status"}>{byokKey ? "SAVED ON DEVICE" : "NOT CONFIGURED"}</span></div>
      <p className="settings-description">Use your own provider key for chat requests. Leave it empty to use the server's configured key.</p>
      <label className="key-input-label" htmlFor="settings-api-key">PROVIDER API KEY</label>
      <div className="key-input-row"><input id="settings-api-key" className="key-input" type={revealed ? "text" : "password"} autoComplete="off" spellCheck="false" value={revealed ? draft : (byokKey ? "••••••••" : "")} placeholder="No API key saved" onFocus={() => { if (!revealed) setDraft(byokKey || ""); }} onChange={event => setDraft(event.target.value)} readOnly={!revealed}/>
        <button className="key-reveal-btn" type="button" onClick={() => { setDraft(byokKey || ""); setRevealed(value => !value); }} aria-label={revealed ? "Hide API key" : "Reveal or edit API key"}>{revealed ? <EyeOff size={16}/> : <Eye size={16}/>}</button></div>
      <div className="key-security-note"><ShieldCheck size={14}/> Stored only in this browser's localStorage; never saved in chat/database.</div>
      <div className="settings-actions"><button className="secondary-btn" onClick={clear} disabled={!byokKey}><Trash2 size={14}/> Clear / Revoke</button><button className="primary-btn" onClick={save} disabled={!revealed || !draft.trim()}>Save key</button></div>
      <p className="settings-warning">Security note: browser storage is not a secure vault. Anyone with access to this browser profile or a successful same-origin script injection may read the key. Use HTTPS and avoid shared devices.</p>
    </div>
    <div className="settings-card settings-info">
      <div className="settings-card-heading"><span className="settings-icon"><History size={19}/></span><div><div className="eyebrow">PRIVACY & DATA</div><h2>Chat History</h2></div><span className="settings-status">OFF · EPHEMERAL</span></div>
      <p className="settings-description">Chat History is currently OFF. Messages exist only in the active app session and are not saved to the application database. Starting a new chat or leaving the session clears the visible conversation.</p>
      <p className="settings-hint">Future opt-in note: if history is added later, it must be an explicit opt-in with clear controls to review and delete saved conversations. No history opt-in is active today.</p>
      <div className="key-security-note"><ShieldCheck size={14}/> Supabase bearer authentication remains required. Chat content is not persisted.</div>
    </div>
  </section>;
}
