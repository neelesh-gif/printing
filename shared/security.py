"""Security helpers: rate limiting, CSRF/CORS, headers, file signatures, input sanitization."""

from collections import deque
import hashlib
import hmac
import math
import os
from pathlib import Path
import re
import secrets
import threading
import time
from typing import Deque, Dict, List, Optional, Tuple
from urllib.parse import unquote, urlsplit

from fastapi import HTTPException, Request, Response
from fastapi.responses import JSONResponse

from . import pii_crypto

SAFE_ORDER_ID_RE = re.compile(r"^KL-[0-9]{8}-[A-F0-9]{6}$")
SAFE_TICKET_ID_RE = re.compile(r"^SUP-[0-9]{8}-[A-F0-9]{6}$")

_CONTROL_INLINE_RE = re.compile(r"[\x00-\x1f\x7f]")
_CONTROL_MULTI_RE = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")
_HTML_TAG_RE = re.compile(r"<[^>]*?>")

SAFE_MIME_BY_EXT: Dict[str, str] = {
    ".pdf": "application/pdf",
    ".doc": "application/msword",
    ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ".ppt": "application/vnd.ms-powerpoint",
    ".pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    ".xls": "application/vnd.ms-excel",
    ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    ".txt": "text/plain; charset=utf-8",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
    ".tiff": "image/tiff",
}

_BLOCKED_EXACT_PATHS = {
    "/requirements.txt",
    "/package.json",
    "/package-lock.json",
    "/tsconfig.json",
    "/vite.config.ts",
    "/start_kagazline.bat",
    "/readme.md",
    "/run_all.py",
    "/customer_app.py",
    "/admin_app.py",
}
_BLOCKED_PREFIXES = ("/data/", "/shared/", "/tests/", "/web/src/", "/landing/")
_BLOCKED_SUFFIXES = (
    ".env",
    ".db",
    ".db-wal",
    ".db-shm",
    ".sqlite",
    ".sqlite3",
    ".key",
    ".pem",
    ".secret",
    ".py",
    ".pyc",
    ".log",
    ".bak",
    ".sql",
    ".tmp",
)

# Ephemeral random dummy scrypt hash used solely for constant-time failure paths.
_DUMMY_SCRYPT_HASH = pii_crypto.hash_password(secrets.token_hex(24))


def is_debug_mode() -> bool:
    """Return True only when KAGAZLINE_DEBUG=true is explicitly set."""
    return os.environ.get("KAGAZLINE_DEBUG", "").strip().lower() in ("1", "true", "yes")


def allowed_origins(env_var: str, defaults: List[str]) -> List[str]:
    """Parse explicit allowed origins from environment, stripping invalid wildcards."""
    raw = os.environ.get(env_var, "").strip()
    if not raw:
        return list(defaults)
    parsed: List[str] = []
    for item in raw.split(","):
        origin = item.strip().rstrip("/")
        if not origin or origin == "*":
            continue
        if origin.startswith(("http://", "https://")) and origin not in parsed:
            parsed.append(origin)
    return parsed or list(defaults)


def sanitize_text(value: Optional[str], *, max_len: int = 300, multiline: bool = False) -> str:
    """Normalize whitespace, strip control bytes & HTML tags to block stored XSS."""
    raw = (value or "").replace("\r\n", "\n").replace("\r", "\n")
    if multiline:
        cleaned = _CONTROL_MULTI_RE.sub("", raw)
    else:
        cleaned = _CONTROL_INLINE_RE.sub(" ", raw)
        cleaned = re.sub(r"\s{2,}", " ", cleaned)
    cleaned = _HTML_TAG_RE.sub("", cleaned).replace("<", "").replace(">", "")
    return cleaned.strip()[:max_len]


def validate_password_strength(password: str) -> None:
    """Enforce password length (8-128 chars) and basic alphanumeric mix."""
    if len(password) < 8 or len(password) > 128:
        raise ValueError("Password must be between 8 and 128 characters long.")
    if not re.search(r"[A-Za-z]", password) or not re.search(r"[0-9]", password):
        raise ValueError("Password must include at least one letter and one number.")


def verify_admin_credentials(username: str, password: str) -> bool:
    """Verify admin login against env scrypt hash or explicit runtime secret in constant time."""
    if len(username) > 128 or len(password) > 128 or not username or not password:
        pii_crypto.verify_password(password or "x", _DUMMY_SCRYPT_HASH)
        return False

    expected_user = os.environ.get("KAGAZLINE_ADMIN_USER", "admin").strip()
    explicit_pass = os.environ.get("KAGAZLINE_ADMIN_PASS", "").strip()
    pass_hash = os.environ.get("KAGAZLINE_ADMIN_PASS_HASH", "").strip()

    if not expected_user or (not pass_hash and not explicit_pass):
        raise HTTPException(503, "Admin credentials are not configured on this server.")

    user_ok = hmac.compare_digest(
        hashlib.sha256(username.strip().encode("utf-8")).digest(),
        hashlib.sha256(expected_user.encode("utf-8")).digest(),
    )

    if explicit_pass:
        # Digest comparison keeps comparison constant-length regardless of password length.
        pwd_ok = hmac.compare_digest(
            hashlib.sha256(password.encode("utf-8")).digest(),
            hashlib.sha256(explicit_pass.encode("utf-8")).digest(),
        )
    else:
        target_hash = pass_hash if user_ok else _DUMMY_SCRYPT_HASH
        pwd_ok = pii_crypto.verify_password(password, target_hash)

    return bool(user_ok and pwd_ok)


def verify_file_signature(filename: str, content: bytes) -> None:
    """Validate uploaded file bytes match declared safe document or image signatures."""
    ext = Path(filename).suffix.lower()
    head = content[:16]
    if ext == ".pdf":
        # Reject HTML or script smuggling disguised as .pdf.
        stripped = content[:256].lstrip().lower()
        if not content[:32].lstrip().startswith(b"%PDF-") or b"<script" in stripped or stripped.startswith(b"<html"):
            raise ValueError("Uploaded PDF signature is invalid.")
        return
    if ext == ".png":
        if not head.startswith(b"\x89PNG\r\n\x1a\n"):
            raise ValueError("Uploaded PNG signature is invalid.")
        return
    if ext in (".jpg", ".jpeg"):
        if not head.startswith(b"\xff\xd8\xff"):
            raise ValueError("Uploaded JPEG signature is invalid.")
        return
    if ext == ".webp":
        if len(head) < 12 or head[:4] != b"RIFF" or head[8:12] != b"WEBP":
            raise ValueError("Uploaded WebP signature is invalid.")
        return
    if ext == ".tiff":
        if not head.startswith((b"II*\x00", b"MM\x00*")):
            raise ValueError("Uploaded TIFF signature is invalid.")
        return
    if ext in (".docx", ".pptx", ".xlsx"):
        if not head.startswith((b"PK\x03\x04", b"PK\x05\x06")):
            raise ValueError(f"Uploaded {ext.upper()} container signature is invalid.")
        return
    if ext in (".doc", ".ppt", ".xls"):
        if not head.startswith(b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1"):
            raise ValueError(f"Uploaded {ext.upper()} document signature is invalid.")
        return
    if ext == ".txt":
        if b"\x00" in content[:4096]:
            raise ValueError("Plain-text file contains invalid binary data.")
        try:
            sample = content[:4096].decode("utf-8")
        except UnicodeDecodeError as exc:
            raise ValueError("Plain-text file must be valid UTF-8 text.") from exc
        low = sample.lower()
        if "<script" in low or "<html" in low:
            raise ValueError("HTML/script markup is not allowed in uploaded text documents.")
        return
    raise ValueError("Unsupported file extension.")


def client_ip(request: Request) -> str:
    """Resolve client IP safely without trusting spoofable X-Forwarded-For unless configured."""
    if os.environ.get("KAGAZLINE_TRUST_PROXY", "").strip().lower() in ("1", "true", "yes"):
        fwd = request.headers.get("x-forwarded-for", "").split(",")[0].strip()
        if fwd:
            return fwd[:64]
    if request.client and request.client.host:
        return request.client.host[:64]
    return "unknown"


class SlidingRateLimiter:
    """Bounded in-memory sliding-window rate limiter protecting auth and mutation endpoints."""

    def __init__(self, max_keys: int = 5000) -> None:
        self._lock = threading.Lock()
        self._buckets: Dict[Tuple[str, str], Deque[float]] = {}
        self._max_keys = max_keys

    def reset(self) -> None:
        with self._lock:
            self._buckets.clear()

    def check(
        self,
        request: Request,
        bucket: str,
        *,
        max_calls: int,
        window_sec: int,
        extra_key: str = "",
    ) -> None:
        now = time.monotonic()
        cutoff = now - window_sec
        ident = client_ip(request)
        if extra_key:
            ident = f"{ident}:{extra_key.strip().lower()[:80]}"
        key = (bucket, ident)
        with self._lock:
            if key not in self._buckets and len(self._buckets) >= self._max_keys:
                oldest = next(iter(self._buckets))
                self._buckets.pop(oldest, None)
            q = self._buckets.setdefault(key, deque())
            while q and q[0] <= cutoff:
                q.popleft()
            if len(q) >= max_calls:
                retry = max(1, math.ceil(q[0] + window_sec - now))
                raise HTTPException(
                    status_code=429,
                    detail="Too many requests. Please wait a moment before trying again.",
                    headers={"Retry-After": str(retry)},
                )
            q.append(now)


rate_limiter = SlidingRateLimiter()


def is_blocked_exposed_path(raw_path: str) -> bool:
    """Return True if path attempts traversal or targets hidden/config/database/source files."""
    decoded = unquote(raw_path or "")
    low = decoded.lower().replace("\\", "/")
    if ".." in low or "\x00" in low:
        return True
    segments = [seg for seg in low.split("/") if seg]
    if any(seg.startswith(".") for seg in segments):
        return True
    if low in _BLOCKED_EXACT_PATHS:
        return True
    if any(low.startswith(pref) for pref in _BLOCKED_PREFIXES):
        return True
    if any(low.endswith(suf) for suf in _BLOCKED_SUFFIXES):
        return True
    return False


def enforce_csrf_origin(request: Request, allowed_set: set[str]) -> Optional[JSONResponse]:
    """Validate browser Origin/Referer headers on state-changing requests against allowed origins."""
    if request.method.upper() not in ("POST", "PUT", "PATCH", "DELETE"):
        return None
    origin = request.headers.get("origin", "").strip().rstrip("/")
    referer = request.headers.get("referer", "").strip()
    if not origin and referer:
        parts = urlsplit(referer)
        if parts.scheme and parts.netloc:
            origin = f"{parts.scheme}://{parts.netloc}".lower()
    if not origin:
        return None
    norm_origin = origin.lower()
    req_scheme = "https" if (request.url.scheme == "https" or request.headers.get("x-forwarded-proto") == "https") else "http"
    host = request.headers.get("host", "").strip().lower()
    self_origin = f"{req_scheme}://{host}" if host else ""
    if norm_origin in allowed_set or (self_origin and norm_origin == self_origin):
        return None
    return JSONResponse(status_code=403, content={"detail": "Cross-origin request rejected."})


def apply_security_headers(request: Request, response: Response) -> None:
    """Attach hardened security response headers across HTML, API, and static assets."""
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("X-Frame-Options", "DENY")
    response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
    response.headers.setdefault(
        "Permissions-Policy",
        "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
    )
    response.headers.setdefault("Cross-Origin-Opener-Policy", "same-origin")
    response.headers.setdefault("Cross-Origin-Resource-Policy", "same-origin")
    response.headers.setdefault(
        "Content-Security-Policy",
        "default-src 'self'; "
        "script-src 'self' "
        "'sha256-tLacyvDXM7iOBdrKicHZHGDOpIjXw5dTwO25l/lTFaI=' "
        "'sha256-1bYHHe3SE5ji7T/2HhIPPaOd3hoICy83QpaTDL+iRYk='; "
        "style-src 'self' 'unsafe-inline'; "
        "font-src 'self'; "
        "img-src 'self' data: blob:; "
        "connect-src 'self'; "
        "object-src 'none'; "
        "base-uri 'self'; "
        "frame-ancestors 'none'; "
        "form-action 'self'",
    )
    is_https = request.url.scheme == "https" or request.headers.get("x-forwarded-proto") == "https"
    if is_https:
        response.headers.setdefault("Strict-Transport-Security", "max-age=31536000; includeSubDomains")


def harden_file_permissions(path: Path, is_dir: bool = False) -> None:
    """Restrict local permission bits on keys, databases, and upload directories."""
    try:
        os.chmod(path, 0o700 if is_dir else 0o600)
    except OSError:
        pass


def main_cli() -> None:
    import argparse
    from cryptography.fernet import Fernet

    parser = argparse.ArgumentParser(description="Kagazline Press cryptographic security utility")
    parser.add_argument("--hash-password", metavar="PASSWORD", help="Generate a salted scrypt password hash for .env")
    parser.add_argument("--gen-keys", action="store_true", help="Generate fresh HMAC secrets and Fernet PII key")
    args = parser.parse_args()
    if args.hash_password:
        print(pii_crypto.hash_password(args.hash_password))
    if args.gen_keys:
        print(f"KAGAZLINE_CUSTOMER_SECRET={secrets.token_hex(32)}")
        print(f"KAGAZLINE_ADMIN_SECRET={secrets.token_hex(32)}")
        print(f"KAGAZLINE_PII_KEY={Fernet.generate_key().decode('ascii')}")


if __name__ == "__main__":
    main_cli()
