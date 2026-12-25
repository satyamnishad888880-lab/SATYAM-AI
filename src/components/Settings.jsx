import { useEffect, useState } from "react";
import { Eye, EyeOff, KeyRound, ShieldCheck, Trash2, AudioLines, SlidersHorizontal, History, Sun, Moon, Monitor, Smartphone, Globe2, Volume2, FileText, FileSpreadsheet, Presentation, FileType, Sparkles, UserRound, Languages } from "lucide-react";
import { VOICE_PROFILES, speakText } from "../lib/voice.js";
import { BUILT_IN_SKILLS } from "../lib/skills.js";

const VIBE_OPTIONS = [
  ["adaptive", "Adaptive"], ["focused", "Clear & focused"], ["concise", "Quick & simple"],
  ["detailed", "More detailed"], ["technical", "Technical"], ["playful", "Playful banter"],
  ["flirty", "Flirty banter · when invited"]
];
const LANGUAGES = [["en","English"],["hi","हिन्दी"],["gu","ગુજરાતી"],["bn","বাংলা"]];

export default function Settings({ user, byokKey, setByokKey, responseStyle, setResponseStyle, voiceProfile, setVoiceProfile, theme, setTheme, textScale, setTextScale, haptics, setHaptics, appLanguage, setAppLanguage, onUseSkill, onHaptic }) {
  const [revealed, setRevealed] = useState(false);
  const [draft, setDraft] = useState(byokKey || "");
  useEffect(() => setDraft(byokKey || ""), [byokKey]);
  const save = () => { const value = draft.trim(); if (value) setByokKey(value); setRevealed(false); onHaptic?.(); };
  const clear = () => { setByokKey(""); setDraft(""); setRevealed(false); onHaptic?.(); };
  const previewVoice = (profile) => {
    const ok = speakText("Namaste! Main SATYAM AI hoon. Chaliye, shuru karte hain.", { voiceProfile: profile.id });
    if (!ok) window.alert("Speech preview is unavailable in this browser. Your device TTS fallback will be used in Chat when supported.");
    onHaptic?.();
  };
  return <section className="settings-page settings-v2">
    <div className="settings-account">
      <div className="settings-account-avatar"><UserRound size={25}/></div>
      <div className="settings-account-copy"><div className="eyebrow">ACCOUNT & PREFERENCES</div><h1>Settings</h1><p>{user?.email || "Signed-in account"} · SATYAM AI workspace</p></div>
      <span className="settings-account-lock"><ShieldCheck size={15}/> SECURE</span>
    </div>

    <div className="settings-section-title"><div><div className="eyebrow">DISPLAY</div><h2>Appearance</h2></div><span className="settings-section-icon"><Sun size={18}/></span></div>
    <div className="settings-card">
      <p className="settings-description">Choose how SATYAM AI looks. System follows your device preference.</p>
      <div className="settings-choice-grid">
        {[["system","System",Monitor],["dark","Dark",Moon],["light","Light",Sun]].map(([value,label,Icon])=><button key={value} className={theme===value?"settings-choice selected":"settings-choice"} onClick={()=>{setTheme(value);onHaptic?.();}}><Icon size={18}/><span>{label}</span></button>)}
      </div>
      <div className="settings-preview-row"><div><b>Text scale</b><small>Preview adjusts the app's text size.</small></div><strong style={{fontSize:`${14*textScale}px`}}>Aa</strong></div>
      <input className="settings-range" type="range" min="0.9" max="1.2" step="0.05" value={textScale} onChange={event=>setTextScale(Number(event.target.value))} aria-label="Text scale"/>
      <div className="settings-range-labels"><span>Compact</span><span>Default</span><span>Large</span></div>
    </div>

    <div className="settings-section-title"><div><div className="eyebrow">DEVICE & LOCALIZATION</div><h2>Haptics & Language</h2></div><span className="settings-section-icon"><Smartphone size={18}/></span></div>
    <div className="settings-card settings-toggle-list">
      <div className="settings-toggle-row"><div><b>Button & response haptics</b><small>Short vibration on supported devices when controls are used and a response completes.</small></div><button role="switch" aria-checked={haptics} className={haptics?"settings-switch on":"settings-switch"} onClick={()=>{setHaptics(!haptics);if(!haptics&&navigator.vibrate)navigator.vibrate(12);}}><i/></button></div>
      <div className="settings-language"><label htmlFor="app-language"><Globe2 size={16}/> APP LANGUAGE</label><select id="app-language" className="settings-select" value={appLanguage} onChange={event=>{setAppLanguage(event.target.value);onHaptic?.();}}>{LANGUAGES.map(([value,label])=><option value={value} key={value}>{label}</option>)}</select><small>Preferred language is saved on this device. Interface translation is not yet applied across every screen in this build; SATYAM continues to follow the language you use in chat.</small></div>
    </div>

    <div className="settings-section-title"><div><div className="eyebrow">SPEECH OUTPUT</div><h2>Voice Library</h2></div><span className="settings-section-icon"><AudioLines size={18}/></span></div>
    <div className="settings-card">
      <p className="settings-description">Choose a voice profile, preview its device TTS voice, and use it with “Speak latest” in Chat. The browser/device supplies the actual voice; unavailable languages fall back to the closest installed TTS voice.</p>
      <div className="voice-library">{VOICE_PROFILES.map((profile,index)=><div className={voiceProfile===profile.id?"voice-profile selected":"voice-profile"} key={profile.id}>
        <button className="voice-profile-select" onClick={()=>{setVoiceProfile(profile.id);onHaptic?.();}} aria-pressed={voiceProfile===profile.id}><span className="voice-profile-number">{String(index+1).padStart(2,"0")}</span><span className="voice-profile-copy"><b>{profile.label}</b><small>{profile.vibe}</small></span><span className="voice-profile-radio"/></button>
        <button className="voice-preview-btn" onClick={()=>previewVoice(profile)} aria-label={`Preview ${profile.label}`}><Volume2 size={15}/> Preview</button>
      </div>)}</div>
      <p className="settings-hint">Selected: {VOICE_PROFILES.find(profile=>profile.id===voiceProfile)?.label || "SATYAM Auto"}. TTS voice availability depends on your device.</p>
    </div>

    <div className="settings-section-title"><div><div className="eyebrow">PERSONALITY</div><h2>Mood / VIBE</h2></div><span className="settings-section-icon"><SlidersHorizontal size={18}/></span></div>
    <div className="settings-card">
      <p className="settings-description">This preference stays synced between Settings and the Chat header.</p>
      <label className="settings-control-label" htmlFor="settings-vibe">CURRENT MOOD</label>
      <select id="settings-vibe" className="settings-select" value={responseStyle} onChange={event=>{setResponseStyle(event.target.value);onHaptic?.();}}>{VIBE_OPTIONS.map(([value,label])=><option key={value} value={value}>{label}</option>)}</select>
      <p className="settings-hint">Flirty banter is respectful, non-explicit, and only used when you invite or reciprocate it.</p>
    </div>

    <div className="settings-section-title"><div><div className="eyebrow">BUILT-IN WORKFLOWS</div><h2>Skills</h2></div><span className="settings-section-icon"><Sparkles size={18}/></span></div>
    <div className="settings-card">
      <p className="settings-description">Choose a skill to load a structured prompt into Chat. Review or edit it before sending.</p>
      <div className="skill-grid">{BUILT_IN_SKILLS.map((skill,index)=>{const icons=[FileType,FileText,Presentation,FileSpreadsheet,Sparkles];const Icon=icons[index]||Sparkles;return <article className="skill-card" key={skill.id}><div className="skill-card-top"><span className="skill-icon"><Icon size={18}/></span><small>{skill.tag}</small></div><h3>{skill.title}</h3><p>{skill.description}</p><button className="skill-use-btn" onClick={()=>{onUseSkill(skill.prompt);onHaptic?.();}}>Use in Chat <span>→</span></button></article>;})}</div>
    </div>

    <div className="settings-section-title"><div><div className="eyebrow">PROVIDER CREDENTIAL</div><h2>🔐 API Key · BYOK</h2></div><span className="settings-section-icon"><KeyRound size={18}/></span></div>
    <div className="settings-card">
      <div className="settings-card-heading"><div><div className="eyebrow">OPTIONAL · BRING YOUR OWN KEY</div><h2>Provider API key</h2></div><span className={byokKey?"settings-status active":"settings-status"}>{byokKey?"SAVED ON DEVICE":"NOT CONFIGURED"}</span></div>
      <p className="settings-description">Leave empty to use the server's configured provider key. Your key remains in this browser's localStorage and is sent only in the X-Satyam-Provider-Key request header — never chat JSON or the application database.</p>
      <label className="key-input-label" htmlFor="settings-api-key">PROVIDER API KEY</label>
      <div className="key-input-row"><input id="settings-api-key" className="key-input" type={revealed?"text":"password"} autoComplete="off" spellCheck="false" value={revealed?draft:(byokKey?"••••••••":"")} placeholder="No API key saved" onFocus={()=>{if(!revealed)setDraft(byokKey||"");}} onChange={event=>setDraft(event.target.value)} readOnly={!revealed}/>
        <button className="key-reveal-btn" type="button" onClick={()=>{setDraft(byokKey||"");setRevealed(value=>!value);}} aria-label={revealed?"Hide API key":"Reveal or edit API key"}>{revealed?<EyeOff size={16}/>:<Eye size={16}/>}</button></div>
      <div className="key-security-note"><ShieldCheck size={14}/> Masked by default · localStorage only · request header only</div>
      <div className="settings-actions"><button className="secondary-btn" onClick={clear} disabled={!byokKey}><Trash2 size={14}/> Clear / Revoke</button><button className="primary-btn" onClick={save} disabled={!revealed||!draft.trim()}>Save key</button></div>
      <p className="settings-warning">localStorage is not a secure vault. Use HTTPS and avoid shared devices. Never paste a secret into chat. Clear / Revoke removes the locally saved key.</p>
    </div>

    <div className="settings-section-title"><div><div className="eyebrow">PRIVACY & DATA</div><h2>Data & Chat History</h2></div><span className="settings-section-icon"><History size={18}/></span></div>
    <div className="settings-card settings-info">
      <div className="settings-card-heading"><div><div className="eyebrow">CURRENT STORAGE MODE</div><h2>Chat History</h2></div><span className="settings-status">OFF · EPHEMERAL</span></div>
      <p className="settings-description">Messages and photo attachments are processed for the active request/session only and are not saved to the application database or file storage. There is no history opt-in switch today.</p>
      <div className="key-security-note"><ShieldCheck size={14}/> Supabase bearer authentication remains mandatory. BYOK key is not stored in the database.</div>
      <p className="settings-hint">Future history, if introduced, requires a separate explicit-consent flow, database migration, and review/delete controls. Nothing is enabled by this screen.</p>
    </div>
  </section>;
}
