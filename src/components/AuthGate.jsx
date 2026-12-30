import { useEffect, useState } from "react";
import { Mail, ShieldCheck, Sparkles, ArrowLeft, KeyRound } from "lucide-react";
import { satyamAuth } from "../lib/auth.js";
import { SATYAM_IDENTITY } from "../lib/personality.js";

const RESEND_SECONDS = 30;

export default function AuthGate() {
  const [email, setEmail] = useState("");
  const [otp, setOtp] = useState("");
  const [mode, setMode] = useState("email");
  const [busy, setBusy] = useState(false);
  const [resendIn, setResendIn] = useState(0);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    if (mode !== "verify-email" || resendIn <= 0) return undefined;
    const timer = window.setTimeout(() => setResendIn(value => Math.max(0, value - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [mode, resendIn]);

  const requestCode = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await satyamAuth.sendEmailOtp(email);
      setEmail(value => value.trim().toLowerCase());
      setOtp("");
      setMode("verify-email");
      setResendIn(RESEND_SECONDS);
      setNotice("A 6-digit sign-in code has been requested. Check your inbox and spam folder.");
    } catch (caught) {
      setError(caught?.message || "Could not request a sign-in code. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  const verifyCode = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await satyamAuth.verifyEmailOtp(email, otp);
      await satyamAuth.loadAccountData();
      setOtp("");
      setNotice("Email verified. Your profile and preferences are loaded. Opening SATYAM AI…");
    } catch (caught) {
      setError(caught?.message || "Verification failed. Check the code and try again.");
    } finally {
      setBusy(false);
    }
  };

  const resendCode = async () => {
    if (busy || resendIn > 0) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await satyamAuth.resendEmailOtp(email);
      setOtp("");
      setResendIn(RESEND_SECONDS);
      setNotice("A fresh 6-digit code has been requested. Check your inbox and spam folder.");
    } catch (caught) {
      setError(caught?.message || "Could not resend the code. Please wait and try again.");
    } finally {
      setBusy(false);
    }
  };

  const changeEmail = () => {
    setMode("email");
    setOtp("");
    setResendIn(0);
    setError("");
    setNotice("");
  };

  return <main className="auth-screen"><div className="auth-card auth-glass-card">
    <div className="auth-brand"><div className="auth-mark"><Sparkles size={23}/></div><div><strong>SATYAM <span>AI</span></strong><small>PERSONAL AI ASSISTANT</small></div></div>
    <div className="auth-eyebrow"><span className="auth-live"/> SECURE EMAIL OTP AUTH</div>
    <h1>{mode === "verify-email" ? "Verify your email" : "Welcome to SATYAM AI"}</h1>
    <p className="auth-intro">{SATYAM_IDENTITY}</p>
    <p className="auth-step-note">{mode === "verify-email" ? "Enter the 6-digit code sent to your email to continue." : "Sign in or create your account with a one-time email code. No password needed."}</p>
    {!satyamAuth.isConfigured && <div className="auth-alert">Supabase Auth is not configured. Add the project URL and publishable key to the frontend environment.</div>}

    <form onSubmit={mode === "verify-email" ? verifyCode : requestCode} className="auth-form">
      {mode === "email" && <>
        <label htmlFor="auth-email">EMAIL ADDRESS</label>
        <div className="auth-input-wrap"><Mail size={17}/><input id="auth-email" type="email" autoComplete="email" inputMode="email" placeholder="you@example.com" value={email} onChange={event=>{setEmail(event.target.value);setError("");setNotice("");}} required disabled={busy}/></div>
      </>}
      {mode === "verify-email" && <>
        <label htmlFor="auth-email">EMAIL ADDRESS</label>
        <div className="auth-input-wrap"><Mail size={17}/><input id="auth-email" type="email" value={email} readOnly disabled/></div>
        <label htmlFor="auth-email-otp">6-DIGIT VERIFICATION CODE</label>
        <div className="auth-input-wrap"><KeyRound size={17}/><input id="auth-email-otp" type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} placeholder="000000" value={otp} onChange={event=>{setOtp(event.target.value.replace(/[^0-9]/g, "").slice(0, 6));setError("");setNotice("");}} required disabled={busy}/></div>
      </>}
      <button className="auth-submit" type="submit" disabled={busy || !satyamAuth.isConfigured}>{busy ? "PLEASE WAIT…" : mode === "verify-email" ? "VERIFY & ENTER" : "SEND 6-DIGIT CODE"}</button>
    </form>

    {mode === "verify-email" && <div className="auth-links">
      <button type="button" onClick={resendCode} disabled={busy || resendIn > 0}>{resendIn > 0 ? `Resend code in ${resendIn}s` : "Resend code"}</button>
      <button type="button" onClick={changeEmail} disabled={busy}><ArrowLeft size={13}/> Change email</button>
    </div>}
    {error && <div className="auth-alert" role="alert">{error}</div>}
    {notice && <div className="auth-notice" role="status">{notice}</div>}
    <div className="auth-privacy"><ShieldCheck size={15}/><span>Sign-in uses a one-time code. No password is required or stored by SATYAM AI.</span></div>
    <div className="auth-foot">Made with care by <b>Satyam Nishad</b></div>
  </div></main>;
}
