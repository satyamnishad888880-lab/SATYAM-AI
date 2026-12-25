import { useEffect, useState } from "react";
import { Eye, EyeOff, KeyRound, ShieldCheck, Trash2, AudioLines, SlidersHorizontal, History, Palette, Vibrate, Languages, Play, Copy, Check } from "lucide-react";
import { VOICE_PROFILES, speakText } from "../lib/voice.js";

const VIBE_OPTIONS = [
  ["adaptive", "Adaptive · default"], ["concise", "Quick & simple"], ["detailed", "More detailed"],
  ["technical", "Technical"], ["focused", "Clear & focused"], ["playful", "Playful banter"],
  ["flirty", "Flirty banter · when invited"]
];
const SKILL_TEMPLATES = [
  { id: "research", title: "Research", detail: "Compare sources and summarize evidence.", prompt: "Research this topic carefully. Separate verified facts, uncertainty, and useful sources: " },
  { id: "coding", title: "Coding", detail: "Debug, explain, and review code.", prompt: "Act as my coding partner. Explain the issue, propose a safe fix, and include verification steps: " },
  { id: "writing", title: "Writing", detail: "Draft clear messages and documents.", prompt: "Help me write a clear, polished draft. Ask only for essential missing details: " },
  { id: "learning", title: "Learning", detail: "Teach step by step with examples.", prompt: "Teach me this step by step with a simple explanation and practical examples: " },
  { id: "planning", title: "Planning", detail: "Turn goals into practical next steps.", prompt: "Help me turn this goal into a realistic plan with milestones and risks: " }
];

function readSetting(key, fallback) {
  try { return localStorage.getItem(key) || fallback; } catch { return fallback; }
}
function writeSetting(key, value) {
  try { localStorage.setItem(key, value); } catch { /* Preference remains active for this page session. */ }
}

export default function Settings({ byokKey, setByokKey, responseStyle, setResponseStyle, voiceProfile, setVoiceProfile }) {
  const [revealed, setRevealed] = useState(false);
  const [draft, setDraft] = useState(byokKey || "");
  const [theme, setTheme] = useState(() => readSetting("satyam-ai-theme", "dark"));
  const [textScale, setTextScale] = useState(() => readSetting("satyam-ai-text-scale", "normal"));
  const [haptics, setHaptics] = useState(() => readSetting("satyam-ai-haptics", "off") === "on");
  const [language, setLanguage] = useState(() => readSetting("satyam-ai-language", "auto"));
  const [previewNotice, setPreviewNotice] = useState("");
  const [copiedSkill, setCopiedSkill] = useState("");
  useEffect(() => setDraft(byokKey || ""), [byokKey]);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.dataset.textScale = textScale;
    writeSetting("satyam-ai-theme", theme);
    writeSetting("satyam-ai-text-scale", textScale);
  }, [theme, textScale]);
  useEffect(() => writeSetting("satyam-ai-haptics", haptics ? "on" : "off"), [haptics]);
  useEffect(() => writeSetting("satyam-ai-language", language), [language]);
  const save = () => { const value = draft.trim(); if (value) setByokKey(value); setRevealed(false); };
  const clear = () => { setByokKey(""); setDraft(""); setRevealed(false); };
  const previewVoice = () => {
    const profile = VOICE_PROFILES.find(item => item.id === voiceProfile) || VOICE_PROFILES[0];
    const text = profile.lang?.startsWith("hi") ? "Namaste, main SATYAM AI hoon." : profile.lang?.startsWith("gu") ? "નમસ્તે, હું SATYAM AI છું." : "Hello, I am SATYAM AI.";
    const started = speakText(text, { voiceProfile });
    setPreviewNotice(started ? "Voice preview started. Actual voice depends on your device." : "Speech output is unavailable in this browser.");
  };
  const copySkill = async (skill) => {
    try {
      await navigator.clipboard.writeText(skill.prompt);
      setCopiedSkill(skill.id);
    } catch {
      setCopiedSkill("");
      setPreviewNotice("Clipboard access is unavailable. Open Chat and use the template text shown here: " + skill.prompt);
    }
  };
  return <section className="settings-page">
    <div className="eyebrow">PREFERENCES & SECURITY</div><h1>Settings</h1><p className="settings-lead">Personalize SATYAM AI while keeping account security and chat privacy intact.</p>
    <div className="settings-card">
      <div className="settings-card-heading"><span className="settings-icon"><Palette size={19}/></span><div><div className="eyebrow">DISPLAY</div><h2>Appearance & readability</h2></div></div>
      <div className="settings-preference-grid">
        <label className="settings-control-label">THEME<select className="settings-select" value={theme} onChange={event => setTheme(event.target.value)}><option value="dark">Dark · JARVIS</option><option value="light">Light</option><option value="system">System</option></select></label>
        <label className="settings-control-label">TEXT SIZE<select className="settings-select" value={textScale} onChange={event => setTextScale(event.target.value)}><option value="normal">Normal</option><option value="large">Large</option><option value="largest">Extra large</option></select></label>
      </div>
      <p className="settings-hint">Saved locally on this device. System theme follows your device appearance.</p>
    </div>
    <div className="settings-card">
      <div className="settings-card-heading"><span className="settings-icon"><Languages size={19}/></span><div><div className="eyebrow">DEVICE PREFERENCES</div><h2>Language & haptics</h2></div></div>
      <div className="settings-preference-grid">
        <label className="settings-control-label">VOICE INPUT LANGUAGE<select className="settings-select" value={language} onChange={event => setLanguage(event.target.value)}><option value="auto">Auto · device default</option><option value="hi-IN">Hindi</option><option value="en-IN">English (India)</option><option value="gu-IN">Gujarati</option><option value="bn-IN">Bengali</option></select></label>
        <div className="settings-toggle-row"><span><Vibrate size={16}/> Haptic feedback</span><button type="button" className={haptics ? "settings-toggle on" : "settings-toggle"} aria-pressed={haptics} onClick={() => { const next = !haptics; setHaptics(next); if (next && navigator.vibrate) navigator.vibrate(18); }}><span/></button></div>
      </div>
      <p className="settings-hint">Language is a speech-input preference. Haptics work only on supported devices and browsers.</p>
    </div>
    <div className="settings-card">
      <div className="settings-card-heading"><span className="settings-icon"><AudioLines size={19}/></span><div><div className="eyebrow">SPEECH OUTPUT</div><h2>Voice selector · 7 profiles</h2></div><span className="settings-status active">DEVICE VOICE</span></div>
      <p className="settings-description">Choose how SATYAM reads replies aloud. Browser/device speech voices vary; a matching voice is selected when available, otherwise the device default is used.</p>
      <label className="settings-control-label" htmlFor="settings-voice">VOICE PROFILE</label>
      <select id="settings-voice" className="settings-select" value={voiceProfile} onChange={event => setVoiceProfile(event.target.value)}>{VOICE_PROFILES.map(profile => <option key={profile.id} value={profile.id}>{profile.label}</option>)}</select>
      <div className="settings-actions"><button className="secondary-btn" type="button" onClick={previewVoice}><Play size={14}/> Preview voice</button></div>
      <p className="settings-hint">Saved on this device. Use Chat → “Speak latest” to hear a reply.</p>
    </div>
    <div className="settings-card">
      <div className="settings-card-heading"><span className="settings-icon"><SlidersHorizontal size={19}/></span><div><div className="eyebrow">RESPONSE PERSONALITY</div><h2>VIBE · 7 synced moods</h2></div><span className="settings-status active">SYNCED</span></div>
      <p className="settings-description">The same VIBE selection is shared between Settings and the Chat header. Adaptive is the default; flirty banter is only used when invited.</p>
      <label className="settings-control-label" htmlFor="settings-vibe">CURRENT VIBE</label>
      <select id="settings-vibe" className="settings-select" value={responseStyle} onChange={event => setResponseStyle(event.target.value)}>{VIBE_OPTIONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
      <p className="settings-hint">Saved locally on this device.</p>
    </div>
    <div className="settings-card">
      <div className="settings-card-heading"><span className="settings-icon"><SlidersHorizontal size={19}/></span><div><div className="eyebrow">QUICK START</div><h2>Skill cards & templates</h2></div></div>
      <p className="settings-description">Copy a starter prompt, then paste it into Chat and add your task.</p>
      <div className="skill-template-grid">{SKILL_TEMPLATES.map(skill => <article className="skill-template" key={skill.id}><strong>{skill.title}</strong><p>{skill.detail}</p><button type="button" className="secondary-btn" onClick={() => copySkill(skill)}>{copiedSkill === skill.id ? <Check size={13}/> : <Copy size={13}/>} {copiedSkill === skill.id ? "Copied" : "Copy template"}</button></article>)}</div>
    </div>
    <div className="settings-card">
      <div className="settings-card-heading"><span className="settings-icon"><KeyRound size={19}/></span><div><div className="eyebrow">OPTIONAL · BRING YOUR OWN KEY</div><h2>🔐 API Key</h2></div><span className={byokKey ? "settings-status active" : "settings-status"}>{byokKey ? "SAVED ON DEVICE" : "NOT CONFIGURED"}</span></div>
      <p className="settings-description">Use your own provider key for chat requests. Leave it empty to use the server's configured key.</p>
      <label className="key-input-label" htmlFor="settings-api-key">PROVIDER API KEY</label>
      <div className="key-input-row"><input id="settings-api-key" className="key-input" type={revealed ? "text" : "password"} autoComplete="off" spellCheck="false" value={revealed ? draft : (byokKey ? "••••••••" : "")} placeholder="No API key saved" onFocus={() => { if (!revealed) setDraft(byokKey || ""); }} onChange={event => setDraft(event.target.value)} readOnly={!revealed}/>
        <button className="key-reveal-btn" type="button" onClick={() => { setDraft(byokKey || ""); setRevealed(value => !value); }} aria-label={revealed ? "Hide API key" : "Reveal or edit API key"}>{revealed ? <EyeOff size={16}/> : <Eye size={16}/>}</button></div>
      <div className="key-security-note"><ShieldCheck size={14}/> Stored only in this browser's localStorage; sent only in the X-Satyam-Provider-Key header, never in chat JSON or the application database.</div>
      <div className="settings-actions"><button className="secondary-btn" onClick={clear} disabled={!byokKey}><Trash2 size={14}/> Clear / Revoke</button><button className="primary-btn" onClick={save} disabled={!revealed || !draft.trim()}>Save key</button></div>
      <p className="settings-warning">Browser storage is not a secure vault. Anyone with access to this browser profile or a successful same-origin script injection may read the key. Use HTTPS and avoid shared devices.</p>
    </div>
    <div className="settings-card settings-info">
      <div className="settings-card-heading"><span className="settings-icon"><History size={19}/></span><div><div className="eyebrow">PRIVACY & DATA</div><h2>Chat History</h2></div><span className="settings-status">OFF · EPHEMERAL</span></div>
      <p className="settings-description">Chat History is OFF. Messages exist only in the active app session and are not saved to the application database. Starting a new chat or leaving the session clears the visible conversation.</p>
      <p className="settings-hint">No history opt-in is active. Any future history feature must require explicit consent and provide review/delete controls.</p>
      <div className="key-security-note"><ShieldCheck size={14}/> Supabase bearer authentication remains required. Chat content is not persisted.</div>
    </div>
    {previewNotice && <p className="settings-hint" role="status">{previewNotice}</p>}
  </section>;
}
