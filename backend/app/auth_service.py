import asyncio
import hashlib
import secrets
import smtplib
import ssl
import uuid
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from email.message import EmailMessage
from email.utils import formataddr

import httpx
import jwt
from fastapi import HTTPException, Request, Response
from supabase import create_client
from app.core.config import settings

COOKIE_NAME = "satyam_session"
OTP_TTL_MINUTES = 10
MAX_ATTEMPTS = 5
RESEND_COOLDOWN_SECONDS = 30


@dataclass(frozen=True)
class VerifiedSession:
    """Identity returned only after JWT and live session-row validation."""
    user_id: str
    email: str | None
    session_id: str


def _now():
    return datetime.now(timezone.utc)


def _admin():
    s = settings()
    return create_client(s.supabase_url, s.supabase_service_role_key)


def _otp_digest(code: str, salt: str) -> str:
    pepper = settings().otp_pepper
    return hashlib.sha256((pepper + ":" + salt + ":" + code).encode()).hexdigest()


def _send_smtp_sync(s, email: str, code: str):
    message = EmailMessage()
    message["Subject"] = "Your SATYAM AI sign-in code"
    message["From"] = formataddr((s.smtp_from_name, s.smtp_email))
    message["To"] = email
    message.set_content(
        f"Your SATYAM AI verification code is {code}. "
        f"It expires in {OTP_TTL_MINUTES} minutes. If you did not request this, ignore this email."
    )
    context = ssl.create_default_context()
    if s.smtp_port == 465:
        with smtplib.SMTP_SSL(s.smtp_host, s.smtp_port, timeout=20, context=context) as server:
            server.login(s.smtp_email, s.smtp_app_password)
            server.send_message(message)
    else:
        with smtplib.SMTP(s.smtp_host, s.smtp_port, timeout=20) as server:
            server.ehlo()
            server.starttls(context=context)
            server.ehlo()
            server.login(s.smtp_email, s.smtp_app_password)
            server.send_message(message)


async def _deliver_otp(s, email: str, code: str):
    provider = s.otp_email_provider.lower().strip()
    if provider == "smtp":
        if not all((s.smtp_host, s.smtp_email, s.smtp_app_password)):
            raise HTTPException(503, "SMTP email delivery is not configured.")
        try:
            await asyncio.to_thread(_send_smtp_sync, s, email, code)
        except (OSError, smtplib.SMTPException) as exc:
            raise HTTPException(502, "Email delivery failed. Please try again later.") from exc
        return
    if provider == "resend":
        if not s.resend_api_key or not s.resend_from_email:
            raise HTTPException(503, "Resend email delivery is not configured.")
        try:
            async with httpx.AsyncClient(timeout=15) as client:
                response = await client.post(
                    "https://api.resend.com/emails",
                    headers={"Authorization": f"Bearer {s.resend_api_key}", "Content-Type": "application/json"},
                    json={
                        "from": s.resend_from_email,
                        "to": [email],
                        "subject": "Your SATYAM AI sign-in code",
                        "text": f"Your SATYAM AI verification code is {code}. It expires in {OTP_TTL_MINUTES} minutes. If you did not request this, ignore this email.",
                    },
                )
        except httpx.HTTPError as exc:
            raise HTTPException(502, "Email delivery failed. Please try again later.") from exc
        if response.status_code >= 400:
            raise HTTPException(502, "Email delivery failed. Please try again later.")
        return
    raise HTTPException(500, "Unsupported OTP email provider configuration.")


async def send_otp(email: str, request: Request):
    s = settings()
    now = _now()
    db = _admin()
    existing = db.table("otp_codes").select("created_at").eq("email", email).maybe_single().execute().data
    if existing:
        try:
            previous = datetime.fromisoformat(existing["created_at"].replace("Z", "+00:00"))
            if previous > now - timedelta(seconds=RESEND_COOLDOWN_SECONDS):
                raise HTTPException(429, "Please wait before requesting another code.")
        except (KeyError, ValueError, TypeError):
            pass
    code = f"{secrets.randbelow(1_000_000):06d}"
    salt = secrets.token_hex(16)
    expires = now + timedelta(minutes=OTP_TTL_MINUTES)
    db.table("otp_codes").upsert(
        {
            "email": email,
            "code_salt": salt,
            "code_hash": _otp_digest(code, salt),
            "expires_at": expires.isoformat(),
            "attempts": 0,
            "consumed_at": None,
            "created_at": now.isoformat(),
            "request_ip": request.client.host if request.client else None,
        },
        on_conflict="email",
    ).execute()
    try:
        await _deliver_otp(s, email, code)
    except HTTPException:
        db.table("otp_codes").delete().eq("email", email).execute()
        raise
    return {"message": "If this address can receive a code, an email will arrive shortly."}


def verify_otp(email: str, code: str):
    db = _admin()
    row = db.table("otp_codes").select("code_salt,expires_at,attempts,consumed_at").eq("email", email).maybe_single().execute().data
    if not row or row.get("consumed_at"):
        raise HTTPException(400, "Code is invalid, expired, or already used.")
    if int(row.get("attempts") or 0) >= MAX_ATTEMPTS:
        raise HTTPException(429, "Too many attempts. Request a new code.")
    expiry = datetime.fromisoformat(row["expires_at"].replace("Z", "+00:00"))
    if expiry <= _now():
        raise HTTPException(400, "Code is invalid, expired, or already used.")
    candidate = _otp_digest(code, row["code_salt"])
    result = db.rpc("consume_satyam_otp_code", {
        "p_email": email, "p_candidate_hash": candidate
    }).execute().data
    status = result[0]["result"] if isinstance(result, list) and result else result
    if status != "verified":
        if status == "locked":
            raise HTTPException(429, "Too many attempts. Request a new code.")
        raise HTTPException(400, "Code is invalid, expired, or already used.")

    # Email uniqueness plus the guarded upsert makes repeat signup/login resolve
    # to the same canonical UUID. The DB trigger provisions defaults only once.
    account = db.table("users").upsert(
        {"email": email, "email_verified_at": _now().isoformat()},
        on_conflict="email",
    ).select("id,email").single().execute().data
    if not account or not account.get("id"):
        raise HTTPException(500, "Could not resolve account identity.")
    return str(account["id"]), account["email"]


def issue_session(user_id: str, email: str, response: Response):
    s = settings()
    now = _now()
    session_id = str(uuid.uuid4())
    expires = now + timedelta(days=s.session_ttl_days)
    token = jwt.encode(
        {"sub": user_id, "email": email, "sid": session_id, "iss": "satyam-ai",
         "aud": "satyam-ai", "iat": now, "exp": expires},
        s.session_signing_key,
        algorithm="HS256",
    )
    _admin().table("sessions").insert(
        {"session_id": session_id, "user_id": user_id, "expires_at": expires.isoformat()}
    ).execute()
    response.set_cookie(
        COOKIE_NAME, token, httponly=True, secure=True, samesite="none",
        max_age=s.session_ttl_days * 86400, path="/",
    )
    return {"user": {"id": user_id, "email": email}, "expires_at": expires.isoformat()}


def verify_session(token: str) -> VerifiedSession:
    s = settings()
    try:
        claims = jwt.decode(
            token, s.session_signing_key, algorithms=["HS256"],
            audience="satyam-ai", issuer="satyam-ai",
        )
        sid, user_id = claims["sid"], claims["sub"]
        row = _admin().table("sessions").select("session_id").eq(
            "session_id", sid
        ).eq("user_id", user_id).is_("revoked_at", "null").gt(
            "expires_at", _now().isoformat()
        ).maybe_single().execute().data
        if not row:
            raise ValueError("revoked or expired")
        return VerifiedSession(
            user_id=str(user_id),
            email=claims.get("email"),
            session_id=str(sid),
        )
    except Exception as exc:
        raise HTTPException(401, "Session is invalid or expired.") from exc


def current_user(request: Request) -> VerifiedSession:
    token = request.cookies.get(COOKIE_NAME)
    if not token:
        raise HTTPException(401, "Sign in to continue.")
    return verify_session(token)


def logout(request: Request, response: Response):
    token = request.cookies.get(COOKIE_NAME)
    if token:
        try:
            claims = jwt.decode(
                token, settings().session_signing_key, algorithms=["HS256"],
                audience="satyam-ai", issuer="satyam-ai",
            )
            _admin().table("sessions").update(
                {"revoked_at": _now().isoformat()}
            ).eq("session_id", claims["sid"]).execute()
        except Exception:
            pass
    response.delete_cookie(
        COOKIE_NAME, path="/", httponly=True, secure=True, samesite="none"
    )
    return {"ok": True}
