import { AudioLines, BrainCircuit, Bot, LayoutDashboard, MessageSquare, X, LockKeyhole, Settings2 } from "lucide-react";

const nav = [
  { label: "Overview", icon: LayoutDashboard }, { label: "Chat", icon: MessageSquare },
  { label: "Agents", icon: Bot }, { label: "Memory", icon: BrainCircuit },
  { label: "Settings", icon: Settings2 }
];

export default function Sidebar({ page, setPage, mobileNav, setMobileNav }) {
  return <aside className={`sidebar ${mobileNav ? "open" : ""}`}>
    <div className="brand"><div className="brand-mark"><AudioLines size={22}/></div>
      <div><strong>SATYAM<span> AI</span></strong><small>PERSONAL INTELLIGENCE</small></div>
      <button className="icon-btn close-nav" onClick={() => setMobileNav(false)} aria-label="Close menu"><X/></button>
    </div>
    <div className="workspace-label">WORKSPACE</div>
    <nav>{nav.map(({label, icon: Icon}) => <button key={label} className={`nav-item ${page === label ? "active" : ""}`}
      onClick={() => { setPage(label); setMobileNav(false); }}><Icon size={18}/><span>{label}</span>{page === label && <i/>}</button>)}</nav>
    <div className="side-divider"/><div className="workspace-label">SYSTEM</div>
    <div className="system-row"><span className="status-dot green"/> Dashboard loaded</div>
    <div className="system-row"><LockKeyhole size={14}/> Device actions locked</div>
    <div className="sidebar-bottom"><div className="creator-avatar">SN</div>
      <div className="creator-copy"><strong>Created by</strong><span>Satyam Nishad</span></div>
    </div>
  </aside>;
}
