import { BrainCircuit, ShieldCheck } from "lucide-react";\nimport { translate as t } from "../lib/i18n.js";

export default function MemoryPanel({ language = "en" }) {
  return <section>
    <div className="eyebrow">{t(language,"personalContext")}</div><h1>{t(language,"memoryTitle")}</h1>
    <p className="lead">{t(language,"memoryLead")}</p>
    <div className="memory-card"><BrainCircuit size={26}/><div><strong>{t(language,"memoryPending")}</strong><p>{t(language,"memoryDescription")}</p></div></div>
    <div className="privacy-note"><ShieldCheck size={18}/><span>{t(language,"consent")}</span></div>
  </section>;
}
