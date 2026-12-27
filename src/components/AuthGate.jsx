import { useState } from "react";
import { Mail, ArrowLeft, ShieldCheck, Sparkles } from "lucide-react";
import { satyamAuth } from "../lib/auth.js";
import { SATYAM_IDENTITY } from "../lib/personality.js";
import { translate as t } from "../lib/i18n.js";

export default function AuthGate() {
  const language = (() => { try { return window.localStorage.getItem("satyam-ai-language") || "en"; } catch { return "en"; } })();
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [challengeId, setChallengeId] = useState("");
  const [step, setStep] = useState("email");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const requestCode = async () => {
    setBusy(true); setError(""); setNotice("");
    try {
      const result = await satyamAuth.sendOtp(email.trim());
      setChallengeId(result.challenge_id);
      setCode("");
      setStep("code");
      setNotice(t(language, "emailSent"));
    } catch (caught) {
      setError(caught.message || t(language, "sendError"));
    } finally { setBusy(false); }
  };

  const sendCode = async (event) => {
    event.preventDefault();
    await requestCode();
  };

  const resendCode = async () => {
    // Button clicks do not provide a form event; keep resend independent.
    await requestCode();
  };

  const verifyCode = async (event) => {
    event.preventDefault();
    setBusy(true); setError(""); setNotice("");
    try {
      await satyamAuth.verifyOtp(challengeId, code.trim());
      // The auth adapter emits SIGNED_IN only after a complete session is stored.
      // App.jsx observes that event and opens the authenticated dashboard.
    } catch (caught) {
      setError(caught.message || t(language, "verifyError"));
    } finally { setBusy(false); }
  };

  return <main className="auth-screen"><div className="auth-card">
    <div className="auth-brand"><div className="auth-mark"><Sparkles size={23}/></div><div><strong>SATYAM <span>AI</span></strong><small>PERSONAL AI ASSISTANT</small></div></div>
    <div className="auth-eyebrow"><span className="auth-live"/> {t(language, "secureEmail")}</div>
    <h1>{step === "email" ? t(language, "loginTitle") : t(language, "checkInbox")}</h1>
    <p className="auth-intro">{SATYAM_IDENTITY}</p>
    {!satyamAuth.isConfigured && <div className="auth-alert">Email sign-in service is not configured. Please try again later.</div>}
    {step === "email" ? <form onSubmit={sendCode} className="auth-form">
      <label htmlFor="auth-email">{t(language, "emailAddress")}</label>
      <div className="auth-input-wrap"><Mail size={17}/><input id="auth-email" type="email" autoComplete="email" inputMode="email" placeholder={t(language, "emailPlaceholder")} value={email} onChange={e=>setEmail(e.target.value)} required disabled={busy}/></div>
      <button className="auth-submit" type="submit" disabled={busy || !satyamAuth.isConfigured}>{busy ? t(language, "sending") : t(language, "continueEmail")}</button>
    </form> : <form onSubmit={verifyCode} className="auth-form">
      <div className="auth-destination">{email}</div>
      <label htmlFor="auth-code">{t(language, "emailCode")}</label>
      <input className="auth-code" id="auth-code" type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} placeholder="••••••" value={code} onChange={e=>setCode(e.target.value.replace(/\D/g, "").slice(0,6))} required disabled={busy}/>
      <button className="auth-submit" type="submit" disabled={busy || code.length !== 6}>{busy ? t(language, "verifying") : t(language, "verifyOpen")}</button>
      <button className="auth-back" type="button" onClick={()=>{setStep("email");setCode("");setChallengeId("");setError("");setNotice("");}}><ArrowLeft size={14}/> {t(language, "changeEmail")}</button>
      <button className="auth-resend" type="button" onClick={resendCode} disabled={busy}>{t(language, "resend")}</button>
    </form>}
    {error && <div className="auth-alert" role="alert">{error}</div>}
    {notice && <div className="auth-notice" role="status">{notice}</div>}
    <div className="auth-privacy"><ShieldCheck size={15}/><span>{t(language, "authPrivacy")}</span></div>
    <div className="auth-foot">Made with care by <b>Satyam Nishad</b></div>
  </div></main>;
}
