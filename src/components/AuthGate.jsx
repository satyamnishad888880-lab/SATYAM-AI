import { useEffect, useState } from "react";
import { Mail, LockKeyhole, ShieldCheck, Sparkles, ArrowLeft, Eye, EyeOff, KeyRound, UserRound, CalendarDays } from "lucide-react";
import { satyamAuth } from "../lib/auth.js";
import { SATYAM_IDENTITY } from "../lib/personality.js";

const MIN_PASSWORD_LENGTH = 8;
const SIGNUP_STEPS = ["name", "age", "password", "email", "verify-email"];

export default function AuthGate({ recoveryMode = false }) {
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [age, setAge] = useState("");
  const [password, setPassword] = useState("");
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
      setError("");
      setNotice("Choose a new password to finish account recovery.");
    }
  }, [recoveryMode]);

  const changeMode = (nextMode) => {
    setMode(nextMode);
    setPassword("");
    setOtp("");
    setError("");
    setNotice("");
  };

  const nextStep = () => {
    const index = SIGNUP_STEPS.indexOf(mode);
    if (index >= 0 && index < SIGNUP_STEPS.length - 1) {
      setMode(SIGNUP_STEPS[index + 1]);
      setError("");
      setNotice("");
    }
  };

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      if (mode === "login") {
        await satyamAuth.signInWithPassword(email, password);
      } else if (mode === "name") {
        if (name.trim().length < 2) throw new Error("Enter your name (at least 2 characters).");
        nextStep();
      } else if (mode === "age") {
        const numericAge = Number(age);
        if (!Number.isInteger(numericAge) || numericAge < 13 || numericAge > 120) {
          throw new Error("Enter a valid age between 13 and 120.");
        }
        nextStep();
      } else if (mode === "password") {
        if (password.length < MIN_PASSWORD_LENGTH) throw new Error("Use a password with at least 8 characters.");
        nextStep();
      } else if (mode === "email") {
        const result = await satyamAuth.signUp(email, password);
        if (!result.session) {
          setMode("verify-email");
          setNotice("Your account is ready for verification. Check your inbox and spam for the 6-digit code.");
        } else {
          await satyamAuth.saveOnboardingProfile(name, age);
        }
      } else if (mode === "verify-email") {
        if (!/^[0-9]{6}$/.test(otp)) throw new Error("Enter the 6-digit code from your email.");
        await satyamAuth.verifySignupOtp(email, otp);
        await satyamAuth.saveOnboardingProfile(name, age);
        setOtp("");
        setNotice("Email verified and profile saved. Opening SATYAM AI…");
      } else if (mode === "forgot") {
        await satyamAuth.resetPasswordForEmail(email);
        setNotice("If an account exists for that email, a password recovery link has been sent.");
      } else if (mode === "recovery") {
        if (password.length < MIN_PASSWORD_LENGTH) throw new Error("Use a password with at least 8 characters.");
        await satyamAuth.updatePassword(password);
        setPassword("");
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
      setNotice("A new verification code has been requested. Check your inbox and spam.");
    } catch (caught) {
      setError(caught?.message || "Could not resend the code. Please wait and try again.");
    } finally {
      setBusy(false);
    }
  };

  const title = mode === "name" ? "What should I call you?"
    : mode === "age" ? "A little about you"
    : mode === "password" ? "Secure your account"
    : mode === "email" ? "Where can I reach you?"
    : mode === "verify-email" ? "Verify your email"
    : mode === "forgot" ? "Reset your password"
    : mode === "recovery" ? "Choose a new password"
    : "Welcome back";

  const helper = mode === "name" ? "First, let’s make your SATYAM AI profile feel like yours."
    : mode === "age" ? "Your age is saved only after your email is verified."
    : mode === "password" ? "Use at least 8 characters. Keep it private."
    : mode === "email" ? "Next: we’ll send a 6-digit code to this inbox."
    : mode === "verify-email" ? "Next: Check inbox/spam and paste the 6-digit code."
    : mode === "login" ? "Sign in with your email and password to continue."
    : mode === "forgot" ? "We’ll send a secure recovery link if the account exists."
    : mode === "recovery" ? "Choose a new password for your account."
    : "Your secure personal AI workspace.";

  const signupIndex = SIGNUP_STEPS.indexOf(mode);

  return <main className="auth-screen"><div className="auth-card auth-glass-card">
    <div className="auth-brand"><div className="auth-mark"><Sparkles size={23}/></div><div><strong>SATYAM <span>AI</span></strong><small>PERSONAL AI ASSISTANT</small></div></div>
    <div className="auth-eyebrow"><span className="auth-live"/> SECURE SUPABASE AUTH</div>
    {signupIndex >= 0 && <div className="auth-progress" aria-label={`Signup step ${signupIndex + 1} of 5`}><span style={{ width: `${((signupIndex + 1) / 5) * 100}%` }}/></div>}
    <h1>{title}</h1>
    <p className="auth-intro">{SATYAM_IDENTITY}</p>
    <p className="auth-step-note">{helper}</p>
    {!satyamAuth.isConfigured && <div className="auth-alert">Supabase Auth is not configured. Add the project URL and publishable key to the frontend environment.</div>}

    <form onSubmit={submit} className="auth-form">
      {mode === "name" && <>
        <label htmlFor="auth-name">YOUR NAME</label>
        <div className="auth-input-wrap"><UserRound size={17}/><input id="auth-name" type="text" autoComplete="name" minLength={2} maxLength={60} placeholder="Your name" value={name} onChange={event=>setName(event.target.value)} required disabled={busy}/></div>
      </>}

      {mode === "age" && <>
        <label htmlFor="auth-age">YOUR AGE</label>
        <div className="auth-input-wrap"><CalendarDays size={17}/><input id="auth-age" type="number" inputMode="numeric" min={13} max={120} placeholder="Age" value={age} onChange={event=>setAge(event.target.value)} required disabled={busy}/></div>
      </>}

      {mode === "email" && <>
        <label htmlFor="auth-email">EMAIL ADDRESS</label>
        <div className="auth-input-wrap"><Mail size={17}/><input id="auth-email" type="email" autoComplete="email" inputMode="email" placeholder="you@example.com" value={email} onChange={event=>setEmail(event.target.value)} required disabled={busy}/></div>
      </>}

      {mode === "login" && <>
        <label htmlFor="auth-email">EMAIL ADDRESS</label>
        <div className="auth-input-wrap"><Mail size={17}/><input id="auth-email" type="email" autoComplete="email" inputMode="email" placeholder="you@example.com" value={email} onChange={event=>setEmail(event.target.value)} required disabled={busy}/></div>
        <label htmlFor="auth-password">PASSWORD</label>
        <div className="auth-input-wrap"><LockKeyhole size={17}/><input id="auth-password" type={showPassword?"text":"password"} autoComplete="current-password" placeholder="Your password" value={password} onChange={event=>setPassword(event.target.value)} required disabled={busy}/><button className="auth-password-toggle" type="button" onClick={()=>setShowPassword(value=>!value)} aria-label={showPassword?"Hide password":"Show password"}>{showPassword?<EyeOff size={16}/>:<Eye size={16}/>}</button></div>
      </>}

      {(mode === "password" || mode === "recovery") && <>
        <label htmlFor="auth-password">{mode === "recovery" ? "NEW PASSWORD" : "PASSWORD"}</label>
        <div className="auth-input-wrap"><LockKeyhole size={17}/><input id="auth-password" type={showPassword?"text":"password"} autoComplete="new-password" minLength={MIN_PASSWORD_LENGTH} placeholder="At least 8 characters" value={password} onChange={event=>setPassword(event.target.value)} required disabled={busy}/><button className="auth-password-toggle" type="button" onClick={()=>setShowPassword(value=>!value)} aria-label={showPassword?"Hide password":"Show password"}>{showPassword?<EyeOff size={16}/>:<Eye size={16}/>}</button></div>
      </>}

      {mode === "verify-email" && <>
        <label htmlFor="auth-email-otp">6-DIGIT VERIFICATION CODE</label>
        <div className="auth-input-wrap"><KeyRound size={17}/><input id="auth-email-otp" type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} placeholder="000000" value={otp} onChange={event=>setOtp(event.target.value.replace(/[^0-9]/g, "").slice(0, 6))} required disabled={busy}/></div>
        <p className="auth-recovery-note">Code requested for {email}. No confirmation link is needed.</p>
      </>}

      {mode === "profile-save" && <p className="auth-recovery-note">Email verification is complete. Your name and age are ready to save; you do not need another verification code.</p>}\n\n      {mode === "forgot" && <>
        <label htmlFor="auth-email">EMAIL ADDRESS</label>
        <div className="auth-input-wrap"><Mail size={17}/><input id="auth-email" type="email" autoComplete="email" inputMode="email" placeholder="you@example.com" value={email} onChange={event=>setEmail(event.target.value)} required disabled={busy}/></div>
      </>}

      <button className="auth-submit" type="submit" disabled={busy || !satyamAuth.isConfigured}>{busy ? "PLEASE WAIT…" : mode === "login" ? "SIGN IN" : mode === "name" ? "CONTINUE" : mode === "age" ? "CONTINUE" : mode === "password" ? "CONTINUE" : mode === "email" ? "SEND 6-DIGIT CODE" : mode === "verify-email" ? "VERIFY & ENTER" : mode === "profile-save" ? "RETRY PROFILE SAVE" : mode === "forgot" ? "SEND RECOVERY LINK" : "UPDATE PASSWORD"}</button>
    </form>

    {signupIndex >= 0 && signupIndex < 4 && <button className="auth-back" type="button" onClick={()=>setMode(SIGNUP_STEPS[signupIndex - 1] || "login")} disabled={busy}><ArrowLeft size={14}/> Back</button>}
    {mode === "login" && <div className="auth-links"><button type="button" onClick={()=>changeMode("forgot")}>Forgot password?</button><span>New here?</span><button type="button" onClick={()=>changeMode("name")}>Create account</button></div>}
    {mode === "verify-email" && <div className="auth-links"><button type="button" onClick={resendOtp} disabled={busy}>Resend code</button><button type="button" onClick={()=>changeMode("email")} disabled={busy}>Change email</button></div>}
    {mode === "profile-save" && <p className="auth-recovery-note">If saving fails again, retry here. The verified session is reused and the OTP is not requested again.</p>}\n    {mode === "forgot" && <button className="auth-back" type="button" onClick={()=>changeMode("login")}><ArrowLeft size={14}/> Back to sign in</button>}
    {mode === "recovery" && <p className="auth-recovery-note">This form is available only after opening a valid Supabase password-recovery link.</p>}

    {error && <div className="auth-alert" role="alert">{error}</div>}
    {notice && <div className="auth-notice" role="status">{notice}</div>}
    <div className="auth-privacy"><ShieldCheck size={15}/><span>Passwords are verified by Supabase Auth and are never stored by SATYAM AI.</span></div>
    <div className="auth-foot">Made with care by <b>Satyam Nishad</b></div>
  </div></main>;
}