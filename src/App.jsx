import { useEffect, useState } from "react";
import AuthGate from "./components/AuthGate.jsx";
import { satyamAuth } from "./lib/auth.js";
import { Activity, Bot, ChevronRight, CircleHelp, Code2, Cpu, Globe2, LockKeyhole, Menu, MessageSquare, Settings2, ShieldCheck, Sparkles, Wifi } from "lucide-react";
import Sidebar from "./components/Sidebar.jsx";
import Chat from "./components/Chat.jsx";
import Settings from "./components/Settings.jsx";
import MemoryPanel from "./components/MemoryPanel.jsx";
import { SATYAM_IDENTITY } from "./lib/personality.js";

const agents = [
  { name:"Research Agent", desc:"Web research and source summaries", icon:Globe2, status:"Planned", tone:"cyan" },
  { name:"Coding Agent", desc:"Code help, debugging and reviews", icon:Code2, status:"Planned", tone:"violet" },
  { name:"Memory Agent", desc:"User-approved facts and project context", icon:Bot, status:"Planned", tone:"blue" },
  { name:"Action Agent", desc:"Permission-gated tools and device actions", icon:LockKeyhole, status:"Locked", tone:"amber" }
];

export default function App() {
  const [authState, setAuthState] = useState({ loading: true, session: null });
  useEffect(() => satyamAuth.onAuthStateChange(({ session }) => setAuthState({ loading: false, session })), []);
  if (authState.loading) return <div className="auth-loading"><span className="auth-spinner"/> Checking secure session…</div>;
  if (!authState.session) return <AuthGate />;
  return <Dashboard />;
}

function Dashboard() {
  const [page,setPage] = useState("Chat");
  const [byokKey, setByokKey] = useState(() => { try { return window.localStorage.getItem("satyam-ai-provider-key") || ""; } catch { return ""; } });
  useEffect(() => { try { if (byokKey) window.localStorage.setItem("satyam-ai-provider-key", byokKey); else window.localStorage.removeItem("satyam-ai-provider-key"); } catch { /* Storage may be disabled; memory key remains usable. */ } }, [byokKey]);
  const [responseStyle, setResponseStyle] = useState(() => { try { return window.localStorage.getItem("satyam-ai-response-style") || "adaptive"; } catch { return "adaptive"; } });
  const [voiceProfile, setVoiceProfile] = useState(() => { try { return window.localStorage.getItem("satyam-ai-voice-profile") || "auto"; } catch { return "auto"; } });
  useEffect(() => { try { window.localStorage.setItem("satyam-ai-response-style", responseStyle); } catch { /* Preference remains available for this app session. */ } }, [responseStyle]);
  useEffect(() => { try { window.localStorage.setItem("satyam-ai-voice-profile", voiceProfile); } catch { /* Preference remains available for this app session. */ } }, [voiceProfile]);
  const [mobileNav,setMobileNav] = useState(false);
  return <div className="app-shell">
    <Sidebar page={page} setPage={setPage} mobileNav={mobileNav} setMobileNav={setMobileNav}/>
    <main className="main-area">
      <header className="topbar">
        <button className="icon-btn mobile-menu" onClick={()=>setMobileNav(true)} aria-label="Open menu"><Menu/></button>
        <div className="breadcrumb">SATYAM AI <ChevronRight size={14}/> <span>{page}</span></div>
        <div className="top-actions"><span className="secure-label"><ShieldCheck size={14}/> PRIVATE WORKSPACE</span><div className="top-avatar">S</div></div>
      </header>
      <div className="content">
        {page==="Overview" && <Overview onNavigate={setPage}/>}
        {page==="Chat" && <Chat byokKey={byokKey} setByokKey={setByokKey} responseStyle={responseStyle} setResponseStyle={setResponseStyle} voiceProfile={voiceProfile}/>}
        {page==="Settings" && <Settings byokKey={byokKey} setByokKey={setByokKey} responseStyle={responseStyle} setResponseStyle={setResponseStyle} voiceProfile={voiceProfile} setVoiceProfile={setVoiceProfile}/>}
        {page==="Agents" && <section><div className="eyebrow">INTELLIGENCE LAYER</div><h1>Specialist agents</h1><p className="lead">One central assistant. Focused capabilities; execution remains disabled until backend integration.</p><div className="agent-grid">{agents.map(agent=><AgentCard key={agent.name} agent={agent}/>)}</div></section>}
        {page==="Memory" && <MemoryPanel/>}
      </div>
      <footer className="footer"><span>© 2026 SATYAM AI</span><span><span className="status-dot amber"/> Frontend · backend integration pending</span><span>BUILD 0.2.0</span></footer>
    </main>
  </div>;
}

function Overview({onNavigate}) {
  return <section className="overview">
    <div className="hero"><div className="hero-copy"><div className="eyebrow"><span className="status-dot green"/> PERSONAL AI SYSTEM</div>
      <h1>Good to see you.<br/><em>I'm SATYAM.</em></h1><p>“{SATYAM_IDENTITY}”</p>
      <div className="hero-buttons"><button className="primary-btn" onClick={()=>onNavigate("Chat")}><MessageSquare size={17}/> Start conversation</button><button className="secondary-btn" onClick={()=>onNavigate("Agents")}><Sparkles size={16}/> Explore agents</button></div>
    </div><div className="core-visual"><div className="orbit orbit-one"/><div className="orbit orbit-two"/><div className="core-glow"/><div className="core"><Activity size={42}/></div><div className="core-label">SATYAM CORE <span>FRONTEND READY</span></div></div><div className="hero-grid-lines"/>
    </div>
    <div className="section-title"><div><div className="eyebrow">SYSTEM OVERVIEW</div><h2>Command center</h2></div><span className="live-pill"><i/> FRONTEND</span></div>
    <div className="stats-grid">
      <Stat icon={Cpu} label="AI CORE" value="Backend pending" note="Protected API not connected"/>
      <Stat icon={Bot} label="SPECIALIST AGENTS" value="4 planned" note="Routing not active"/>
      <Stat icon={Wifi} label="VOICE INTERFACE" value="Browser ready" note="Mic permission required"/>
      <Stat icon={ShieldCheck} label="SECURITY" value="Auth required" note="Actions locked by default"/>
    </div>
    <div className="lower-grid">
      <div className="panel quick-panel"><div className="panel-head"><div><div className="eyebrow">QUICK ACCESS</div><h3>What should we do?</h3></div><Settings2 size={19}/></div>
        <button className="quick-action" onClick={()=>onNavigate("Chat")}><span className="quick-icon cyan"><MessageSquare/></span><span><b>Open assistant chat</b><small>Streaming interface</small></span><ChevronRight/></button>
        <button className="quick-action" onClick={()=>onNavigate("Agents")}><span className="quick-icon violet"><Bot/></span><span><b>View specialist agents</b><small>Research, coding, memory and actions</small></span><ChevronRight/></button>
        <button className="quick-action" onClick={()=>onNavigate("Memory")}><span className="quick-icon blue"><ShieldCheck/></span><span><b>Memory center</b><small>Review privacy controls</small></span><ChevronRight/></button>
      </div>
      <div className="panel status-panel"><div className="panel-head"><div><div className="eyebrow">SYSTEM STATUS</div><h3>Integration checks</h3></div><CircleHelp size={19}/></div>
        <div className="diagnostic"><span>Dashboard interface</span><b className="good">READY</b></div><div className="diagnostic"><span>Streaming API</span><b className="waiting">PENDING</b></div><div className="diagnostic"><span>Supabase auth</span><b className="waiting">PENDING</b></div><div className="diagnostic"><span>Device actions</span><b className="locked">LOCKED</b></div>
        <div className="status-foot"><LockKeyhole size={15}/> Backend and database not modified.</div>
      </div>
    </div>
  </section>;
}
function Stat({icon:Icon,label,value,note}) { return <div className="stat-card"><div className="stat-top"><span>{label}</span><Icon size={17}/></div><strong>{value}</strong><small>{note}</small></div>; }
function AgentCard({agent}) { const Icon=agent.icon; return <div className="agent-card"><div className={`agent-icon ${agent.tone}`}><Icon size={22}/></div><div className="agent-status">{agent.status}</div><h3>{agent.name}</h3><p>{agent.desc}</p><div className="agent-bottom"><span>CAPABILITY MODULE</span><ChevronRight size={16}/></div></div>; }
