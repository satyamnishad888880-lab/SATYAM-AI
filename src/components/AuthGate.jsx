import { useState } from "react";
import { Mail, ArrowLeft, ShieldCheck, Sparkles } from "lucide-react";
import { supabase, isSupabaseConfigured } from "../lib/supabase.js";
import { SATYAM_IDENTITY } from "../lib/personality.js";

const redirectTo = import.meta.env.VITE_AUTH_REDIRECT_URL || (typeof window !== "undefined" ? window.location.origin : undefined);

export default function AuthGate() {
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [step, setStep] = useState("email");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const sendCode = async (event) => {
    event.preventDefault();
    if (!supabase) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const { error: authError } = await supabase.auth.signInWithOtp({
        email: email.trim(),
        options: { emailRedirectTo: redirectTo, shouldCreateUser: true }
      });
      if (authError) throw authError;
      setStep("code");
      setNotice("A 6-digit sign-in code and secure sign-in link have been sent to your email.");
    } catch (caught) { setError(caught.message || "Could not send the sign-in email. Please try again."); }
    finally { setBusy(false); }
  };

  const verifyCode = async (event) => {
    event.preventDefault();
    if (!supabase) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const { error: authError } = await supabase.auth.verifyOtp({ email: email.trim(), token: code.trim(), type: "email" });
      if (authError) throw authError;
      // App auth listener opens the chat as soon as Supabase establishes the session.
    } catch (caught) { setError(caught.message || "That code could not be verified. Request a fresh code."); }
    finally { setBusy(false); }
  };

  return <main className="auth-screen"><div className="auth-card">
    <div className="auth-brand"><div className="auth-mark"><Sparkles size={23}/></div><div><strong>SATYAM <span>AI</span></strong><small>PERSONAL AI ASSISTANT</small></div></div>
    <div className="auth-eyebrow"><span className="auth-live"/> SECURE EMAIL SIGN-IN</div>
    <h1>{step === "email" ? "Your chat starts here." : "Check your inbox."}</h1>
    <p className="auth-intro">{SATYAM_IDENTITY}</p>
    {!isSupabaseConfigured && <div className="auth-alert">Supabase sign-in is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in the frontend environment.</div>}
    {step === "email" ? <form onSubmit={sendCode} className="auth-form">
      <label htmlFor="auth-email">EMAIL ADDRESS</label>
      <div className="auth-input-wrap"><Mail size={17}/><input id="auth-email" type="email" autoComplete="email" inputMode="email" placeholder="you@example.com" value={email} onChange={e=>setEmail(e.target.value)} required disabled={busy}/></div>
      <button className="auth-submit" type="submit" disabled={busy || !isSupabaseConfigured}>{busy ? "Sending secure sign-in…" : "Continue with email"}</button>
    </form> : <form onSubmit={verifyCode} className="auth-form">
      <div className="auth-destination">{email}</div>
      <label htmlFor="auth-code">6-DIGIT EMAIL CODE</label>
      <input className="auth-code" id="auth-code" type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} placeholder="••••••" value={code} onChange={e=>setCode(e.target.value.replace(/\\D/g, "").slice(0,6))} required disabled={busy}/>
      <button className="auth-submit" type="submit" disabled={busy || code.length !== 6}>{busy ? "Verifying…" : "Verify & open chat"}</button>
      <button className="auth-back" type="button" onClick={()=>{setStep("email");setCode("");setError("");setNotice("");}}><ArrowLeft size={14}/> Change email</button>
      <button className="auth-resend" type="button" onClick={sendCode} disabled={busy}>Resend code / magic link</button>
    </form>}
    {error && <div className="auth-alert" role="alert">{error}</div>}
    {notice && <div className="auth-notice" role="status">{notice}</div>}
    <div className="auth-privacy"><ShieldCheck size={15}/><span>Secure sign-in · Chat is ephemeral · No chat history saved</span></div>
    <div className="auth-foot">Made with care by <b>Satyam Nishad</b></div>
  </div></main>;
}
