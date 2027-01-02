import { useCallback, useEffect, useRef, useState } from "react";
import AuthGate from "./components/AuthGate.jsx";
import { satyamAuth } from "./lib/auth.js";
import { Activity, Bot, ChevronRight, CircleHelp, Code2, Cpu, Globe2, LockKeyhole, Menu, MessageSquare, Settings2, ShieldCheck, Sparkles, Wifi } from "lucide-react";
import Sidebar from "./components/Sidebar.jsx";
import Chat from "./components/Chat.jsx";
import Settings from "./components/Settings.jsx";
import MemoryPanel from "./components/MemoryPanel.jsx";
import { SATYAM_IDENTITY } from "./lib/personality.js";
import { translate as t } from "./lib/i18n.js";
import "./chat-ui.css";
import { loadDeviceChats, saveDeviceChats, makeChatTitle } from "./lib/deviceChatHistory.js";

const agents = [
  { name:"Research Agent", desc:"Web research and source summaries", icon:Globe2, status:"Planned", tone:"cyan", nameKey:"researchAgent", descKey:"researchDesc" },
  { name:"Coding Agent", desc:"Code help, debugging and reviews", icon:Code2, status:"Planned", tone:"violet", nameKey:"codingAgent", descKey:"codingDesc" },
  { name:"Memory Agent", desc:"User-approved facts and project context", icon:Bot, status:"Planned", tone:"blue", nameKey:"memoryAgent", descKey:"memoryDesc" },
  { name:"Action Agent", desc:"Permission-gated tools and device actions", icon:LockKeyhole, status:"Locked", tone:"amber", nameKey:"actionAgent", descKey:"actionDesc" }
];

export default function App() {
  const [authState, setAuthState] = useState({ loading: true, session: null, recovery: false });
  const recoveryRef = useRef(false);
  useEffect(() => {
    let active = true;
    const unsubscribe = satyamAuth.onAuthStateChange(({ event, session }) => {
      if (event === "PASSWORD_RECOVERY") {
        recoveryRef.current = true;
        setAuthState({ loading: false, session: null, recovery: true });
        return;
      }
      if (event === "USER_UPDATED" && recoveryRef.current) return;
      if (event === "SIGNED_OUT") {
        recoveryRef.current = false;
        setAuthState({ loading: false, session: null, recovery: false });
        return;
      }
      if (event === "SIGNED_IN" || event === "INITIAL_SESSION") {
        recoveryRef.current = false;
        if (!session) {
          setAuthState({ loading: false, session: null, recovery: false });
          return;
        }
        setAuthState({ loading: true, session: null, recovery: false });
        Promise.resolve().then(() => satyamAuth.loadAccountData()).then(() => {
          if (active) setAuthState({ loading: false, session, recovery: false });
        }).catch(() => {
          if (active) setAuthState({ loading: false, session, recovery: false });
        });
        return;
      }
      setAuthState({ loading: false, session, recovery: false });
    });
    return () => { active = false; unsubscribe(); };
  }, []);
  if (authState.loading) return <div className="auth-loading"><span className="auth-spinner"/> {t((() => { try { return window.localStorage.getItem("satyam-ai-language") || "en"; } catch { return "en"; } })(),"authLoading")}</div>;
  if (authState.recovery || !authState.session) return <AuthGate recoveryMode={authState.recovery}/>;
  return <Dashboard user={authState.session.user} />;
}

function makeQueueId(){return globalThis.crypto?.randomUUID?.() || "queued-"+Date.now();}

function Dashboard({ user }) {
  const [page,setPage] = useState("Chat");
  const [chats,setChats] = useState(() => loadDeviceChats(user?.id));
  const [activeChatId,setActiveChatId] = useState(() => loadDeviceChats(user?.id)[0]?.id || null);
  const [flirtyEnabled,setFlirtyEnabled] = useState(() => { try { return window.localStorage.getItem("satyam-ai-flirty-enabled") === "true"; } catch { return false; } });
  useEffect(() => { saveDeviceChats(user?.id, chats); }, [user?.id, chats]);
  useEffect(() => { try { window.localStorage.setItem("satyam-ai-flirty-enabled", String(flirtyEnabled)); } catch {} }, [flirtyEnabled]);
  const activeChat = chats.find(chat => chat.id === activeChatId) || null;
  const createChat = () => { const chat = { id: makeQueueId(), title: "New chat", pinned: false, updatedAt: Date.now(), messages: [] }; setChats(current => [chat, ...current]); setActiveChatId(chat.id); setSearchQuery(""); setPage("Chat"); setMobileNav(false); };
  const updateChat = useCallback((id, messages) => { setChats(current => { const existing = current.find(chat => chat.id === id); const updated = { id, title: existing?.title && existing.title !== "New chat" ? existing.title : makeChatTitle(messages), pinned: Boolean(existing?.pinned), updatedAt: Date.now(), messages }; return existing ? current.map(chat => chat.id === id ? updated : chat) : [updated, ...current]; }); setActiveChatId(id); }, []);
  const renameChat = id => { const chat = chats.find(item => item.id === id); const title = window.prompt("Rename chat", chat?.title || ""); if (title?.trim()) setChats(current => current.map(item => item.id === id ? { ...item, title: title.trim().slice(0, 120), updatedAt: Date.now() } : item)); };
  const deleteChat = id => { const chat = chats.find(item => item.id === id); if (!chat || !window.confirm(`Delete “${chat.title}” from this device? This cannot be undone.`)) return; setChats(current => current.filter(item => item.id !== id)); if (activeChatId === id) setActiveChatId(null); };
  const togglePinChat = id => setChats(current => current.map(item => item.id === id ? { ...item, pinned: !item.pinned, updatedAt: Date.now() } : item));
  const clearAllChats = () => { if (!chats.length || !window.confirm("Clear all chats saved on this device? This cannot be undone.")) return; setChats([]); setActiveChatId(null); };
  const [byokKey, setByokKey] = useState(() => { try { return window.localStorage.getItem("satyam-ai-provider-key") || ""; } catch { return ""; } });
  useEffect(() => { try { if (byokKey) window.localStorage.setItem("satyam-ai-provider-key", byokKey); else window.localStorage.removeItem("satyam-ai-provider-key"); } catch { /* Storage may be disabled; memory key remains usable. */ } }, [byokKey]);
  const [responseStyle, setResponseStyle] = useState(() => { try { return window.localStorage.getItem("satyam-ai-response-style") || "adaptive"; } catch { return "adaptive"; } });
  const [voiceProfile, setVoiceProfile] = useState(() => { try { return window.localStorage.getItem("satyam-ai-voice-profile") || "auto"; } catch { return "auto"; } });
  const [theme, setTheme] = useState(() => { try { return window.localStorage.getItem("satyam-ai-theme") || "system"; } catch { return "system"; } });
  const [textScale, setTextScale] = useState(() => { try { return Number(window.localStorage.getItem("satyam-ai-text-scale") || 1); } catch { return 1; } });
  const [haptics, setHaptics] = useState(() => { try { return window.localStorage.getItem("satyam-ai-haptics") !== "false"; } catch { return true; } });
  const [appLanguage, setAppLanguage] = useState(() => { try { return window.localStorage.getItem("satyam-ai-language") || "en"; } catch { return "en"; } });
  const [pendingSkill, setPendingSkill] = useState("");
  const [queuedMessage, setQueuedMessage] = useState(null);
  const [chatResetToken, setChatResetToken] = useState(0);
  const [searchQuery, setSearchQuery] = useState("");
  const queueForKey = (payload) => { setQueuedMessage({ ...payload, id: makeQueueId() }); setPage("Settings"); };
  useEffect(() => { try { window.localStorage.setItem("satyam-ai-theme", theme); } catch {} }, [theme]);
  useEffect(() => { try { window.localStorage.setItem("satyam-ai-text-scale", String(textScale)); } catch {} }, [textScale]);
  useEffect(() => { try { window.localStorage.setItem("satyam-ai-haptics", String(haptics)); } catch {} }, [haptics]);
  useEffect(() => { try { window.localStorage.setItem("satyam-ai-language", appLanguage); } catch {} }, [appLanguage]);
  useEffect(() => {
    const root = document.documentElement;
    const media = window.matchMedia?.("(prefers-color-scheme: dark)");
    const applyTheme = () => {
      root.dataset.theme = theme === "system" ? (media?.matches ? "dark" : "light") : theme;
    };
    applyTheme();
    media?.addEventListener?.("change", applyTheme);
    root.style.fontSize = `${16 * textScale}px`;
    document.body.style.zoom = String(textScale);
    return () => media?.removeEventListener?.("change", applyTheme);
  }, [theme, textScale]);
  const triggerHaptic = () => { if (haptics && typeof navigator !== "undefined" && navigator.vibrate) navigator.vibrate(12); };
  const useSkill = (prompt) => { setPendingSkill(prompt); setPage("Chat"); };

  useEffect(() => { try { window.localStorage.setItem("satyam-ai-response-style", responseStyle); } catch { /* Preference remains available for this app session. */ } }, [responseStyle]);
  useEffect(() => { try { window.localStorage.setItem("satyam-ai-voice-profile", voiceProfile); } catch { /* Preference remains available for this app session. */ } }, [voiceProfile]);
  const [mobileNav,setMobileNav] = useState(false);
  return <div className="app-shell">
    <Sidebar page={page} setPage={setPage} mobileNav={mobileNav} setMobileNav={setMobileNav} language={appLanguage} user={user} chats={chats} activeChatId={activeChatId} onNewChat={createChat} onSelectChat={id=>{setActiveChatId(id);setPage("Chat");setMobileNav(false);}} onRenameChat={renameChat} onDeleteChat={deleteChat} onTogglePin={togglePinChat} onSearch={setSearchQuery}/>
    <main className="main-area">
      <header className="topbar">
        <button className="icon-btn mobile-menu" onClick={()=>setMobileNav(true)} aria-label="Open menu"><Menu/></button>
        <div className="breadcrumb">SATYAM AI <ChevronRight size={14}/> <span>{t(appLanguage,page.toLowerCase())}</span></div>
        <div className="top-actions"><span className="secure-label"><ShieldCheck size={14}/> {t(appLanguage,"privateWorkspace")}</span><div className="top-avatar">S</div></div>
      </header>
      <div className="content">
        {page==="Overview" && <Overview onNavigate={setPage} language={appLanguage}/>}
        {page==="Chat" && <Chat key={activeChatId || "new-chat"} activeChat={activeChat} onChatUpdate={updateChat} onDeleteMessage={(messageId)=>updateChat(activeChatId, (activeChat?.messages || []).filter(message=>message.id!==messageId))} flirtyEnabled={flirtyEnabled} byokKey={byokKey} onOpenMenu={()=>setMobileNav(true)} responseStyle={responseStyle} setResponseStyle={setResponseStyle} voiceProfile={voiceProfile} initialDraft={pendingSkill} onInitialDraftConsumed={()=>setPendingSkill("")} haptics={haptics} language={appLanguage} onOpenSettings={()=>setPage("Settings")} onNeedKey={queueForKey} queuedMessage={queuedMessage} onQueuedMessageConsumed={()=>setQueuedMessage(null)} resetToken={chatResetToken} searchQuery={searchQuery}/> }
        {page==="Settings" && <Settings user={user} byokKey={byokKey} setByokKey={setByokKey} responseStyle={responseStyle} setResponseStyle={setResponseStyle} voiceProfile={voiceProfile} setVoiceProfile={setVoiceProfile} theme={theme} setTheme={setTheme} textScale={textScale} setTextScale={setTextScale} haptics={haptics} setHaptics={setHaptics} appLanguage={appLanguage} setAppLanguage={setAppLanguage} flirtyEnabled={flirtyEnabled} setFlirtyEnabled={setFlirtyEnabled} onClearAllChats={clearAllChats} chatCount={chats.length} onUseSkill={useSkill} onHaptic={triggerHaptic} onLogout={() => satyamAuth.logout()} onKeySaved={()=>setPage("Chat")}/>}
        {page==="Agents" && <section><div className="eyebrow">{t(appLanguage,"intelligenceLayer")}</div><h1>{t(appLanguage,"specialistTitle")}</h1><p className="lead">{t(appLanguage,"specialistLead")}</p><div className="agent-grid">{agents.map(agent=><AgentCard key={t(appLanguage,agent.nameKey)} agent={agent} language={appLanguage}/>)}</div></section>}
        {page==="Memory" && <MemoryPanel language={appLanguage}/>}
      </div>
      <footer className="footer"><span>© 2026 SATYAM AI</span><span><span className="status-dot amber"/> Frontend · backend integration pending</span><span>BUILD 0.2.0</span></footer>
    </main>
  </div>;
}

function Overview({onNavigate,language="en"}) {
  return <section className="overview">
    <div className="hero"><div className="hero-copy"><div className="eyebrow"><span className="status-dot green"/> {t(language,"personalAi")}</div>
      <h1>{t(language,"greeting")}<br/><em>{t(language,"imSatyam")}</em></h1><p>“{SATYAM_IDENTITY}”</p>
      <div className="hero-buttons"><button className="primary-btn" onClick={()=>onNavigate("Chat")}><MessageSquare size={17}/> {t(language,"startConversation")}</button><button className="secondary-btn" onClick={()=>onNavigate("Agents")}><Sparkles size={16}/> {t(language,"exploreAgents")}</button></div>
    </div><div className="core-visual"><div className="orbit orbit-one"/><div className="orbit orbit-two"/><div className="core-glow"/><div className="core"><Activity size={42}/></div><div className="core-label">SATYAM CORE <span>{t(language,"coreReady")}</span></div></div><div className="hero-grid-lines"/>
    </div>
    <div className="section-title"><div><div className="eyebrow">{t(language,"systemOverview")}</div><h2>{t(language,"commandCenter")}</h2></div><span className="live-pill"><i/>{t(language,"frontend")}</span></div>
    <div className="stats-grid">
      <Stat icon={Cpu} label={t(language,"aiCore")} value={t(language,"backendPending")} note={t(language,"protectedApi")}/>
      <Stat icon={Bot} label={t(language,"specialistAgents")} value={t(language,"fourPlanned")} note={t(language,"routingInactive")}/>
      <Stat icon={Wifi} label={t(language,"voiceInterface")} value={t(language,"browserReady")} note={t(language,"micPermission")}/>
      <Stat icon={ShieldCheck} label={t(language,"security")} value={t(language,"authRequired")} note={t(language,"actionsLocked")}/>
    </div>
    <div className="lower-grid">
      <div className="panel quick-panel"><div className="panel-head"><div><div className="eyebrow">{t(language,"quickAccess")}</div><h3>{t(language,"whatDo")}</h3></div><Settings2 size={19}/></div>
        <button className="quick-action" onClick={()=>onNavigate("Chat")}><span className="quick-icon cyan"><MessageSquare/></span><span><b>{t(language,"openChat")}</b><small>{t(language,"streamingInterface")}</small></span><ChevronRight/></button>
        <button className="quick-action" onClick={()=>onNavigate("Agents")}><span className="quick-icon violet"><Bot/></span><span><b>{t(language,"viewAgents")}</b><small>{t(language,"agentSummary")}</small></span><ChevronRight/></button>
        <button className="quick-action" onClick={()=>onNavigate("Memory")}><span className="quick-icon blue"><ShieldCheck/></span><span><b>{t(language,"memoryCenter")}</b><small>{t(language,"reviewPrivacy")}</small></span><ChevronRight/></button>
      </div>
      <div className="panel status-panel"><div className="panel-head"><div><div className="eyebrow">{t(language,"systemStatus")}</div><h3>{t(language,"integrationChecks")}</h3></div><CircleHelp size={19}/></div>
        <div className="diagnostic"><span>{t(language,"dashboardInterface")}</span><b className="good">{t(language,"ready")}</b></div><div className="diagnostic"><span>{t(language,"streamingApi")}</span><b className="waiting">{t(language,"pending")}</b></div><div className="diagnostic"><span>{t(language,"supabaseAuth")}</span><b className="waiting">{t(language,"pending")}</b></div><div className="diagnostic"><span>{t(language,"deviceActions")}</span><b className="locked">{t(language,"locked")}</b></div>
        <div className="status-foot"><LockKeyhole size={15}/> {t(language,"backendUnchanged")}</div>
      </div>
    </div>
  </section>;
}
function Stat({icon:Icon,label,value,note}) { return <div className="stat-card"><div className="stat-top"><span>{label}</span><Icon size={17}/></div><strong>{value}</strong><small>{note}</small></div>; }
function AgentCard({agent,language="en"}) { const Icon=agent.icon; return <div className="agent-card"><div className={`agent-icon ${agent.tone}`}><Icon size={22}/></div><div className="agent-status">{t(language,agent.status.toLowerCase())}</div><h3>{t(language,agent.nameKey)}</h3><p>{t(language,agent.descKey)}</p><div className="agent-bottom"><span>{t(language,"capability")}</span><ChevronRight size={16}/></div></div>; }