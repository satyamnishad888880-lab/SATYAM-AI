import { useEffect, useState } from "react";
import { Mail, LockKeyhole, ShieldCheck, Sparkles, ArrowLeft, Eye, EyeOff, KeyRound } from "lucide-react";
import { satyamAuth } from "../lib/auth.js";
import { SATYAM_IDENTITY } from "../lib/personality.js";

const MIN_PASSWORD_LENGTH = 8;

export default function AuthGate({ recoveryMode = false }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [otp, setOtp] = useState("");
  const [mode, setMode] = useState(recoveryMode ? "recovery" : "login");
  const [busy, setBusy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    if (recoveryMode) {
      setMode("recovery");
      setPassword("");
      setConfirmPassword("");
      setError("");
      setNotice("Choose a new password to finish account recovery.");
    }
  }, [recoveryMode]);

  const changeMode = (nextMode) => {
    setMode(nextMode);
    setPassword("");
    setConfirmPassword("");
    setOtp("");
    setError("");
    setNotice("");
  };

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      if (mode === "login") {
        await satyamAuth.signInWithPassword(email, password);
      } else if (mode === "signup") {
        if (password.length < MIN_PASSWORD_LENGTH) throw new Error("Use a password with at least 8 characters.");
        if (password !== confirmPassword) throw new Error("The passwords do not match.");
        const result = await satyamAuth.signUp(email, password);
        if (!result.session) {
          setPassword("");
          setConfirmPassword("");
          setMode("verify-email");
          setNotice("We sent a 6-digit verification code. Enter it here to activate your account.");
        }
      } else if (mode === "verify-email") {
        if (!/^[0-9]{6}$/.test(otp)) throw new Error("Enter the 6-digit code from your email.");
        await satyamAuth.verifySignupOtp(email, otp);
        setOtp("");
        setNotice("Email verified. Signing you in…");
      } else if (mode === "forgot") {
        await satyamAuth.resetPasswordForEmail(email);
        setNotice("If an account exists for that email, a password recovery link has been sent.");
      } else if (mode === "recovery") {
        if (password.length < MIN_PASSWORD_LENGTH) throw new Error("Use a password with at least 8 characters.");
        if (password !== confirmPassword) throw new Error("The passwords do not match.");
        await satyamAuth.updatePassword(password);
        setPassword("");
        setConfirmPassword("");
        setMode("login");
        setNotice("Password updated. Sign in again with your new password.");
      }
    } catch (caught) {
      setError(caught?.message || "Authentication failed. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  const resendOtp = async () => {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await satyamAuth.resendSignupOtp(email);
      setNotice("A new verification code has been requested. Check your inbox.");
    } catch (caught) {
      setError(caught?.message || "Could not resend the code. Please wait and try again.");
    } finally {
      setBusy(false);
    }
  };

  const title = mode === "signup" ? "Create your account"
    : mode === "verify-email" ? "Verify your email"
    : mode === "forgot" ? "Reset your password"
    : mode === "recovery" ? "Choose a new password"
    : "Welcome back";

  return <main className="auth-screen"><div className="auth-card">
    <div className="auth-brand"><div className="auth-mark"><Sparkles size={23}/></div><div><strong>SATYAM <span>AI</span></strong><small>PERSONAL AI ASSISTANT</small></div></div>
    <div className="auth-eyebrow"><span className="auth-live"/> SECURE SUPABASE AUTH</div>
    <h1>{title}</h1>
    <p className="auth-intro">{SATYAM_IDENTITY}</p>
    {!satyamAuth.isConfigured && <div className="auth-alert">Supabase Auth is not configured. Add the project URL and publishable key to the frontend environment.</div>}

    <form onSubmit={submit} className="auth-form">
      {mode !== "recovery" && <>
        <label htmlFor="auth-email">EMAIL ADDRESS</label>
        <div className="auth-input-wrap"><Mail size={17}/><input id="auth-email" type="email" autoComplete="email" inputMode="email" placeholder="you@example.com" value={email} onChange={event=>setEmail(event.target.value)} required disabled={busy || mode === "verify-email"}/></div>
      </>}

      {mode === "verify-email" ? <>
        <label htmlFor="auth-email-otp">6-DIGIT VERIFICATION CODE</label>
        <div className="auth-input-wrap"><KeyRound size={17}/><input id="auth-email-otp" type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} placeholder="000000" value={otp} onChange={event=>setOtp(event.target.value.replace(/[^0-9]/g, "").slice(0, 6))} required disabled={busy}/></div>
        <p className="auth-recovery-note">Code sent to {email}. Enter it here—no email link is needed.</p>
      </> : mode !== "forgot" && <>
        <label htmlFor="auth-password">{mode === "recovery" ? "NEW PASSWORD" : "PASSWORD"}</label>
        <div className="auth-input-wrap"><LockKeyhole size={17}/><input id="auth-password" type={showPassword?"text":"password"} autoComplete={mode === "login" ? "current-password" : "new-password"} minLength={MIN_PASSWORD_LENGTH} placeholder="At least 8 characters" value={password} onChange={event=>setPassword(event.target.value)} required disabled={busy}/><button className="auth-password-toggle" type="button" onClick={()=>setShowPassword(value=>!value)} aria-label={showPassword?"Hide password":"Show password"}>{showPassword?<EyeOff size={16}/>:<Eye size={16}/>}</button></div>
      </>}

      {(mode === "signup" || mode === "recovery") && <>
        <label htmlFor="auth-confirm-password">CONFIRM PASSWORD</label>
        <div className="auth-input-wrap"><LockKeyhole size={17}/><input id="auth-confirm-password" type={showPassword?"text":"password"} autoComplete="new-password" minLength={MIN_PASSWORD_LENGTH} placeholder="Enter password again" value={confirmPassword} onChange={event=>setConfirmPassword(event.target.value)} required disabled={busy}/></div>
      </>}

      <button className="auth-submit" type="submit" disabled={busy || !satyamAuth.isConfigured}>{busy ? "PLEASE WAIT…" : mode === "login" ? "SIGN IN" : mode === "signup" ? "CREATE ACCOUNT" : mode === "verify-email" ? "VERIFY & CONTINUE" : mode === "forgot" ? "SEND RECOVERY LINK" : "UPDATE PASSWORD"}</button>
    </form>

    {mode === "login" && <div className="auth-links"><button type="button" onClick={()=>changeMode("forgot")}>Forgot password?</button><span>New here?</span><button type="button" onClick={()=>changeMode("signup")}>Create account</button></div>}
    {mode === "signup" && <div className="auth-links"><span>Already have an account?</span><button type="button" onClick={()=>changeMode("login")}>Sign in</button></div>}
    {mode === "verify-email" && <div className="auth-links"><button type="button" onClick={resendOtp} disabled={busy}>Resend code</button><button type="button" onClick={()=>changeMode("signup")} disabled={busy}>Change email</button></div>}
    {mode === "forgot" && <button className="auth-back" type="button" onClick={()=>changeMode("login")}><ArrowLeft size={14}/> Back to sign in</button>}
    {mode === "recovery" && <p className="auth-recovery-note">This form is available only after opening a valid Supabase password-recovery link.</p>}

    {error && <div className="auth-alert" role="alert">{error}</div>}
    {notice && <div className="auth-notice" role="status">{notice}</div>}
    <div className="auth-privacy"><ShieldCheck size={15}/><span>Passwords are verified by Supabase Auth and are never stored by SATYAM AI.</span></div>
    <div className="auth-foot">Made with care by <b>Satyam Nishad</b></div>
  </div></main>;
}