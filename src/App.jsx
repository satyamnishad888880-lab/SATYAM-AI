import { useEffect, useRef, useState } from "react";
import {
  Activity, AudioLines, Bot, BrainCircuit, ChevronRight, CircleHelp,
  Code2, Command, Cpu, Globe2, LayoutDashboard, LockKeyhole, Menu,
  Mic, MicOff, MessageSquare, Plus, Radio, Search, Send, Settings2,
  ShieldCheck, Sparkles, Volume2, Wifi, X
} from "lucide-react";

const initialMessages = [
  { role: "assistant", content: "Namaste! Main SATYAM hoon, ek AI assistant. Mujhe Satyam Nishad ne banaya hai. Aaj main aapki kya madad kar sakta hoon?" }
];

const agents = [
  { name: "Research Agent", desc: "Web research and source summaries", icon: Globe2, status: "Standby", tone: "cyan" },
  { name: "Coding Agent", desc: "Code help, debugging and reviews", icon: Code2, status: "Standby", tone: "violet" },
  { name: "Memory Agent", desc: "User-approved facts and project context", icon: BrainCircuit, status: "Standby", tone: "blue" },
  { name: "Action Agent", desc: "Permission-gated tools and device actions", icon: Command, status: "Locked", tone: "amber" }
];

function App() {
  const [page, setPage] = useState("Overview");
  const [messages, setMessages] = useState(initialMessages);
  const [draft, setDraft] = useState("");
  const [listening, setListening] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [mobileNav, setMobileNav] = useState(false);
  const [notice, setNotice] = useState("Interface preview · AI backend not connected");
  const recognitionRef = useRef(null);
  const bottomRef = useRef(null);

  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: "smooth" }); }, [messages]);

  const sendMessage = (value = draft) => {
    const text = value.trim();
    if (!text) return;
    setMessages(prev => [...prev, { role: "user", content: text },
      { role: "assistant", content: "Message interface ready hai. Live AI response ke liye is dashboard ko existing Python backend se connect karna baaki hai." }]);
    setDraft("");
    setPage("Chat");
  };

  const toggleVoice = () => {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }
    if (!SpeechRecognition) {
      setNotice("Is browser mein speech recognition supported nahi hai. Chrome Android try karein.");
      return;
    }
    const recognition = new SpeechRecognition();
    recognition.lang = "hi-IN";
    recognition.interimResults = false;
    recognition.onresult = event => {
      const transcript = event.results?.[0]?.[0]?.transcript || "";
      setDraft(transcript);
      setListening(false);
    };
    recognition.onerror = () => { setListening(false); setNotice("Voice input unavailable. Mic permission check karein."); };
    recognition.onend = () => setListening(false);
    recognitionRef.current = recognition;
    recognition.start();
    setListening(true);
    setNotice("Listening… boliye.");
  };

  const speakLast = () => {
    const last = [...messages].reverse().find(m => m.role === "assistant");
    if (!last || !("speechSynthesis" in window)) {
      setNotice("Speech output is not supported in this browser.");
      return;
    }
    if (speaking) {
      window.speechSynthesis.cancel();
      setSpeaking(false);
      return;
    }
    const utterance = new SpeechSynthesisUtterance(last.content);
    utterance.lang = "hi-IN";
    utterance.onend = () => setSpeaking(false);
    utterance.onerror = () => setSpeaking(false);
    setSpeaking(true);
    window.speechSynthesis.speak(utterance);
  };

  const nav = [
    { label: "Overview", icon: LayoutDashboard },
    { label: "Chat", icon: MessageSquare },
    { label: "Agents", icon: Bot },
    { label: "Memory", icon: BrainCircuit }
  ];

  return (
    <div className="app-shell">
      <aside className={`sidebar ${mobileNav ? "open" : ""}`}>
        <div className="brand">
          <div className="brand-mark"><AudioLines size={22}/></div>
          <div><strong>SATYAM<span> AI</span></strong><small>PERSONAL INTELLIGENCE</small></div>
          <button className="icon-btn close-nav" onClick={() => setMobileNav(false)} aria-label="Close menu"><X/></button>
        </div>
        <div className="workspace-label">WORKSPACE</div>
        <nav>{nav.map(item => {
          const Icon = item.icon;
          return <button key={item.label} className={`nav-item ${page === item.label ? "active" : ""}`}
            onClick={() => { setPage(item.label); setMobileNav(false); }}>
            <Icon size={18}/><span>{item.label}</span>{page === item.label && <i/>}
          </button>;
        })}</nav>
        <div className="side-divider"/>
        <div className="workspace-label">SYSTEM</div>
        <div className="system-row"><span className="status-dot green"/> Interface online</div>
        <div className="system-row"><LockKeyhole size={14}/> Actions permission-locked</div>
        <div className="sidebar-bottom">
          <div className="creator-avatar">SN</div>
          <div className="creator-copy"><strong>Created by</strong><span>Satyam Nishad</span></div>
          <Settings2 size={17} className="muted-icon"/>
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <button className="icon-btn mobile-menu" onClick={() => setMobileNav(true)} aria-label="Open menu"><Menu/></button>
          <div className="breadcrumb">SATYAM AI <ChevronRight size={14}/> <span>{page}</span></div>
          <div className="top-actions"><span className="secure-label"><ShieldCheck size={14}/> PRIVATE WORKSPACE</span><div className="top-avatar">S</div></div>
        </header>

        <div className="content">
          {page === "Overview" && <Overview onNavigate={setPage} onSend={sendMessage} />}
          {page === "Chat" && <section className="chat-panel">
            <div className="section-heading"><div><div className="eyebrow">CONVERSATION</div><h1>Talk to SATYAM</h1><p>Your personal AI workspace.</p></div>
              <button className="secondary-btn" onClick={() => setMessages(initialMessages)}><Plus size={16}/> New chat</button></div>
            <div className="chat-window">
              {messages.map((m, i) => <div className={`message-row ${m.role}`} key={i}>
                <div className="message-avatar">{m.role === "assistant" ? <AudioLines size={17}/> : "S"}</div>
                <div className="message-body"><span className="message-author">{m.role === "assistant" ? "SATYAM" : "YOU"}</span><p>{m.content}</p></div>
              </div>)}
              <div ref={bottomRef}/>
            </div>
            <div className="composer">
              <textarea value={draft} onChange={e => setDraft(e.target.value)} onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); sendMessage(); } }} placeholder="Message SATYAM…"/>
              <div className="composer-actions"><button className={`voice-btn ${listening ? "listening" : ""}`} onClick={toggleVoice}><Mic size={17}/><span>{listening ? "Listening" : "Voice input"}</span></button><div className="composer-right"><button className="icon-btn" onClick={speakLast} title="Speak latest reply">{speaking ? <MicOff size={17}/> : <Volume2 size={17}/>}</button><button className="send-btn" onClick={() => sendMessage()} aria-label="Send message"><Send size={17}/></button></div></div>
            </div>
            <div className="disclaimer">Preview mode · Messages are not yet sent to an AI provider.</div>
          </section>}
          {page === "Agents" && <section><div className="eyebrow">INTELLIGENCE LAYER</div><h1>Specialist agents</h1><p className="lead">One central assistant. Different focused capabilities.</p><div className="agent-grid">{agents.map(a => <AgentCard key={a.name} agent={a}/>)}</div></section>}
          {page === "Memory" && <section><div className="eyebrow">PERSONAL CONTEXT</div><h1>Memory center</h1><p className="lead">Memory will be user-controlled, reviewable and stored securely.</p><div className="memory-card"><BrainCircuit size={26}/><div><strong>No connected memory yet</strong><p>After Supabase integration, approved memories can appear here. Nothing is being saved by this preview.</p></div></div><div className="privacy-note"><ShieldCheck size={18}/><span>Private by design · explicit consent before saving personal details.</span></div></section>}
        </div>
        <footer className="footer"><span>© 2026 SATYAM AI</span><span><span className="status-dot amber"/> {notice}</span><span>BUILD 0.1.0</span></footer>
      </main>
    </div>
  );
}

function Overview({ onNavigate, onSend }) {
  return <section className="overview">
    <div className="hero">
      <div className="hero-copy"><div className="eyebrow"><span className="status-dot green"/> PERSONAL AI SYSTEM</div>
        <h1>Good to see you.<br/><em>I'm SATYAM.</em></h1>
        <p>“Main SATYAM hoon, ek AI assistant. Mujhe Satyam Nishad ne banaya hai.”</p>
        <div className="hero-buttons"><button className="primary-btn" onClick={() => onNavigate("Chat")}><MessageSquare size={17}/> Start conversation</button><button className="secondary-btn" onClick={() => onNavigate("Agents")}><Sparkles size={16}/> Explore agents</button></div>
      </div>
      <div className="core-visual"><div className="orbit orbit-one"/><div className="orbit orbit-two"/><div className="core-glow"/><div className="core"><AudioLines size={42}/></div><div className="core-label">SATYAM CORE <span>INITIALIZING</span></div></div>
      <div className="hero-grid-lines"/>
    </div>
    <div className="section-title"><div><div className="eyebrow">SYSTEM OVERVIEW</div><h2>Command center</h2></div><span className="live-pill"><i/> PREVIEW</span></div>
    <div className="stats-grid">
      <Stat icon={Cpu} label="AI CORE" value="Not connected" note="Backend integration pending"/>
      <Stat icon={Bot} label="SPECIALIST AGENTS" value="4 planned" note="Routing not active yet"/>
      <Stat icon={Wifi} label="VOICE INTERFACE" value="Browser ready" note="Mic permission required"/>
      <Stat icon={ShieldCheck} label="SECURITY" value="Permission first" note="Actions disabled by default"/>
    </div>
    <div className="lower-grid">
      <div className="panel quick-panel"><div className="panel-head"><div><div className="eyebrow">QUICK ACCESS</div><h3>What should we do?</h3></div><Command size={19}/></div>
        <button className="quick-action" onClick={() => onNavigate("Chat")}><span className="quick-icon cyan"><MessageSquare/></span><span><b>Open assistant chat</b><small>Start a conversation</small></span><ChevronRight/></button>
        <button className="quick-action" onClick={() => onNavigate("Agents")}><span className="quick-icon violet"><Bot/></span><span><b>View specialist agents</b><small>Research, coding, memory and actions</small></span><ChevronRight/></button>
        <button className="quick-action" onClick={() => onNavigate("Memory")}><span className="quick-icon blue"><BrainCircuit/></span><span><b>Memory center</b><small>Review future memory controls</small></span><ChevronRight/></button>
      </div>
      <div className="panel status-panel"><div className="panel-head"><div><div className="eyebrow">SYSTEM STATUS</div><h3>Core diagnostics</h3></div><Activity size={19}/></div>
        <div className="diagnostic"><span>Dashboard interface</span><b className="good">READY</b></div><div className="diagnostic"><span>Python AI backend</span><b className="waiting">PENDING</b></div><div className="diagnostic"><span>Supabase connection</span><b className="waiting">PENDING</b></div><div className="diagnostic"><span>Device actions</span><b className="locked">LOCKED</b></div>
        <div className="status-foot"><CircleHelp size={15}/> No live system checks have been run.</div>
      </div>
    </div>
  </section>;
}

function Stat({ icon: Icon, label, value, note }) {
  return <div className="stat-card"><div className="stat-top"><span>{label}</span><Icon size={17}/></div><strong>{value}</strong><small>{note}</small></div>;
}
function AgentCard({ agent }) {
  const Icon = agent.icon;
  return <div className="agent-card"><div className={`agent-icon ${agent.tone}`}><Icon size={22}/></div><div className="agent-status">{agent.status === "Locked" ? <LockKeyhole size={12}/> : <span className="status-dot amber"/>}{agent.status}</div><h3>{agent.name}</h3><p>{agent.desc}</p><div className="agent-bottom"><span>CAPABILITY MODULE</span><ChevronRight size={16}/></div></div>;
}

export default App;
