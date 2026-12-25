import { AudioLines, BrainCircuit, Bot, LayoutDashboard, MessageSquare, X, LockKeyhole, Settings2 } from "lucide-react";\nimport { translate as t } from "../lib/i18n.js";

const nav = [
  { label: "Overview", icon: LayoutDashboard }, { label: "Chat", icon: MessageSquare },
  { label: "Agents", icon: Bot }, { label: "Memory", icon: BrainCircuit },
  { label: "Settings", icon: Settings2 }
];

export default function Sidebar({ page, setPage, mobileNav, setMobileNav, language = "en" }) {
  return <aside className={`sidebar ${mobileNav ? "open" : ""}`}>
    <div className="brand"><div className="brand-mark"><AudioLines size={22}/></div>
      <div><strong>SATYAM<span> AI</span></strong><small>PERSONAL INTELLIGENCE</small></div>
      <button className="icon-btn close-nav" onClick={() => setMobileNav(false)} aria-label={t(language,"close")}><X/></button>
    </div>
    <div className="workspace-label">{t(language,"workspace")}</div>
    <nav>{nav.map(({label, icon: Icon}) => <button key={label} className={`nav-item ${page === label ? "active" : ""}`}
      onClick={() => { setPage(label); setMobileNav(false); }}><Icon size={18}/><span>{t(language,label.toLowerCase())}</span>{page === label && <i/>}</button>)}</nav>
    <div className="side-divider"/><div className="workspace-label">{t(language,"system")}</div>
    <div className="system-row"><span className="status-dot green"/> {t(language,"dashboardLoaded")}</div>
    <div className="system-row"><LockKeyhole size={14}/> {t(language,"deviceActionsLocked")}</div>
    <div className="sidebar-bottom"><div className="creator-avatar">SN</div>
      <div className="creator-copy"><strong>{t(language,"createdBy")}</strong><span>Satyam Nishad</span></div>
    </div>
  </aside>;
}
