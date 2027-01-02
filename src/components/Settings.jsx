import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft, ChevronRight, UserRound, Palette, Vibrate, Languages, SlidersHorizontal,
  KeyRound, Sparkles, AudioLines, Database, Trash2, Shield, FileText, Flag, Info,
  RefreshCw, LogOut, Eye, EyeOff, Check, Play, Pause, SkipBack, SkipForward, X,
  Volume2, Monitor, Moon, Sun, LockKeyhole, Smartphone, CircleHelp
} from "lucide-react";
import { speakText, getDeviceVoices } from "../lib/voice.js";
import { BUILT_IN_SKILLS } from "../lib/skills.js";

const APP_VERSION = "0.2.0";
const LANGUAGES = [["en","English"],["hi","हिन्दी"],["gu","ગુજરાતી"],["bn","বাংলা"]];
const MODES = [["custom","Custom"],["concise","Concise"],["formal","Formal"]];
const GROUPS = [
  { title:"APP", rows:[["appearance","Appearance",Palette],["haptics","Haptics",Vibrate],["language","App language",Languages],["advanced","Advanced",SlidersHorizontal]] },
  { title:"SATYAM", rows:[["key","Gemini API key",KeyRound],["customize","Customize",SlidersHorizontal],["skills","Skills",Sparkles],["mood","Mood",Sparkles]] },
  { title:"VOICE", rows:[["voices","Voice library",AudioLines]] },
  { title:"DATA", rows:[["data","Data controls",Database],["clear","Clear all chats",Trash2]] },
  { title:"ABOUT", rows:[["privacy","Privacy",Shield],["terms","Terms",FileText],["report","Report a problem",Flag],["version","Version",Info],["update","Check for update",RefreshCw]] }
];
const TITLES = { appearance:"Appearance",haptics:"Haptics",language:"App language",advanced:"Advanced",key:"Gemini API key",customize:"Customize",skills:"Skills",mood:"Mood",voices:"Voice library",data:"Data controls",clear:"Clear all chats",privacy:"Privacy",terms:"Terms",version:"About SATYAM AI",update:"Check for update" };
const VOICE_CHOICES = [
  {id:"auto",label:"SATYAM Auto",lang:"hi-IN",description:"Chooses a friendly installed voice for your language."},
  {id:"hindi",label:"Hindi — India",lang:"hi-IN",description:"Natural Hindi for everyday conversations."},
  {id:"hinglish",label:"Hinglish — India",lang:"en-IN",description:"Indian English for mixed Hindi and English."},
  {id:"english-india",label:"English — India",lang:"en-IN",description:"Friendly Indian English."},
  {id:"english-us",label:"English — US",lang:"en-US",description:"Clear American English."},
  {id:"english-uk",label:"English — UK",lang:"en-GB",description:"British English pronunciation."},
  {id:"gujarati",label:"Gujarati",lang:"gu-IN",description:"Gujarati language voice, if installed."},
  {id:"bengali",label:"Bengali",lang:"bn-IN",description:"Bengali language voice, if installed."}
];
const VALUE = {system:"System",dark:"Dark",light:"Light",en:"English",hi:"हिन्दी",gu:"ગુજરાતી",bn:"বাংলা",adaptive:"Adaptive",concise:"Concise",formal:"Formal"};

function Choice({value,selected,onClick,children}) {
  return <button type="button" className={selected===value?"settings-hub-choice selected":"settings-hub-choice"} onClick={()=>onClick(value)}>{children}<span>{selected===value?<Check size={17}/>:null}</span></button>;
}

export default function Settings({user,byokKey,setByokKey,responseStyle,setResponseStyle,voiceProfile,setVoiceProfile,theme,setTheme,textScale,setTextScale,haptics,setHaptics,appLanguage,setAppLanguage,flirtyEnabled=false,setFlirtyEnabled,onClearAllChats,chatCount=0,onUseSkill,onHaptic,onLogout,onKeySaved}) {
  const [page,setPage]=useState("hub");
  const [draft,setDraft]=useState(byokKey||"");
  const [revealed,setRevealed]=useState(false);
  const [instructions,setInstructions]=useState(()=>{try{return localStorage.getItem("satyam-ai-custom-instructions")||"";}catch{return "";}});
  const [mode,setMode]=useState(()=>{try{return localStorage.getItem("satyam-ai-custom-mode")||"custom";}catch{return "custom";}});
  const [updateState,setUpdateState]=useState({busy:false,message:"",url:""});
  const [logoutBusy,setLogoutBusy]=useState(false);
  const [logoutError,setLogoutError]=useState("");
  const [voiceDevices,setVoiceDevices]=useState([]);
  const [player,setPlayer]=useState({playing:false,paused:false,rate:1,offset:0,duration:0});
  const [playerText,setPlayerText]=useState("");
  const utteranceRef=useRef(null);
  const startOffsetRef=useRef(0);
  const deviceChoices=voiceDevices.filter(v=>/^(hi|en|gu|bn)/i.test(v.lang||"")).sort((a,b)=>{const rank=v=>v.lang?.toLowerCase().startsWith("hi")?0:v.lang?.toLowerCase().startsWith("en-in")?1:v.lang?.toLowerCase().startsWith("en")?2:v.lang?.toLowerCase().startsWith("gu")?3:4;return rank(a)-rank(b);}).slice(0,8).map(v=>({...v,description:`${v.lang} · ${v.vibe}`}));
  const visibleVoices=deviceChoices.length?deviceChoices:VOICE_CHOICES;
  const selectedVoice=visibleVoices.find(v=>v.id===voiceProfile)||VOICE_CHOICES[0];
  useEffect(()=>{let alive=true;getDeviceVoices().then(list=>{if(alive)setVoiceDevices(list);});return()=>{alive=false;};},[]);
  useEffect(()=>setDraft(byokKey||""),[byokKey]);
  useEffect(()=>{if(voiceProfile==="auto"&&deviceChoices.length)setVoiceProfile(deviceChoices[0].id);},[voiceDevices]);
  useEffect(()=>()=>{try{window.speechSynthesis?.cancel();}catch{}},[]);
  const go=next=>{setPage(next);onHaptic?.();};
  const back=()=>{setPage("hub");onHaptic?.();};
  const saveKey=()=>{setByokKey(draft.trim());setRevealed(false);onKeySaved?.();onHaptic?.();};
  const clearKey=()=>{if(!window.confirm("Clear the Gemini key saved on this device?"))return;setByokKey("");setDraft("");setRevealed(false);};
  const saveCustomize=()=>{try{localStorage.setItem("satyam-ai-custom-instructions",instructions);localStorage.setItem("satyam-ai-custom-mode",mode);}catch{}setResponseStyle(mode==="concise"?"concise":mode==="formal"?"formal":"adaptive");window.alert("Customize settings saved on this device.");};
  const checkUpdate=async()=>{
    setUpdateState({busy:true,message:"Checking GitHub releases…",url:""});
    try{
      const response=await fetch("https://api.github.com/repos/satyamnishad888880-lab/SATYAM-AI/releases/latest",{headers:{Accept:"application/vnd.github+json"}});
      if(response.status===404){setUpdateState({busy:false,message:"No published release found yet.",url:"https://github.com/satyamnishad888880-lab/SATYAM-AI/releases"});return;}
      if(!response.ok)throw new Error("GitHub release check failed.");
      const release=await response.json();
      const latest=String(release.tag_name||"").replace(/^v/,"");
      const current=APP_VERSION.split(".").map(Number), next=latest.split(".").map(Number);
      const newer=next.some((n,i)=>n>(current[i]||0)&&next.slice(0,i).every((v,j)=>v===(current[j]||0)));
      const asset=release.assets?.find(item=>/\.apk$/i.test(item.name));
      const url=asset?.browser_download_url||release.html_url;
      setUpdateState({busy:false,message:latest?(newer?"A newer release is available: "+release.tag_name:"You are on the latest published version."):"Latest release found.",url});
    }catch(error){setUpdateState({busy:false,message:error.message||"Could not check GitHub releases.",url:"https://github.com/satyamnishad888880-lab/SATYAM-AI/releases"});}
  };
  const startPlayer=(text,offset=0,rate=player.rate)=>{
    const synth=window.speechSynthesis;
    if(!synth||typeof SpeechSynthesisUtterance==="undefined")return;
    synth.cancel();
    const clean=String(text||"");
    const utterance=new SpeechSynthesisUtterance(clean.slice(offset));
    utterance.lang=selectedVoice.lang;utterance.rate=rate;
    const available=synth.getVoices?.()||[];
    const chosen=available.find(v=>v.lang?.toLowerCase()===selectedVoice.lang.toLowerCase())||available.find(v=>v.lang?.toLowerCase().startsWith(selectedVoice.lang.slice(0,2).toLowerCase()));
    if(chosen)utterance.voice=chosen;
    startOffsetRef.current=offset;
    utterance.onboundary=event=>setPlayer(old=>({...old,offset:offset+(event.charIndex||0)}));
    utterance.onend=()=>setPlayer(old=>({...old,playing:false,paused:false,offset:clean.length}));
    utterance.onerror=()=>setPlayer(old=>({...old,playing:false,paused:false}));
    utteranceRef.current=utterance;setPlayerText(clean);setPlayer(old=>({...old,playing:true,paused:false,offset,duration:clean.length}));
    synth.speak(utterance);
  };
  const pausePlayer=()=>{if(!window.speechSynthesis)return;if(window.speechSynthesis.paused){window.speechSynthesis.resume();setPlayer(old=>({...old,paused:false,playing:true}));}else{window.speechSynthesis.pause();setPlayer(old=>({...old,paused:true,playing:true}));}};
  const skipPlayer=seconds=>{const charsPerSecond=14*player.rate;const next=Math.max(0,Math.min(playerText.length,player.offset+Math.round(seconds*charsPerSecond)));startPlayer(playerText,next,player.rate);};
  const closePlayer=()=>{window.speechSynthesis?.cancel();setPlayer({playing:false,paused:false,rate:1,offset:0,duration:0});setPlayerText("");};
  const preview=choice=>{setVoiceProfile(choice.id);Promise.resolve(speakText("Namaste! Main SATYAM AI hoon. Aap kaise hain?",{voiceProfile:choice.id})).then(ok=>{if(!ok)window.alert("Speech is not available on this device.");});};
  const logout=async()=>{if(!onLogout||logoutBusy)return;setLogoutBusy(true);setLogoutError("");try{await onLogout();}catch(error){setLogoutError(error?.message||"Could not sign out.");}finally{setLogoutBusy(false);}};
  const rowValue=key=>({appearance:VALUE[theme]||"System",haptics:haptics?"On":"Off",language:VALUE[appLanguage]||"English",advanced:"Device",key:byokKey?"Saved":"Not set",customize:VALUE[mode]||"Custom",skills:String(BUILT_IN_SKILLS.length),mood:flirtyEnabled?"Flirty on":(VALUE[responseStyle]||"Adaptive"),voices:selectedVoice.label,data:"On this device",clear:String(chatCount)+" chats",privacy:"Read",terms:"Read",report:"GitHub",version:"v"+APP_VERSION,update:"GitHub releases"}[key]||"");
  const rowIcons=useMemo(()=>Object.fromEntries(GROUPS.flatMap(g=>g.rows)),[]);
  if(page==="hub")return <section className="settings-hub">
    <div className="settings-hub-profile"><span className="settings-hub-avatar"><UserRound size={23}/></span><div><b>{user?.user_metadata?.full_name||user?.email?.split("@")[0]||"SATYAM user"}</b><small>{user?.email||"Signed-in account"}</small></div><span className="settings-profile-lock"><LockKeyhole size={14}/></span></div>
    {GROUPS.map(group=><section className="settings-hub-group" key={group.title}><div className="settings-hub-label">{group.title}</div>{group.rows.map(([id,label,Icon])=><button className="settings-hub-row" key={id} onClick={()=>id==="update"?(go("update"),checkUpdate()):id==="report"?window.open("https://github.com/satyamnishad888880-lab/SATYAM-AI/issues/new","_blank","noopener,noreferrer"):go(id)}><span className="settings-hub-row-icon"><Icon size={17}/></span><span className="settings-hub-row-title">{label}</span><small>{rowValue(id)}</small><ChevronRight size={16}/></button>)}</section>)}
    <button className="settings-hub-signout" onClick={logout} disabled={logoutBusy}><LogOut size={17}/>{logoutBusy?"Signing out…":"Sign out"}</button>{logoutError&&<p className="settings-hub-error">{logoutError}</p>}
  </section>;

  return <section className="settings-subpage">
    <header className="settings-subpage-head"><button onClick={back} aria-label="Back to Settings"><ArrowLeft size={19}/></button><div><small>SETTINGS</small><h1>{TITLES[page]||"Settings"}</h1></div></header>
    {page==="appearance"&&<div className="settings-hub-card"><p>Choose how SATYAM AI looks on this device.</p>{[["system","System",Monitor],["dark","Dark",Moon],["light","Light",Sun]].map(([v,label,Icon])=><Choice key={v} value={v} selected={theme} onClick={setTheme}><Icon size={18}/>{label}</Choice>)}<div className="settings-preview-row"><b>Text size</b><strong style={{fontSize:14*textScale}}>Aa</strong></div><input className="settings-range" type="range" min=".9" max="1.2" step=".05" value={textScale} onChange={e=>setTextScale(Number(e.target.value))}/></div>}
    {page==="haptics"&&<div className="settings-hub-card"><p>Vibration feedback on supported devices.</p><Choice value="on" selected={haptics?"on":"off"} onClick={v=>setHaptics(v==="on")}>Haptics {haptics?"On":"Off"}</Choice></div>}
    {page==="language"&&<div className="settings-hub-card"><p>Select the app language.</p>{LANGUAGES.map(([v,label])=><Choice key={v} value={v} selected={appLanguage} onClick={setAppLanguage}>{label}</Choice>)}</div>}
    {page==="advanced"&&<div className="settings-hub-card"><p>Advanced device information</p><div className="settings-info-row"><span>Chat storage</span><b>Local to this device</b></div><div className="settings-info-row"><span>Authentication</span><b>Required</b></div><div className="settings-info-row"><span>App version</span><b>{APP_VERSION}</b></div><p className="settings-hub-note">Advanced controls that are not ready are intentionally hidden.</p></div>}
    {page==="key"&&<div className="settings-hub-card"><p>Your Gemini key is stored on this device and sent with chat requests to the SATYAM AI backend. When a saved Gemini key is present, the backend uses Google's OpenAI-compatible Gemini endpoint and the configured Gemini model. Without a saved key, the backend uses its server-side LLM_API_KEY, LLM_BASE_URL and LLM_MODEL. Never share your key.</p><label className="settings-control-label">Gemini API key</label><div className="key-input-row"><input className="key-input" type={revealed?"text":"password"} value={revealed?draft:(byokKey?"••••••••":"")} readOnly={!revealed} onFocus={()=>{if(!revealed)setDraft(byokKey||"");}} onChange={e=>setDraft(e.target.value)} placeholder="Paste your key"/><button className="key-reveal-btn" onClick={()=>{setDraft(byokKey||"");setRevealed(v=>!v);}}>{revealed?<EyeOff/>:<Eye/>}</button></div><div className="settings-hub-actions"><button className="secondary-btn" disabled={!byokKey} onClick={clearKey}>Clear key</button><button className="primary-btn" disabled={!revealed||!draft.trim()} onClick={saveKey}>Save key</button></div><a href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer">Get a Gemini API key ↗</a></div>}
    {page==="customize"&&<div className="settings-hub-card"><p>Set how SATYAM responds. Instructions are saved on this device.</p><div className="settings-hub-chips">{MODES.map(([v,label])=><button key={v} className={mode===v?"selected":""} onClick={()=>setMode(v)}>{label}{mode===v&&<Check size={14}/>}</button>)}</div><label className="settings-control-label" htmlFor="custom-instructions">Custom instructions</label><textarea id="custom-instructions" className="settings-custom-text" value={instructions} onChange={e=>setInstructions(e.target.value)} maxLength={2000} placeholder="Example: Keep answers practical, use Hinglish, and explain code step by step."/><button className="primary-btn settings-save-btn" onClick={saveCustomize}>Save</button></div>}
    {page==="skills"&&<div className="settings-hub-card"><p>Choose a skill to prepare a prompt in Chat.</p><div className="skill-grid">{BUILT_IN_SKILLS.map(skill=><article className="skill-card" key={skill.id}><h3>{skill.title}</h3><p>{skill.description}</p><button className="skill-use-btn" onClick={()=>onUseSkill?.(skill.prompt)}>Use in Chat →</button></article>)}</div></div>}
    {page==="mood"&&<div className="settings-hub-card"><p>Choose a response mood. Flirty mood is off by default.</p>{[["adaptive","Adaptive"],["focused","Clear & focused"],["concise","Quick & simple"],["detailed","More detailed"],["technical","Technical"],["playful","Playful banter"]].map(([v,label])=><Choice key={v} value={v} selected={responseStyle} onClick={setResponseStyle}>{label}</Choice>)}<div className="settings-info-row"><span>Flirty mood</span><button role="switch" aria-checked={flirtyEnabled} className={flirtyEnabled?"settings-switch on":"settings-switch"} onClick={()=>setFlirtyEnabled?.(!flirtyEnabled)}><i/></button></div><p className="settings-hub-note">Only for users who have confirmed they are 18 or older. Never explicit; disabled for under-18 users, unknown age and serious topics. Stop immediately if unwelcome.</p></div>}
    {page==="voices"&&<div className="settings-hub-card"><p>Eight curated language profiles. The device supplies the actual voice; availability depends on installed voices.</p><div className="voice-library">{visibleVoices.map((choice,index)=><article className={voiceProfile===choice.id?"voice-profile selected":"voice-profile"} key={choice.id}><button className="voice-profile-select" onClick={()=>{setVoiceProfile(choice.id);onHaptic?.();}}><span className="voice-profile-number">{String(index+1).padStart(2,"0")}</span><span className="voice-profile-copy"><b>{choice.label}</b><small>{choice.description}</small></span><span className="voice-profile-radio">{voiceProfile===choice.id?<Check size={12}/>:null}</span></button><button className="voice-preview-btn" onClick={()=>preview(choice)}><Volume2 size={14}/> Preview</button></article>)}</div><p className="settings-hub-note">{deviceChoices.length?`Showing ${visibleVoices.length} Hindi / English / regional device voices.`:"Device voice list is not available; showing language profiles that use installed system voices."}</p>{player.playing&&<div className="voice-player"><button onClick={pausePlayer} aria-label={player.paused?"Resume":"Pause"}>{player.paused?<Play size={17}/>:<Pause size={17}/>}</button><button onClick={()=>skipPlayer(-10)} aria-label="Back 10 seconds"><SkipBack size={17}/></button><button onClick={()=>skipPlayer(10)} aria-label="Forward 10 seconds"><SkipForward size={17}/></button><select value={player.rate} onChange={e=>{const rate=Number(e.target.value);setPlayer(p=>({...p,rate}));if(playerText)startPlayer(playerText,player.offset,rate);}} aria-label="Speech speed">{[.75,1,1.25,1.5,2].map(v=><option key={v} value={v}>{v}×</option>)}</select><button onClick={closePlayer} aria-label="Close player"><X size={17}/></button></div>}<button className="primary-btn settings-save-btn" onClick={()=>{const sample="Namaste! Main SATYAM AI hoon. Chaliye, shuru karte hain.";if(window.speechSynthesis)startPlayer(sample);else preview(selectedVoice);}}>Play sample</button></div>}
    {page==="data"&&<div className="settings-hub-card"><p>Chat history is saved only on this device. It is not synced to the application database or other devices.</p><div className="settings-info-row"><span>Saved chats</span><b>{chatCount}</b></div><div className="settings-info-row"><span>Storage</span><b>Device only</b></div><button className="danger-outline" disabled={!chatCount} onClick={onClearAllChats}><Trash2 size={16}/> Clear all chats</button></div>}
    {page==="clear"&&<div className="settings-hub-card"><p>Delete every chat saved on this device? This cannot be undone.</p><div className="settings-info-row"><span>Chats to delete</span><b>{chatCount}</b></div><button className="danger-outline" disabled={!chatCount} onClick={()=>{onClearAllChats?.();back();}}>Confirm clear all chats</button></div>}
    {page==="privacy"&&<div className="settings-hub-card"><h2>Privacy</h2><p>Chat history and your Gemini API key are stored in local app/browser storage on this device. Chat requests are sent to the configured SATYAM AI backend and AI provider. Do not put passwords, OTPs or other secrets in chat. Clearing app data or uninstalling may remove local history.</p><a href="https://github.com/satyamnishad888880-lab/SATYAM-AI" target="_blank" rel="noreferrer">Project and privacy information ↗</a></div>}
    {page==="terms"&&<div className="settings-hub-card"><h2>Terms</h2><p>SATYAM AI provides AI-generated assistance. Review important medical, legal, financial and safety decisions with qualified sources. Do not use the service for unlawful activity or submit information you do not have permission to share.</p><a href="https://github.com/satyamnishad888880-lab/SATYAM-AI" target="_blank" rel="noreferrer">Project repository ↗</a></div>}
    {page==="version"&&<div className="settings-hub-card"><div className="settings-info-row"><span>SATYAM AI</span><b>v{APP_VERSION}</b></div><div className="settings-info-row"><span>Platform</span><b>Android / Web</b></div><button className="secondary-btn" onClick={()=>{go("update");checkUpdate();}}>Check for update</button></div>}
    {page==="update"&&<div className="settings-hub-card"><p>Current version: v{APP_VERSION}. Check the latest published GitHub release.</p><button className="secondary-btn" onClick={checkUpdate} disabled={updateState.busy}><RefreshCw size={16}/>{updateState.busy?"Checking…":"Check again"}</button>{updateState.message&&<p className="settings-update-result">{updateState.message}</p>}{updateState.url&&<a href={updateState.url} target="_blank" rel="noreferrer">Open release / download ↗</a>}<p className="settings-hub-note">No silent install. Review the release and install manually if you choose.</p></div>}
  </section>;
}
