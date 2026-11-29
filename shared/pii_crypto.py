"""Authenticated encryption at rest (Fernet AES+HMAC), password hashing (scrypt), and masking."""

import hashlib
import hmac
import os
import secrets
from pathlib import Path
from typing import Optional

from cryptography.fernet import Fernet, InvalidToken

ENC_PREFIX = "enc::"
BASE_DIR = Path(__file__).resolve().parent.parent


def _key_bytes() -> bytes:
    env_key = os.environ.get("KAGAZLINE_PII_KEY", "").strip()
    if env_key:
        return env_key.encode("utf-8")
    data_root = Path(os.environ.get("KAGAZLINE_DATA_DIR") or (BASE_DIR / "data"))
    data_root.mkdir(parents=True, exist_ok=True)
    key_file = data_root / ".pii_key"
    if not key_file.is_file():
        key_file.write_bytes(Fernet.generate_key())
    try:
        os.chmod(data_root, 0o700)
        os.chmod(key_file, 0o600)
    except OSError:
        pass
    return key_file.read_bytes().strip()


def _get_fernet() -> Fernet:
    """Load Fernet encryption key from env or a dedicated key file outside SQLite."""
    return Fernet(_key_bytes())


def encrypt_str(value: Optional[str]) -> str:
    """Encrypt non-empty plaintext string with authenticated Fernet encryption."""
    raw = (value or "").strip()
    if not raw:
        return ""
    if raw.startswith(ENC_PREFIX):
        return raw
    token = _get_fernet().encrypt(raw.encode("utf-8")).decode("ascii")
    return f"{ENC_PREFIX}{token}"


def decrypt_str(value: Optional[str]) -> str:
    """Decrypt Fernet-protected field, passing legacy plaintext values through cleanly."""
    raw = value or ""
    if not raw or not raw.startswith(ENC_PREFIX):
        return raw
    token = raw[len(ENC_PREFIX):].encode("ascii")
    try:
        return _get_fernet().decrypt(token).decode("utf-8")
    except InvalidToken:
        return "[Protected]"


def blind_index(value: str) -> str:
    """Keyed HMAC-SHA256 blind index for exact lookups without storing searchable plaintext."""
    norm = (value or "").strip().lower().encode("utf-8")
    return hmac.new(_key_bytes(), norm, hashlib.sha256).hexdigest()


def hash_password(password: str) -> str:
    """Hash a user password with a per-user random salt using stdlib scrypt."""
    salt = secrets.token_bytes(16)
    dk = hashlib.scrypt(password.encode("utf-8"), salt=salt, n=16384, r=8, p=1)
    return f"scrypt${salt.hex()}${dk.hex()}"


def verify_password(password: str, stored_hash: str) -> bool:
    """Verify password against stored `scrypt$salt$hash` using constant-time compare."""
    if not password or not stored_hash:
        return False
    try:
        algo, salt_hex, dk_hex = stored_hash.split("$", 2)
        if algo != "scrypt":
            return False
        salt = bytes.fromhex(salt_hex)
        expected = bytes.fromhex(dk_hex)
        candidate = hashlib.scrypt(password.encode("utf-8"), salt=salt, n=16384, r=8, p=1)
        return hmac.compare_digest(candidate, expected)
    except Exception:
        return False


def hash_token(token: str) -> str:
    """Hash a high-entropy random access token via SHA-256 before DB storage."""
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def mask_phone(phone: str) -> str:
    """Mask phone middle digits while preserving last 4 digits for recognition."""
    clean = (phone or "").strip()
    if len(clean) <= 4:
        return "****"
    return f"{'*' * max(4, len(clean) - 4)}{clean[-4:]}"


def mask_email(email: str) -> str:
    """Mask email local-part while keeping domain recognizable."""
    clean = (email or "").strip()
    if "@" not in clean:
        return clean
    local, domain = clean.split("@", 1)
    head = local[:1] if local else ""
    return f"{head}***@{domain}"
