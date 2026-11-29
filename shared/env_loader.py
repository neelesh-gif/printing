"""Zero-dependency `.env` loader that preserves test isolation and explicit env overrides."""

import os
import sys
from pathlib import Path
from typing import Optional

BASE_DIR = Path(__file__).resolve().parent.parent


def load_dotenv(env_path: Optional[Path] = None) -> None:
    """Populate unset environment variables from `.env` outside pytest runs."""
    if "pytest" in sys.modules or os.environ.get("PYTEST_CURRENT_TEST"):
        return

    target = env_path or (BASE_DIR / ".env")
    if not target.is_file():
        return

    explicit_admin_pass = bool(os.environ.get("KAGAZLINE_ADMIN_PASS", "").strip())
    for raw_line in target.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, val = line.split("=", 1)
        key = key.strip()
        val = val.strip()
        if not key:
            continue
        if len(val) >= 2 and ((val[0] == val[-1] == '"') or (val[0] == val[-1] == "'")):
            val = val[1:-1]
        if key == "KAGAZLINE_ADMIN_PASS_HASH" and explicit_admin_pass:
            continue
        os.environ.setdefault(key, val)
