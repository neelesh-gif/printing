"""Unified launcher running both Kagazline Press portals side-by-side with hardened defaults."""

import os
import threading
import uvicorn

from shared import db, env_loader


def main() -> None:
    env_loader.load_dotenv()
    db.init_db()
    customer_port = int(os.environ.get("KAGAZLINE_CUSTOMER_PORT", "5000"))
    admin_port = int(os.environ.get("KAGAZLINE_ADMIN_PORT", "5001"))
    admin_user = os.environ.get("KAGAZLINE_ADMIN_USER", "admin").strip()
    has_admin_auth = bool(
        os.environ.get("KAGAZLINE_ADMIN_PASS_HASH", "").strip()
        or os.environ.get("KAGAZLINE_ADMIN_PASS", "").strip()
    )

    print("\n" + "=" * 62, flush=True)
    print("  DAVALATH PRINTERS — BOTH WEBSITES RUNNING", flush=True)
    print(f"  Customer Website : http://127.0.0.1:{customer_port}", flush=True)
    print(f"  Admin Website    : http://127.0.0.1:{admin_port}", flush=True)
    print(f"  Admin Account    : user='{admin_user}' | env_auth={'OK' if has_admin_auth else 'UNCONFIGURED'}", flush=True)
    print("=" * 62 + "\n", flush=True)

    admin_cfg = uvicorn.Config(
        "admin_app:app",
        host="127.0.0.1",
        port=admin_port,
        log_level="warning",
        server_header=False,
    )
    admin_srv = uvicorn.Server(admin_cfg)

    t_admin = threading.Thread(target=admin_srv.run, daemon=True)
    t_admin.start()

    uvicorn.run(
        "customer_app:app",
        host="127.0.0.1",
        port=customer_port,
        log_level="warning",
        server_header=False,
    )


if __name__ == "__main__":
    main()
