import { useEffect, useState } from "react";
import { Eye, EyeOff, KeyRound, ShieldCheck, Trash2, AudioLines, SlidersHorizontal, History, Sun, Moon, Monitor, Smartphone, Globe2, Volume2, FileText, FileSpreadsheet, Presentation, FileType, Sparkles, UserRound, Languages, LogOut } from "lucide-react";
import { VOICE_PROFILES, speakText, getDeviceVoices } from "../lib/voice.js";
import { BUILT_IN_SKILLS } from "../lib/skills.js";
import { translate as t } from "../lib/i18n.js";

const VIBE_OPTIONS = [
  ["adaptive", "Adaptive"], ["focused", "Clear & focused"], ["concise", "Quick & simple"],
  ["detailed", "More detailed"], ["technical", "Technical"], ["playful", "Playful banter"]
];
const LANGUAGES = [["en","English"],["hi","हिन्दी"],["gu","ગુજરાતી"],["bn","বাংলা"]];

export default function Settings({ user, byokKey, setByokKey, responseStyle, setResponseStyle, voiceProfile, setVoiceProfile, theme, setTheme, textScale, setTextScale, haptics, setHaptics, appLanguage, setAppLanguage, flirtyEnabled=false, setFlirtyEnabled, onClearAllChats, chatCount=0, onUseSkill, onHaptic, onLogout, onKeySaved }) {
  const [revealed, setRevealed] = useState(false);
  const [draft, setDraft] = useState(byokKey || "");
  const [logoutBusy, setLogoutBusy] = useState(false);
  const [logoutError, setLogoutError] = useState("");
  const [deviceVoices, setDeviceVoices] = useState([]);
  useEffect(() => { let active=true; getDeviceVoices().then(items=>{if(active)setDeviceVoices(items);}); return ()=>{active=false;}; }, []);
  useEffect(() => setDraft(byokKey || ""), [byokKey]);
  const save = () => { const value = draft.trim(); if (value) { setByokKey(value); onKeySaved?.(); } setRevealed(false); onHaptic?.(); };
  const clear = () => { setByokKey(""); setDraft(""); setRevealed(false); onHaptic?.(); };
  const previewVoice = (profile) => {
    const ok = speakText("Namaste! Main SATYAM AI hoon. Chaliye, shuru karte hain.", { voiceProfile: profile.id });
    if (!ok) window.alert(t(appLanguage,"voiceUnavailable"));
    onHaptic?.();
  };
  const logout = async () => {
    if (!onLogout || logoutBusy) return;
    setLogoutBusy(true); setLogoutError("");
    try { await onLogout(); } catch (error) { setLogoutError(error?.message || "Could not sign out. Please try again."); }
    finally { setLogoutBusy(false); }
  };
  return <section className="settings-page settings-v2">
    <div className="settings-account">
      <div className="settings-account-avatar"><UserRound size={25}/></div>
      <div className="settings-account-copy"><div className="eyebrow">{t(appLanguage,"account")}</div><h1>{t(appLanguage,"settingsTitle")}</h1><p>{user?.email || t(appLanguage,"signedWorkspace")} · SATYAM AI workspace</p></div>
      <button className="secondary-btn settings-logout" onClick={logout} disabled={logoutBusy}><LogOut size={14}/>{logoutBusy ? "Signing out…" : "Sign out"}</button>
    </div>
    {logoutError && <div className="auth-alert" role="alert">{logoutError}</div>}

    <div className="settings-section-title settings-provider-title"><div><div className="eyebrow">PROVIDER CREDENTIAL</div><h2>Gemini API key</h2></div><span className="settings-section-icon"><KeyRound size={18}/></span></div>
    <div className="settings-card">
      <div className="settings-card-heading"><div><div className="eyebrow">{t(appLanguage,"optionalKey")}</div><h2>{t(appLanguage,"providerApi")}</h2></div><span className={byokKey?"settings-status active":"settings-status"}>{byokKey ? t(appLanguage,"savedDevice") : t(appLanguage,"notConfigured")}</span></div>
      <p className="settings-description">Your key is stored on this device and sent only in the provider header for your chat requests. Do not share it.</p>
      <label className="key-input-label" htmlFor="settings-api-key">Gemini API key</label>
      <div className="key-input-row"><input id="settings-api-key" className="key-input" type={revealed?"text":"password"} autoComplete="off" spellCheck="false" value={revealed?draft:(byokKey?"••••••••":"")} placeholder={t(appLanguage,"noKey")} onFocus={()=>{if(!revealed)setDraft(byokKey||"");}} onChange={event=>setDraft(event.target.value)} readOnly={!revealed}/>
        <button className="key-reveal-btn" type="button" onClick={()=>{setDraft(byokKey||"");setRevealed(value=>!value);}} aria-label={revealed?t(appLanguage,"hideKey"):t(appLanguage,"revealKey")}>{revealed?<EyeOff size={16}/>:<Eye size={16}/>}</button></div>
      <div className="key-security-note"><ShieldCheck size={14}/> {t(appLanguage,"masked")}</div>
      <div className="settings-actions"><button className="secondary-btn" onClick={clear} disabled={!byokKey}><Trash2 size={14}/> {t(appLanguage,"clearRevoke")}</button><button className="primary-btn" onClick={save} disabled={!revealed||!draft.trim()}>{t(appLanguage,"saveKey")}</button></div>
      <p className="settings-warning">{t(appLanguage,"storageWarning")}</p><a className="grok-get-key" href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer">Get a Gemini API key ↗</a>
    </div>

    <div className="settings-section-title"><div><div className="eyebrow">{t(appLanguage,"display")}</div><h2>{t(appLanguage,"appearance")}</h2></div><span className="settings-section-icon"><Sun size={18}/></span></div>
    <div className="settings-card">
      <p className="settings-description">{t(appLanguage,"appearanceDesc")}</p>
      <div className="settings-choice-grid">
        {[[ "system",t(appLanguage,"system"),Monitor],["dark",t(appLanguage,"dark"),Moon],["light",t(appLanguage,"light"),Sun]].map(([value,label,Icon])=><button key={value} className={theme===value?"settings-choice selected":"settings-choice"} onClick={()=>{setTheme(value);onHaptic?.();}}><Icon size={18}/><span>{label}</span></button>)}
      </div>
      <div className="settings-preview-row"><div><b>{t(appLanguage,"textScale")}</b><small>{t(appLanguage,"textScaleDesc")}</small></div><strong style={{fontSize:`${14*textScale}px`}}>Aa</strong></div>
      <input className="settings-range" type="range" min="0.9" max="1.2" step="0.05" value={textScale} onChange={event=>setTextScale(Number(event.target.value))} aria-label={t(appLanguage,"textScale")}/>
      <div className="settings-range-labels"><span>{t(appLanguage,"compact")}</span><span>{t(appLanguage,"defaultSize")}</span><span>{t(appLanguage,"large")}</span></div>
    </div>

    <div className="settings-section-title"><div><div className="eyebrow">{t(appLanguage,"deviceLocalization")}</div><h2>{t(appLanguage,"hapticsLanguage")}</h2></div><span className="settings-section-icon"><Smartphone size={18}/></span></div>
    <div className="settings-card settings-toggle-list">
      <div className="settings-toggle-row"><div><b>{t(appLanguage,"haptics")}</b><small>{t(appLanguage,"hapticsDesc")}</small></div><button role="switch" aria-checked={haptics} className={haptics?"settings-switch on":"settings-switch"} onClick={()=>{setHaptics(!haptics);if(!haptics&&navigator.vibrate)navigator.vibrate(12);}}><i/></button></div>
      <div className="settings-language"><label htmlFor="app-language"><Globe2 size={16}/> {t(appLanguage,"appLanguage")}</label><select id="app-language" className="settings-select" value={appLanguage} onChange={event=>{setAppLanguage(event.target.value);onHaptic?.();}}>{LANGUAGES.map(([value,label])=><option value={value} key={value}>{label}</option>)}</select><small>{t(appLanguage,"languageSaved")}</small></div>
    </div>

    <div className="settings-section-title"><div><div className="eyebrow">{t(appLanguage,"voiceOutput")}</div><h2>{t(appLanguage,"voiceLibrary")}</h2></div><span className="settings-section-icon"><AudioLines size={18}/></span></div>
    <div className="settings-card">
      <p className="settings-description">{t(appLanguage,"voiceDesc")}</p>
      <div className="voice-library">{(deviceVoices.length?deviceVoices:VOICE_PROFILES).map((profile,index)=><div className={voiceProfile===profile.id?"voice-profile selected":"voice-profile"} key={profile.id}>
        <button className="voice-profile-select" onClick={()=>{setVoiceProfile(profile.id);onHaptic?.();}} aria-pressed={voiceProfile===profile.id}><span className="voice-profile-number">{String(index+1).padStart(2,"0")}</span><span className="voice-profile-copy"><b>{profile.label}</b><small>{profile.vibe}</small></span><span className="voice-profile-radio"/></button>
        <button className="voice-preview-btn" onClick={()=>previewVoice(profile)} aria-label={`Preview ${profile.label}`}><Volume2 size={15}/> {t(appLanguage,"preview")}</button>
      </div>)}</div>
      <p className="settings-hint">{t(appLanguage,"selected")}: {[...deviceVoices,...VOICE_PROFILES].find(profile=>profile.id===voiceProfile)?.label || "Device default"}. Voice options come from this device.</p>
    </div>

    <div className="settings-section-title"><div><div className="eyebrow">{t(appLanguage,"personality")}</div><h2>{t(appLanguage,"moodVibe")}</h2></div><span className="settings-section-icon"><SlidersHorizontal size={18}/></span></div>
    <div className="settings-card">
      <p className="settings-description">{t(appLanguage,"vibeSync")}</p>
      <label className="settings-control-label" htmlFor="settings-vibe">{t(appLanguage,"currentMood")}</label>
      <select id="settings-vibe" className="settings-select" value={responseStyle} onChange={event=>{setResponseStyle(event.target.value);onHaptic?.();}}>{VIBE_OPTIONS.map(([value,label])=><option key={value} value={value}>{label}</option>)}</select>
      <p className="settings-hint">{t(appLanguage,"flirtyNote")}</p>
      <div className="settings-toggle-row flirty-toggle-row"><div><b>Flirty mood</b><small>Sweet, playful and respectful. Off by default; only for adults who are comfortable with it. Never used in serious conversations.</small></div><button role="switch" aria-checked={flirtyEnabled} className={flirtyEnabled?"settings-switch on":"settings-switch"} onClick={()=>{setFlirtyEnabled?.(!flirtyEnabled);onHaptic?.();}} aria-label="Enable flirty mood"><i/></button></div>
    </div>

    <div className="settings-section-title"><div><div className="eyebrow">{t(appLanguage,"workflows")}</div><h2>{t(appLanguage,"skills")}</h2></div><span className="settings-section-icon"><Sparkles size={18}/></span></div>
    <div className="settings-card">
      <p className="settings-description">{t(appLanguage,"skillsDesc")}</p>
      <div className="skill-grid">{BUILT_IN_SKILLS.map((skill,index)=>{const icons=[FileType,FileText,Presentation,FileSpreadsheet,Sparkles];const Icon=icons[index]||Sparkles;return <article className="skill-card" key={skill.id}><div className="skill-card-top"><span className="skill-icon"><Icon size={18}/></span><small>{skill.tag}</small></div><h3>{skill.title}</h3><p>{skill.description}</p><button className="skill-use-btn" onClick={()=>{onUseSkill(skill.prompt);onHaptic?.();}}>{t(appLanguage,"useInChat")} <span>→</span></button></article>;})}</div>
    </div>

    <div className="settings-section-title"><div><div className="eyebrow">{t(appLanguage,"privacyData")}</div><h2>{t(appLanguage,"dataHistory")}</h2></div><span className="settings-section-icon"><History size={18}/></span></div>
    <div className="settings-card settings-info">
      <div className="settings-card-heading"><div><div className="eyebrow">{t(appLanguage,"storageMode")}</div><h2>{t(appLanguage,"chatHistory")}</h2></div><span className="settings-status active">ON-DEVICE ONLY</span></div>
      <p className="settings-description">Your conversations are saved in this app on this device only. They are not uploaded to the application database or synced to another device. Clearing app data or uninstalling may remove them.</p>
      <div className="key-security-note"><ShieldCheck size={14}/> {t(appLanguage,"bearerNote")}</div>
      <p className="settings-hint">Saved chats are local to this device and are not synced to the application database. {chatCount} chat(s) saved here.</p>
      <div className="settings-actions settings-history-actions"><button className="secondary-btn" onClick={onClearAllChats} disabled={!chatCount}><Trash2 size={14}/> Clear all chats</button></div>
    </div>
  </section>;
}