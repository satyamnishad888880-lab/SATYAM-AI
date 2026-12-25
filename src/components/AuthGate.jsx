import { useState } from "react";
import { Capacitor } from "@capacitor/core";
import { Mail, ArrowLeft, ShieldCheck, Sparkles } from "lucide-react";
import { supabase, isSupabaseConfigured } from "../lib/supabase.js";
import { SATYAM_IDENTITY } from "../lib/personality.js";
import { translate as t } from "../lib/i18n.js";

const redirectTo = (Capacitor.isNativePlatform())\n  ? "satyamai://login-callback"\n  : (import.meta.env.VITE_AUTH_REDIRECT_URL || (typeof window !== "undefined" ? window.location.origin : undefined));

export default function AuthGate() {
  const language = (() => { try { return window.localStorage.getItem("satyam-ai-language") || "en"; } catch { return "en"; } })();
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
      setNotice(t(language,"emailSent"));
    } catch (caught) { setError(caught.message || t(language,"sendError")); }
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
    } catch (caught) { setError(caught.message || t(language,"verifyError")); }
    finally { setBusy(false); }
  };

  return <main className="auth-screen"><div className="auth-card">
    <div className="auth-brand"><div className="auth-mark"><Sparkles size={23}/></div><div><strong>SATYAM <span>AI</span></strong><small>PERSONAL AI ASSISTANT</small></div></div>
    <div className="auth-eyebrow"><span className="auth-live"/> {t(language,"secureEmail")}</div>
    <h1>{step === "email" ? t(language,"loginTitle") : t(language,"checkInbox")}</h1>
    <p className="auth-intro">{SATYAM_IDENTITY}</p>
    {!isSupabaseConfigured && <div className="auth-alert">{t(language,"supabaseMissing")}</div>}
    {step === "email" ? <form onSubmit={sendCode} className="auth-form">
      <label htmlFor="auth-email">{t(language,"emailAddress")}</label>
      <div className="auth-input-wrap"><Mail size={17}/><input id="auth-email" type="email" autoComplete="email" inputMode="email" placeholder={t(language,"emailPlaceholder")} value={email} onChange={e=>setEmail(e.target.value)} required disabled={busy}/></div>
      <button className="auth-submit" type="submit" disabled={busy || !isSupabaseConfigured}>{busy ? t(language,"sending") : t(language,"continueEmail")}</button>
    </form> : <form onSubmit={verifyCode} className="auth-form">
      <div className="auth-destination">{email}</div>
      <label htmlFor="auth-code">{t(language,"emailCode")}</label>
      <input className="auth-code" id="auth-code" type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} placeholder="••••••" value={code} onChange={e=>setCode(e.target.value.replace(/\D/g, "").slice(0,6))} required disabled={busy}/>
      <button className="auth-submit" type="submit" disabled={busy || code.length !== 6}>{busy ? t(language,"verifying") : t(language,"verifyOpen")}</button>
      <button className="auth-back" type="button" onClick={()=>{setStep("email");setCode("");setError("");setNotice("");}}><ArrowLeft size={14}/> {t(language,"changeEmail")}</button>
      <button className="auth-resend" type="button" onClick={sendCode} disabled={busy}>{t(language,"resend")}</button>
    </form>}
    {error && <div className="auth-alert" role="alert">{error}</div>}
    {notice && <div className="auth-notice" role="status">{notice}</div>}
    <div className="auth-privacy"><ShieldCheck size={15}/><span>{t(language,"authPrivacy")}</span></div>
    <div className="auth-foot">Made with care by <b>Satyam Nishad</b></div>
  </div></main>;
}
