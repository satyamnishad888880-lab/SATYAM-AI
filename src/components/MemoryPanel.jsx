import { BrainCircuit, ShieldCheck } from "lucide-react";

export default function MemoryPanel() {
  return <section>
    <div className="eyebrow">PERSONAL CONTEXT</div><h1>Memory center</h1>
    <p className="lead">Memory is user-controlled, reviewable and stored securely after integration.</p>
    <div className="memory-card"><BrainCircuit size={26}/><div><strong>Memory integration pending</strong><p>No long-term memories are being written from this frontend. Conversation context will be handled by the authenticated backend after its review.</p></div></div>
    <div className="privacy-note"><ShieldCheck size={18}/><span>Explicit consent before saving long-term personal details.</span></div>
  </section>;
}
