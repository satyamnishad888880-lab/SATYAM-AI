import { useEffect, useState } from "react";
import { Eye, EyeOff, KeyRound, ShieldCheck, Trash2 } from "lucide-react";
export default function Settings({ byokKey, setByokKey }) {
  const [revealed, setRevealed] = useState(false);
  const [draft, setDraft] = useState(byokKey || "");
  useEffect(() => setDraft(byokKey || ""), [byokKey]);
  const save = () => { const value = draft.trim(); if (value) setByokKey(value); setRevealed(false); };
  const clear = () => { setByokKey(""); setDraft(""); setRevealed(false); };
  return <section className="settings-page">
    <div className="eyebrow">PREFERENCES & SECURITY</div><h1>Settings</h1><p className="settings-lead">Control your SATYAM AI experience and provider credentials.</p>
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
    <div className="settings-card settings-info"><div className="settings-card-heading"><span className="settings-icon"><ShieldCheck size={19}/></span><div><div className="eyebrow">PRIVACY</div><h2>Ephemeral chat</h2></div></div><p className="settings-description">Chat messages are not saved to the application database. Supabase bearer authentication remains required. The optional provider key travels only in the X-Satyam-Provider-Key request header.</p></div>
  </section>;
}