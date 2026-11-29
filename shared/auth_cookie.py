"""HMAC-SHA256 signed session token helpers shared across portals."""

import hashlib
import hmac
import os
import secrets
import time
from typing import Optional

from shared import db


def get_session_secret(env_var: str, filename: str) -> bytes:
    """Load HMAC signing key from env var or persist one inside data_dir."""
    env_secret = os.environ.get(env_var, "").strip()
    if env_secret:
        return env_secret.encode("utf-8")
    secret_file = db.data_dir() / filename
    if not secret_file.is_file():
        secret_file.write_text(secrets.token_hex(32), encoding="utf-8")
    try:
        os.chmod(secret_file, 0o600)
    except OSError:
        pass
    return secret_file.read_text(encoding="utf-8").strip().encode("utf-8")


def sign_token(subject: str, secret: bytes, ttl_sec: int) -> str:
    """Create a signed expiring payload token (`subject|exp|sig`)."""
    exp = int(time.time()) + ttl_sec
    payload = f"{subject}|{exp}"
    sig = hmac.new(secret, payload.encode("utf-8"), hashlib.sha256).hexdigest()
    return f"{payload}|{sig}"


def verify_token(token: str, secret: bytes) -> Optional[str]:
    """Return subject if token signature is valid and unexpired, else None."""
    try:
        subject, exp_s, sig = token.split("|", 2)
        if int(exp_s) < int(time.time()):
            return None
        expected = hmac.new(secret, f"{subject}|{exp_s}".encode("utf-8"), hashlib.sha256).hexdigest()
        if not hmac.compare_digest(sig, expected):
            return None
        return subject
    except Exception:
        return None
