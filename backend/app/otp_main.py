from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from app.otp_schemas import SendOtpRequest, VerifyOtpRequest
from app.core.otp_auth import send_login_otp, verify_login_otp
import os

app = FastAPI(title="SATYAM AI OTP Staging", docs_url=None, redoc_url=None)

# Capacitor Android WebView serves the bundled app from https://localhost
# when androidScheme is "https". Merge native origins with any configured
# browser origins so a Railway CORS_ORIGINS value cannot accidentally omit
# the Android app. Keep credentials disabled; the app uses bearer tokens.
configured_origins = [
    origin.strip()
    for origin in os.environ.get("CORS_ORIGINS", "*").split(",")
    if origin.strip()
]
native_origins = [
    "https://localhost",
    "capacitor://localhost",
    "http://localhost",
]
allowed_origins = list(dict.fromkeys([*configured_origins, *native_origins]))

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=False,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=[
        "Content-Type",
        "Accept",
        "Authorization",
        "X-Satyam-Provider-Key",
    ],
)


@app.get("/health")
def health():
    return {"status": "ok", "service": "satyam-ai-otp-staging"}


@app.post("/api/v1/auth/send-otp")
def send_otp(body: SendOtpRequest):
    try:
        return send_login_otp(str(body.email))
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=503, detail="Email sign-in is temporarily unavailable") from exc


@app.post("/api/v1/auth/verify-otp")
def verify_otp(body: VerifyOtpRequest):
    try:
        return verify_login_otp(body.challenge_id, body.code)
    except ValueError as exc:
        raise HTTPException(status_code=401, detail="Invalid or expired sign-in code") from exc
    except Exception as exc:
        raise HTTPException(status_code=503, detail="Email sign-in is temporarily unavailable") from exc
