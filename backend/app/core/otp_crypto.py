"""Cryptographic primitives for the custom SATYAM AI OTP/session draft.

No database or network operations live here. Keep peppers in backend-only
environment configuration; never log OTPs, raw tokens, or peppers.
"""
from __future__ import annotations

import base64
import hashlib
import hmac
import re
import secrets
from dataclasses import dataclass

_OTP_RE = re.compile(r"^[0-9]{6}$")
_SHA256_HEX_RE = re.compile(r"^[0-9a-f]{64}$")
_SESSION_TOKEN_RE = re.compile(r"^[A-Za-z0-9_-]{43}$")


def otp_hmac(code: str, pepper: bytes) -> str:
    """Return lowercase HMAC-SHA-256 hex for a six-digit OTP."""
    if not isinstance(code, str) or not _OTP_RE.fullmatch(code):
        raise ValueError("OTP must contain exactly six digits")
    if not isinstance(pepper, bytes) or len(pepper) < 32:
        raise ValueError("OTP pepper must be at least 32 random bytes")
    return hmac.new(pepper, code.encode("ascii"), hashlib.sha256).hexdigest()


def verify_otp_hmac(code: str, expected_hex: str, pepper: bytes) -> bool:
    """Verify an OTP using constant-time digest comparison."""
    if not isinstance(expected_hex, str) or not _SHA256_HEX_RE.fullmatch(expected_hex):
        return False
    try:
        candidate = otp_hmac(code, pepper)
    except ValueError:
        return False
    return hmac.compare_digest(candidate, expected_hex)


@dataclass(frozen=True)
class IssuedSessionToken:
    raw_token: str
    token_hash: str


def hash_session_token(raw_token: str) -> str:
    """Decode the URL-safe token and return SHA-256 hex of its 32 raw bytes."""
    if not isinstance(raw_token, str) or not _SESSION_TOKEN_RE.fullmatch(raw_token):
        raise ValueError("Session token must be canonical base64url for 32 bytes")
    try:
        padded = raw_token + "=" * (-len(raw_token) % 4)
        raw = base64.urlsafe_b64decode(padded.encode("ascii"))
    except (ValueError, UnicodeEncodeError) as exc:
        raise ValueError("Malformed session token") from exc
    if len(raw) != 32 or base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii") != raw_token:
        raise ValueError("Session token must encode exactly 32 bytes")
    return hashlib.sha256(raw).hexdigest()


def issue_session_token() -> IssuedSessionToken:
    """Create a 256-bit opaque bearer token and its database-safe hash."""
    raw = secrets.token_bytes(32)
    token = base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii")
    return IssuedSessionToken(raw_token=token, token_hash=hashlib.sha256(raw).hexdigest())
