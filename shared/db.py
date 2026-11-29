"""SQLite order repository and safe uploaded document storage for Kagazline Press."""

import hmac
import json
import os
import re
import secrets
import sqlite3
import threading
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

from . import pii_crypto, security
from .pricing import ORDER_STATUSES

BASE_DIR = Path(__file__).resolve().parent.parent
ALLOWED_EXTENSIONS = {
    ".pdf",
    ".doc",
    ".docx",
    ".ppt",
    ".pptx",
    ".xls",
    ".xlsx",
    ".txt",
    ".png",
    ".jpg",
    ".jpeg",
    ".webp",
    ".tiff",
}
MAX_UPLOAD_BYTES = 50 * 1024 * 1024  # 50 MB
SUPPORT_STATUSES = ["Open", "In Progress", "Resolved"]


def data_dir() -> Path:
    root = Path(os.environ.get("KAGAZLINE_DATA_DIR") or (BASE_DIR / "data"))
    root.mkdir(parents=True, exist_ok=True)
    security.harden_file_permissions(root, is_dir=True)
    return root


def uploads_dir() -> Path:
    up = data_dir() / "uploads"
    up.mkdir(parents=True, exist_ok=True)
    security.harden_file_permissions(up, is_dir=True)
    return up


def db_path() -> Path:
    return data_dir() / "orders.db"


_DB_INIT_LOCK = threading.Lock()
PRIVACY_REQUEST_STATUSES = ["Pending", "Completed"]


def _ensure_table_columns(conn: sqlite3.Connection, table: str, cols: Dict[str, str]) -> None:
    """Safely add new columns to existing SQLite tables without data loss."""
    existing = {row[1] for row in conn.execute(f"PRAGMA table_info({table});").fetchall()}
    for col_name, ddl in cols.items():
        if col_name not in existing:
            conn.execute(f"ALTER TABLE {table} ADD COLUMN {col_name} {ddl};")


def _connect() -> sqlite3.Connection:
    conn = sqlite3.connect(str(db_path()), timeout=15.0, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA busy_timeout=15000;")
    conn.execute("PRAGMA foreign_keys=ON;")
    return conn


def init_db() -> None:
    """Ensure SQLite tables and indexes exist safely across concurrent startup."""
    with _DB_INIT_LOCK:
        for attempt in range(6):
            try:
                with _connect() as conn:
                    conn.execute("PRAGMA journal_mode=WAL;")
                    conn.execute(
                        """
                        CREATE TABLE IF NOT EXISTS orders (
                            id TEXT PRIMARY KEY,
                            created_at TEXT NOT NULL,
                            updated_at TEXT NOT NULL,
                            status TEXT NOT NULL,
                            product_type_id TEXT NOT NULL DEFAULT 'sheets',
                            product_type_name TEXT NOT NULL DEFAULT 'Sheets / Loose Documents',
                            sheets INTEGER NOT NULL,
                            material_id TEXT NOT NULL,
                            material_name TEXT NOT NULL,
                            size_id TEXT NOT NULL,
                            size_name TEXT NOT NULL,
                            binding_id TEXT NOT NULL,
                            binding_name TEXT NOT NULL,
                            color_mode_id TEXT NOT NULL,
                            color_mode_name TEXT NOT NULL,
                            print_side_id TEXT NOT NULL,
                            print_side_name TEXT NOT NULL,
                            delivery_mode_id TEXT NOT NULL,
                            delivery_mode_name TEXT NOT NULL,
                            document_original_name TEXT NOT NULL,
                            document_stored_name TEXT NOT NULL,
                            document_size_bytes INTEGER NOT NULL,
                            document_content_type TEXT NOT NULL,
                            custom_instructions TEXT NOT NULL DEFAULT '',
                            customer_name TEXT NOT NULL,
                            customer_phone TEXT NOT NULL,
                            customer_email TEXT NOT NULL DEFAULT '',
                            address_line TEXT NOT NULL,
                            city TEXT NOT NULL,
                            state TEXT NOT NULL,
                            postal_code TEXT NOT NULL,
                            estimated_cost REAL NOT NULL,
                            cost_breakdown_json TEXT NOT NULL,
                            payment_method_id TEXT NOT NULL DEFAULT '',
                            payment_method_name TEXT NOT NULL DEFAULT '',
                            payment_status TEXT NOT NULL DEFAULT 'Awaiting Selection',
                            admin_notes TEXT NOT NULL DEFAULT '',
                            payment_completed INTEGER NOT NULL DEFAULT 0,
                            paid_amount REAL NOT NULL DEFAULT 0.0,
                            balance_on_delivery REAL NOT NULL DEFAULT 0.0,
                            payment_txn_ref TEXT NOT NULL DEFAULT '',
                            receipt_number TEXT NOT NULL DEFAULT '',
                            online_advance_channel TEXT NOT NULL DEFAULT '',
                            customer_id TEXT NOT NULL DEFAULT '',
                            access_token_hash TEXT NOT NULL DEFAULT ''
                        );
                        """
                    )
                    conn.execute("CREATE INDEX IF NOT EXISTS idx_orders_created_at ON orders(created_at DESC);")
                    conn.execute("CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status);")
                    conn.execute(
                        """
                        CREATE TABLE IF NOT EXISTS customers (
                            id TEXT PRIMARY KEY,
                            created_at TEXT NOT NULL,
                            updated_at TEXT NOT NULL,
                            name TEXT NOT NULL,
                            phone TEXT NOT NULL,
                            email TEXT NOT NULL UNIQUE,
                            avatar_url TEXT NOT NULL,
                            email_hash TEXT NOT NULL DEFAULT '',
                            password_hash TEXT NOT NULL DEFAULT ''
                        );
                        """
                    )
                    conn.execute(
                        "CREATE UNIQUE INDEX IF NOT EXISTS idx_customers_email_hash ON customers(email_hash) WHERE email_hash != '';"
                    )
                    conn.execute(
                        """
                        CREATE TABLE IF NOT EXISTS support_tickets (
                            id TEXT PRIMARY KEY,
                            created_at TEXT NOT NULL,
                            name TEXT NOT NULL,
                            phone TEXT NOT NULL DEFAULT '',
                            email TEXT NOT NULL DEFAULT '',
                            topic TEXT NOT NULL,
                            message TEXT NOT NULL,
                            status TEXT NOT NULL DEFAULT 'Open'
                        );
                        """
                    )
                    conn.execute(
                        """
                        CREATE TABLE IF NOT EXISTS feedbacks (
                            id TEXT PRIMARY KEY,
                            created_at TEXT NOT NULL,
                            name TEXT NOT NULL,
                            email TEXT NOT NULL DEFAULT '',
                            rating INTEGER NOT NULL,
                            category TEXT NOT NULL,
                            message TEXT NOT NULL
                        );
                        """
                    )
                    conn.execute(
                        """
                        CREATE TABLE IF NOT EXISTS privacy_requests (
                            id TEXT PRIMARY KEY,
                            created_at TEXT NOT NULL,
                            updated_at TEXT NOT NULL,
                            request_type TEXT NOT NULL,
                            customer_id TEXT NOT NULL DEFAULT '',
                            order_id TEXT NOT NULL DEFAULT '',
                            requester_name TEXT NOT NULL DEFAULT '',
                            requester_email TEXT NOT NULL DEFAULT '',
                            email_hash TEXT NOT NULL DEFAULT '',
                            reason TEXT NOT NULL DEFAULT '',
                            status TEXT NOT NULL DEFAULT 'Pending'
                        );
                        """
                    )
                    conn.execute(
                        """
                        CREATE TABLE IF NOT EXISTS email_unsubscribes (
                            email_hash TEXT PRIMARY KEY,
                            unsubscribed_at TEXT NOT NULL,
                            source TEXT NOT NULL DEFAULT 'user'
                        );
                        """
                    )
                    _ensure_table_columns(
                        conn,
                        "orders",
                        {
                            "privacy_consent_at": "TEXT NOT NULL DEFAULT ''",
                            "age_confirmed": "INTEGER NOT NULL DEFAULT 0",
                        },
                    )
                    _ensure_table_columns(
                        conn,
                        "customers",
                        {
                            "privacy_consent_at": "TEXT NOT NULL DEFAULT ''",
                            "age_confirmed": "INTEGER NOT NULL DEFAULT 0",
                            "email_unsubscribed": "INTEGER NOT NULL DEFAULT 0",
                            "marketing_opt_in": "INTEGER NOT NULL DEFAULT 0",
                        },
                    )
                    conn.commit()
                security.harden_file_permissions(db_path())
                return
            except sqlite3.OperationalError as exc:
                if "locked" in str(exc).lower() and attempt < 5:
                    time.sleep(0.15 * (attempt + 1))
                    continue
                raise


def sanitize_filename(raw_name: str) -> str:
    """Keep a safe basename without path traversal or OS-illegal characters."""
    base = Path((raw_name or "document.pdf").replace("\\", "/")).name
    cleaned = re.sub(r"[^A-Za-z0-9._\- ]+", "_", base).strip(" .")
    return cleaned[:120] or "document.pdf"


def save_uploaded_document(original_filename: str, content: bytes) -> Tuple[str, str, int]:
    """Validate and atomically store uploaded document bytes; returns (original_name, stored_name, size)."""
    if not content:
        raise ValueError("Uploaded document is empty. Please choose a valid file.")
    if len(content) > MAX_UPLOAD_BYTES:
        raise ValueError("Document exceeds the 50 MB upload limit.")

    safe_orig = sanitize_filename(original_filename)
    ext = Path(safe_orig).suffix.lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise ValueError(
            f"Unsupported file format '{ext or 'unknown'}'. Allowed: PDF, DOCX, PPTX, XLSX, TXT, PNG, JPG, WEBP, TIFF."
        )
    security.verify_file_signature(safe_orig, content)

    stored_name = f"{datetime.now(timezone.utc).strftime('%Y%m%d%H%M%S')}_{secrets.token_hex(4)}_{safe_orig}"
    target = uploads_dir() / stored_name
    tmp = uploads_dir() / f".{stored_name}.tmp"
    tmp.write_bytes(content)

    # Retry replace cleanly on Windows/OneDrive file locks.
    for attempt in range(5):
        try:
            os.replace(tmp, target)
            security.harden_file_permissions(target)
            return safe_orig, stored_name, len(content)
        except PermissionError:
            if attempt == 4:
                target.write_bytes(content)
                security.harden_file_permissions(target)
                tmp.unlink(missing_ok=True)
                return safe_orig, stored_name, len(content)
            time.sleep(0.1 * (attempt + 1))

    security.harden_file_permissions(target)
    return safe_orig, stored_name, len(content)


def generate_order_id() -> str:
    stamp = datetime.now().strftime("%Y%m%d")
    code = secrets.token_hex(3).upper()
    return f"KL-{stamp}-{code}"


def _row_to_dict(row: sqlite3.Row) -> Dict[str, Any]:
    d = dict(row)
    try:
        d["cost_breakdown"] = json.loads(d.pop("cost_breakdown_json"))
    except Exception:
        d["cost_breakdown"] = {}
    d.pop("access_token_hash", None)
    d["customer_phone"] = pii_crypto.decrypt_str(d.get("customer_phone"))
    d["customer_email"] = pii_crypto.decrypt_str(d.get("customer_email"))
    d["address_line"] = pii_crypto.decrypt_str(d.get("address_line"))
    d["payment_completed"] = bool(d.get("payment_completed", 0))
    total = float(d.get("estimated_cost", 0.0))
    if not d["payment_completed"] and float(d.get("paid_amount", 0.0)) == 0.0:
        d["balance_on_delivery"] = round(total, 2)
    return d


def create_order(record: Dict[str, Any]) -> Dict[str, Any]:
    init_db()
    now_iso = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    order_id = generate_order_id()
    raw_access_token = secrets.token_urlsafe(24)
    access_token_hash = pii_crypto.hash_token(raw_access_token)
    breakdown_json = json.dumps(record["cost_breakdown"], ensure_ascii=False)

    with _connect() as conn:
        conn.execute(
            """
            INSERT INTO orders (
                id, created_at, updated_at, status,
                product_type_id, product_type_name, sheets, material_id, material_name, size_id, size_name,
                binding_id, binding_name, color_mode_id, color_mode_name,
                print_side_id, print_side_name, delivery_mode_id, delivery_mode_name,
                document_original_name, document_stored_name, document_size_bytes, document_content_type,
                custom_instructions, customer_name, customer_phone, customer_email,
                address_line, city, state, postal_code,
                estimated_cost, cost_breakdown_json,
                payment_method_id, payment_method_name, payment_status, admin_notes,
                customer_id, access_token_hash, privacy_consent_at, age_confirmed
            ) VALUES (
                ?, ?, ?, ?,
                ?, ?, ?, ?, ?, ?, ?,
                ?, ?, ?, ?,
                ?, ?, ?, ?,
                ?, ?, ?, ?,
                ?, ?, ?, ?,
                ?, ?, ?, ?,
                ?, ?,
                ?, ?, ?, ?,
                ?, ?, ?, ?
            );
            """,
            (
                order_id,
                now_iso,
                now_iso,
                "Pending Payment",
                record.get("product_type_id", "sheets"),
                record.get("product_type_name", "Sheets / Loose Documents"),
                int(record["sheets"]),
                record["material_id"],
                record["material_name"],
                record["size_id"],
                record["size_name"],
                record["binding_id"],
                record["binding_name"],
                record["color_mode_id"],
                record["color_mode_name"],
                record["print_side_id"],
                record["print_side_name"],
                record["delivery_mode_id"],
                record["delivery_mode_name"],
                record["document_original_name"],
                record["document_stored_name"],
                int(record["document_size_bytes"]),
                record["document_content_type"],
                record["custom_instructions"],
                record["customer_name"],
                pii_crypto.encrypt_str(record["customer_phone"]),
                pii_crypto.encrypt_str(record["customer_email"]),
                pii_crypto.encrypt_str(record["address_line"]),
                record["city"],
                record["state"],
                record["postal_code"],
                float(record["estimated_cost"]),
                breakdown_json,
                "",
                "",
                "Awaiting Selection",
                "",
                record.get("customer_id", ""),
                access_token_hash,
                record.get("privacy_consent_at") or now_iso,
                1 if record.get("age_confirmed", True) else 0,
            ),
        )
        conn.commit()
    created = get_order(order_id)  # type: ignore[return-value]
    created["_raw_access_token"] = raw_access_token
    return created


def get_order(order_id: str) -> Optional[Dict[str, Any]]:
    init_db()
    with _connect() as conn:
        row = conn.execute("SELECT * FROM orders WHERE id = ?", (order_id,)).fetchone()
    return _row_to_dict(row) if row else None


def verify_order_access_token(order_id: str, raw_token: str) -> bool:
    """Verify per-order secret token against SHA-256 hash stored in SQLite."""
    if not raw_token:
        return False
    init_db()
    with _connect() as conn:
        row = conn.execute(
            "SELECT access_token_hash FROM orders WHERE id = ?;",
            (order_id,),
        ).fetchone()
    if not row or not row["access_token_hash"]:
        return False
    return hmac.compare_digest(pii_crypto.hash_token(raw_token), row["access_token_hash"])


def list_orders(
    status: Optional[str] = None,
    query: Optional[str] = None,
    only_paid: bool = False,
) -> List[Dict[str, Any]]:
    init_db()
    clauses = []
    params: List[Any] = []
    if only_paid:
        clauses.append("payment_completed = 1 AND paid_amount > 0")
    if status and status != "All":
        clauses.append("status = ?")
        params.append(status)

    where_sql = ("WHERE " + " AND ".join(clauses)) if clauses else ""
    sql = f"SELECT * FROM orders {where_sql} ORDER BY created_at DESC;"
    with _connect() as conn:
        rows = conn.execute(sql, params).fetchall()
    orders = [_row_to_dict(r) for r in rows]

    if query and query.strip():
        needle = query.strip().lower()
        orders = [
            o
            for o in orders
            if any(
                needle in str(o.get(field) or "").lower()
                for field in (
                    "id",
                    "customer_name",
                    "customer_phone",
                    "customer_email",
                    "document_original_name",
                    "city",
                )
            )
        ]
    return orders


def set_payment_method(
    order_id: str,
    method_id: str,
    method_name: str,
    complete_payment: bool = True,
    online_advance_channel: str = "",
) -> Optional[Dict[str, Any]]:
    init_db()
    now_iso = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    with _connect() as conn:
        existing = conn.execute(
            "SELECT estimated_cost, payment_txn_ref, receipt_number FROM orders WHERE id = ?;",
            (order_id,),
        ).fetchone()
        if not existing:
            return None

        total = round(float(existing["estimated_cost"]), 2)
        if method_id == "cod":
            due_online = round(total * 0.50, 2)
            balance = round(total - due_online, 2)
            channel = (online_advance_channel or "UPI / Instant QR").strip()
            if complete_payment:
                paid_amount = due_online
                balance_on_delivery = balance
                pay_status = f"50% Advance Paid Online ({channel}) · ₹{balance:,.2f} Due on Delivery"
                payment_completed = 1
            else:
                paid_amount = 0.0
                balance_on_delivery = total
                pay_status = f"Awaiting 50% Online Advance (₹{due_online:,.2f})"
                payment_completed = 0
        else:
            channel = method_name
            if complete_payment:
                paid_amount = total
                balance_on_delivery = 0.0
                pay_status = f"Paid Online ({method_name})"
                payment_completed = 1
            else:
                paid_amount = 0.0
                balance_on_delivery = total
                pay_status = f"Awaiting Online Payment ({method_name})"
                payment_completed = 0

        txn_ref = existing["payment_txn_ref"] or ""
        rec_no = existing["receipt_number"] or ""
        if payment_completed:
            if not txn_ref:
                txn_ref = f"KL-TXN-{secrets.token_hex(4).upper()}"
            if not rec_no:
                rec_no = f"REC-{order_id}"

        conn.execute(
            """
            UPDATE orders
               SET payment_method_id = ?,
                   payment_method_name = ?,
                   payment_status = ?,
                   payment_completed = ?,
                   paid_amount = ?,
                   balance_on_delivery = ?,
                   payment_txn_ref = ?,
                   receipt_number = ?,
                   online_advance_channel = ?,
                   status = CASE
                       WHEN ? = 1 AND status = 'Pending Payment' THEN 'Confirmed'
                       ELSE status
                   END,
                   updated_at = ?
             WHERE id = ?;
            """,
            (
                method_id,
                method_name,
                pay_status,
                payment_completed,
                paid_amount,
                balance_on_delivery,
                txn_ref,
                rec_no,
                channel,
                payment_completed,
                now_iso,
                order_id,
            ),
        )
        conn.commit()
    return get_order(order_id)


def update_order_admin(
    order_id: str,
    status: Optional[str] = None,
    admin_notes: Optional[str] = None,
) -> Optional[Dict[str, Any]]:
    init_db()
    updates = []
    params: List[Any] = []
    if status is not None:
        if status not in ORDER_STATUSES:
            raise ValueError(f"Unsupported status: {status}")
        updates.append("status = ?")
        params.append(status)
    if admin_notes is not None:
        updates.append("admin_notes = ?")
        params.append(admin_notes.strip())
    if not updates:
        return get_order(order_id)

    now_iso = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    updates.append("updated_at = ?")
    params.append(now_iso)
    params.append(order_id)

    with _connect() as conn:
        cur = conn.execute(f"UPDATE orders SET {', '.join(updates)} WHERE id = ?;", params)
        conn.commit()
        if cur.rowcount == 0:
            return None
    return get_order(order_id)


def resolve_document_path(order: Dict[str, Any]) -> Optional[Path]:
    """Safely resolve uploaded document inside uploads_dir() preventing traversal."""
    stored = order.get("document_stored_name") or ""
    if not stored:
        return None
    base = uploads_dir().resolve()
    candidate = (base / stored).resolve()
    if candidate.parent != base or not candidate.is_file():
        return None
    return candidate


def _now_utc_iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def _customer_row_to_dict(row: sqlite3.Row) -> Dict[str, Any]:
    d = dict(row)
    d["phone"] = pii_crypto.decrypt_str(d.get("phone"))
    d["email"] = pii_crypto.decrypt_str(d.get("email"))
    d["age_confirmed"] = bool(d.get("age_confirmed", 0))
    d["email_unsubscribed"] = bool(d.get("email_unsubscribed", 0))
    d["marketing_opt_in"] = bool(d.get("marketing_opt_in", 0))
    d.pop("password_hash", None)
    d.pop("email_hash", None)
    return d


def register_customer(
    name: str,
    phone: str,
    email: str,
    password: str,
    avatar_url: str,
    age_confirmed: bool = True,
    marketing_opt_in: bool = False,
) -> Dict[str, Any]:
    """Register a password-protected customer profile with encrypted phone & email."""
    init_db()
    now_iso = _now_utc_iso()
    norm_email = email.strip().lower()
    email_hash = pii_crypto.blind_index(norm_email)
    pw_hash = pii_crypto.hash_password(password)

    with _connect() as conn:
        existing = conn.execute(
            "SELECT id FROM customers WHERE email_hash = ? OR LOWER(email) = ?;",
            (email_hash, norm_email),
        ).fetchone()
        if existing:
            raise ValueError("An account with this email already exists. Please sign in with your password.")

        cust_id = f"CUST-{secrets.token_hex(4).upper()}"
        conn.execute(
            """
            INSERT INTO customers (
                id, created_at, updated_at, name, phone, email, avatar_url, email_hash, password_hash,
                privacy_consent_at, age_confirmed, email_unsubscribed, marketing_opt_in
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?);
            """,
            (
                cust_id,
                now_iso,
                now_iso,
                name.strip(),
                pii_crypto.encrypt_str(phone.strip()),
                pii_crypto.encrypt_str(norm_email),
                avatar_url,
                email_hash,
                pw_hash,
                now_iso,
                1 if age_confirmed else 0,
                1 if marketing_opt_in else 0,
            ),
        )
        conn.commit()
        row = conn.execute("SELECT * FROM customers WHERE id = ?;", (cust_id,)).fetchone()
        return _customer_row_to_dict(row)


def authenticate_customer(email: str, password: str) -> Optional[Dict[str, Any]]:
    """Verify email + salted scrypt password and return decrypted customer dict or None."""
    init_db()
    norm_email = email.strip().lower()
    email_hash = pii_crypto.blind_index(norm_email)
    with _connect() as conn:
        row = conn.execute(
            "SELECT * FROM customers WHERE email_hash = ? OR LOWER(email) = ?;",
            (email_hash, norm_email),
        ).fetchone()
    if not row or not row["password_hash"]:
        pii_crypto.verify_password(password or "dummy", security._DUMMY_SCRYPT_HASH)
        return None
    if not pii_crypto.verify_password(password, row["password_hash"]):
        return None
    return _customer_row_to_dict(row)


def get_customer(customer_id: str) -> Optional[Dict[str, Any]]:
    """Return decrypted customer profile by ID, or None if not found."""
    init_db()
    with _connect() as conn:
        row = conn.execute("SELECT * FROM customers WHERE id = ?;", (customer_id,)).fetchone()
    return _customer_row_to_dict(row) if row else None


def update_customer_profile(
    customer_id: str,
    name: str,
    phone: str,
    avatar_url: str,
) -> Optional[Dict[str, Any]]:
    """Update customer display name, encrypted phone, and avatar selection."""
    init_db()
    now_iso = _now_utc_iso()
    with _connect() as conn:
        conn.execute(
            """
            UPDATE customers
               SET name = ?,
                   phone = ?,
                   avatar_url = ?,
                   updated_at = ?
             WHERE id = ?;
            """,
            (name.strip(), pii_crypto.encrypt_str(phone.strip()), avatar_url, now_iso, customer_id),
        )
        conn.commit()
        row = conn.execute("SELECT * FROM customers WHERE id = ?;", (customer_id,)).fetchone()
    return _customer_row_to_dict(row) if row else None


def create_support_ticket(
    name: str,
    phone: str,
    email: str,
    topic: str,
    message: str,
) -> Dict[str, Any]:
    """Persist a customer support inquiry with encrypted phone & email at rest."""
    init_db()
    now_iso = _now_utc_iso()
    ticket_id = f"SUP-{datetime.now().strftime('%Y%m%d')}-{secrets.token_hex(3).upper()}"
    with _connect() as conn:
        conn.execute(
            """
            INSERT INTO support_tickets (id, created_at, name, phone, email, topic, message, status)
            VALUES (?, ?, ?, ?, ?, ?, ?, 'Open');
            """,
            (
                ticket_id,
                now_iso,
                name.strip(),
                pii_crypto.encrypt_str(phone.strip()),
                pii_crypto.encrypt_str(email.strip().lower()),
                topic.strip(),
                message.strip(),
            ),
        )
        conn.commit()
        row = conn.execute(
            "SELECT id, created_at, name, topic, message, status FROM support_tickets WHERE id = ?;",
            (ticket_id,),
        ).fetchone()
        return dict(row)


def create_feedback(
    name: str,
    email: str,
    rating: int,
    category: str,
    message: str,
) -> Dict[str, Any]:
    """Store customer feedback with email encrypted at rest and omitted from public output."""
    init_db()
    now_iso = _now_utc_iso()
    fb_id = f"FDB-{datetime.now().strftime('%Y%m%d')}-{secrets.token_hex(3).upper()}"
    clean_rating = max(1, min(5, int(rating)))
    with _connect() as conn:
        conn.execute(
            """
            INSERT INTO feedbacks (id, created_at, name, email, rating, category, message)
            VALUES (?, ?, ?, ?, ?, ?, ?);
            """,
            (
                fb_id,
                now_iso,
                name.strip(),
                pii_crypto.encrypt_str(email.strip().lower()),
                clean_rating,
                category.strip(),
                message.strip(),
            ),
        )
        conn.commit()
        row = conn.execute(
            "SELECT id, created_at, name, rating, category, message FROM feedbacks WHERE id = ?;",
            (fb_id,),
        ).fetchone()
        return dict(row)


def list_feedbacks(limit: int = 10) -> List[Dict[str, Any]]:
    """Return recent public feedback entries newest-first without exposing emails."""
    init_db()
    with _connect() as conn:
        rows = conn.execute(
            "SELECT id, created_at, name, rating, category, message FROM feedbacks ORDER BY created_at DESC LIMIT ?;",
            (max(1, min(50, int(limit))),),
        ).fetchall()
        return [dict(r) for r in rows]


def list_support_tickets_admin(limit: int = 100) -> List[Dict[str, Any]]:
    """Return all support tickets newest-first with decrypted customer phone/email for admin staff."""
    init_db()
    with _connect() as conn:
        rows = conn.execute(
            "SELECT * FROM support_tickets ORDER BY created_at DESC LIMIT ?;",
            (max(1, min(200, int(limit))),),
        ).fetchall()
    out: List[Dict[str, Any]] = []
    for r in rows:
        d = dict(r)
        d["phone"] = pii_crypto.decrypt_str(d.get("phone"))
        d["email"] = pii_crypto.decrypt_str(d.get("email"))
        out.append(d)
    return out


def update_support_ticket_status(ticket_id: str, status: str) -> Optional[Dict[str, Any]]:
    """Update support ticket status safely for authenticated admin operators."""
    if status not in SUPPORT_STATUSES:
        raise ValueError(f"Unsupported support status: {status}")
    init_db()
    with _connect() as conn:
        cur = conn.execute(
            "UPDATE support_tickets SET status = ? WHERE id = ?;",
            (status, ticket_id),
        )
        conn.commit()
        if cur.rowcount == 0:
            return None
        row = conn.execute("SELECT * FROM support_tickets WHERE id = ?;", (ticket_id,)).fetchone()
    d = dict(row)
    d["phone"] = pii_crypto.decrypt_str(d.get("phone"))
    d["email"] = pii_crypto.decrypt_str(d.get("email"))
    return d


def list_feedbacks_admin(limit: int = 100) -> List[Dict[str, Any]]:
    """Return all customer feedbacks newest-first with decrypted email for authenticated admin view."""
    init_db()
    with _connect() as conn:
        rows = conn.execute(
            "SELECT * FROM feedbacks ORDER BY created_at DESC LIMIT ?;",
            (max(1, min(200, int(limit))),),
        ).fetchall()
    out: List[Dict[str, Any]] = []
    for r in rows:
        d = dict(r)
        d["email"] = pii_crypto.decrypt_str(d.get("email"))
        out.append(d)
    return out


def claim_granted_orders(customer_id: str, grant_order_ids: List[str]) -> None:
    """Attach unclaimed browser-session orders cleanly to a freshly authenticated customer."""
    if not customer_id or not grant_order_ids:
        return
    init_db()
    clean_ids = [oid for oid in grant_order_ids if oid]
    if not clean_ids:
        return
    placeholders = ",".join("?" for _ in clean_ids)
    with _connect() as conn:
        conn.execute(
            f"UPDATE orders SET customer_id = ? WHERE customer_id = '' AND id IN ({placeholders});",
            [customer_id, *clean_ids],
        )
        conn.commit()


def claim_matching_customer_orders(customer_id: str, email: str, phone: str = "") -> None:
    """Attach prior unclaimed orders whose decrypted email matches the authenticated account email."""
    if not customer_id:
        return
    init_db()
    norm_email = (email or "").strip().lower()
    if not norm_email:
        return
    with _connect() as conn:
        rows = conn.execute(
            "SELECT id, customer_email FROM orders WHERE customer_id = '';"
        ).fetchall()
        matched_ids: List[str] = []
        for row in rows:
            o_email = pii_crypto.decrypt_str(row["customer_email"]).strip().lower()
            if o_email and o_email == norm_email:
                matched_ids.append(row["id"])
        if matched_ids:
            placeholders = ",".join("?" for _ in matched_ids)
            conn.execute(
                f"UPDATE orders SET customer_id = ? WHERE customer_id = '' AND id IN ({placeholders});",
                [customer_id, *matched_ids],
            )
            conn.commit()


def list_orders_for_customer(
    customer_id: str,
    grant_order_ids: Optional[List[str]] = None,
) -> List[Dict[str, Any]]:
    """Return orders belonging to the signed-in customer or their signed browser order grants."""
    init_db()
    clauses: List[str] = []
    params: List[Any] = []
    if customer_id:
        clauses.append("customer_id = ?")
        params.append(customer_id)
    clean_grants = [oid for oid in (grant_order_ids or []) if oid]
    if clean_grants:
        placeholders = ",".join("?" for _ in clean_grants)
        clauses.append(f"id IN ({placeholders})")
        params.extend(clean_grants)
    if not clauses:
        return []
    where_sql = " OR ".join(clauses)
    with _connect() as conn:
        rows = conn.execute(
            f"SELECT * FROM orders WHERE {where_sql} ORDER BY created_at DESC LIMIT 25;",
            params,
        ).fetchall()
    return [_row_to_dict(r) for r in rows]


def record_email_unsubscribe(email: str, source: str = "user") -> None:
    """Opt an email address out of non-essential print updates and mark matching customer profile."""
    init_db()
    norm_email = (email or "").strip().lower()
    if not norm_email:
        return
    now_iso = _now_utc_iso()
    email_hash = pii_crypto.blind_index(norm_email)
    with _connect() as conn:
        conn.execute(
            """
            INSERT INTO email_unsubscribes (email_hash, unsubscribed_at, source)
            VALUES (?, ?, ?)
            ON CONFLICT(email_hash) DO UPDATE SET unsubscribed_at = excluded.unsubscribed_at, source = excluded.source;
            """,
            (email_hash, now_iso, source[:40]),
        )
        conn.execute(
            """
            UPDATE customers
               SET email_unsubscribed = 1,
                   marketing_opt_in = 0,
                   updated_at = ?
             WHERE email_hash = ?;
            """,
            (now_iso, email_hash),
        )
        conn.commit()


def update_customer_email_preferences(
    customer_id: str,
    email_unsubscribed: bool,
    marketing_opt_in: bool,
) -> Optional[Dict[str, Any]]:
    """Persist customer email subscription / unsubscribe preferences cleanly."""
    init_db()
    now_iso = _now_utc_iso()
    cust = get_customer(customer_id)
    if not cust:
        return None
    clean_unsub = 1 if email_unsubscribed else 0
    clean_mkt = 0 if email_unsubscribed else (1 if marketing_opt_in else 0)
    email_hash = pii_crypto.blind_index(cust["email"])
    with _connect() as conn:
        conn.execute(
            """
            UPDATE customers
               SET email_unsubscribed = ?,
                   marketing_opt_in = ?,
                   updated_at = ?
             WHERE id = ?;
            """,
            (clean_unsub, clean_mkt, now_iso, customer_id),
        )
        if clean_unsub:
            conn.execute(
                """
                INSERT INTO email_unsubscribes (email_hash, unsubscribed_at, source)
                VALUES (?, ?, 'profile')
                ON CONFLICT(email_hash) DO UPDATE SET unsubscribed_at = excluded.unsubscribed_at;
                """,
                (email_hash, now_iso),
            )
        else:
            conn.execute("DELETE FROM email_unsubscribes WHERE email_hash = ?;", (email_hash,))
        conn.commit()
    return get_customer(customer_id)


def anonymize_customer_records(
    *,
    customer_id: str = "",
    email: str = "",
    order_id: str = "",
) -> Dict[str, int]:
    """Scrub PII from matching orders/customer profile and unlink stored print documents."""
    init_db()
    now_iso = _now_utc_iso()
    norm_email = (email or "").strip().lower()
    stored_files: List[str] = []
    scrubbed_orders = 0
    deleted_customer = 0

    with _connect() as conn:
        if customer_id:
            rows = conn.execute(
                "SELECT id, document_stored_name FROM orders WHERE customer_id = ?;",
                (customer_id,),
            ).fetchall()
            for r in rows:
                if r["document_stored_name"]:
                    stored_files.append(r["document_stored_name"])
            cur = conn.execute(
                """
                UPDATE orders
                   SET customer_name = '[Deleted by Request]',
                       customer_phone = '',
                       customer_email = '',
                       address_line = '[Deleted]',
                       custom_instructions = '',
                       document_original_name = '[Removed]',
                       document_stored_name = '',
                       customer_id = '',
                       access_token_hash = '',
                       updated_at = ?
                 WHERE customer_id = ?;
                """,
                (now_iso, customer_id),
            )
            scrubbed_orders += cur.rowcount
            c_del = conn.execute("DELETE FROM customers WHERE id = ?;", (customer_id,))
            deleted_customer += c_del.rowcount

        if norm_email:
            email_rows = conn.execute(
                "SELECT id, customer_email, document_stored_name FROM orders WHERE customer_email != '';"
            ).fetchall()
            matched_ids: List[str] = []
            for r in email_rows:
                if order_id and r["id"] != order_id:
                    continue
                dec = pii_crypto.decrypt_str(r["customer_email"]).strip().lower()
                if dec and dec == norm_email:
                    matched_ids.append(r["id"])
                    if r["document_stored_name"]:
                        stored_files.append(r["document_stored_name"])
            if matched_ids:
                ph = ",".join("?" for _ in matched_ids)
                cur2 = conn.execute(
                    f"""
                    UPDATE orders
                       SET customer_name = '[Deleted by Request]',
                           customer_phone = '',
                           customer_email = '',
                           address_line = '[Deleted]',
                           custom_instructions = '',
                           document_original_name = '[Removed]',
                           document_stored_name = '',
                           customer_id = '',
                           access_token_hash = '',
                           updated_at = ?
                     WHERE id IN ({ph});
                    """,
                    [now_iso, *matched_ids],
                )
                scrubbed_orders += cur2.rowcount

            if not customer_id:
                eh = pii_crypto.blind_index(norm_email)
                c_del2 = conn.execute("DELETE FROM customers WHERE email_hash = ?;", (eh,))
                deleted_customer += c_del2.rowcount
        conn.commit()

    up_dir = uploads_dir()
    removed_files = 0
    for stored in set(stored_files):
        target = (up_dir / stored).resolve()
        if target.parent == up_dir.resolve() and target.is_file():
            for attempt in range(4):
                try:
                    target.unlink(missing_ok=True)
                    removed_files += 1
                    break
                except PermissionError:
                    if attempt < 3:
                        time.sleep(0.08 * (attempt + 1))

    return {
        "scrubbed_orders": int(scrubbed_orders),
        "deleted_customer": int(deleted_customer),
        "removed_files": removed_files,
    }


def create_privacy_deletion_request(
    *,
    request_type: str,
    customer_id: str,
    order_id: str,
    requester_name: str,
    requester_email: str,
    reason: str,
    immediate: bool = False,
) -> Dict[str, Any]:
    """Log an audited data-deletion request and optionally execute immediate self-erasure."""
    init_db()
    now_iso = _now_utc_iso()
    norm_email = (requester_email or "").strip().lower()
    email_hash = pii_crypto.blind_index(norm_email) if norm_email else ""
    req_id = f"PRIV-{datetime.now().strftime('%Y%m%d')}-{secrets.token_hex(3).upper()}"

    erasure_summary = {"scrubbed_orders": 0, "deleted_customer": 0, "removed_files": 0}
    status = "Pending"
    if immediate:
        erasure_summary = anonymize_customer_records(
            customer_id=customer_id,
            email=norm_email,
            order_id=order_id,
        )
        status = "Completed"

    with _connect() as conn:
        conn.execute(
            """
            INSERT INTO privacy_requests (
                id, created_at, updated_at, request_type, customer_id, order_id,
                requester_name, requester_email, email_hash, reason, status
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
            """,
            (
                req_id,
                now_iso,
                now_iso,
                request_type,
                "" if immediate else customer_id,
                order_id,
                "[Deleted by Request]" if immediate else requester_name.strip(),
                "" if immediate else pii_crypto.encrypt_str(norm_email),
                "" if immediate else email_hash,
                reason.strip(),
                status,
            ),
        )
        conn.commit()
    return {
        "id": req_id,
        "created_at": now_iso,
        "status": status,
        "request_type": request_type,
        **erasure_summary,
    }


def list_privacy_requests_admin(limit: int = 100) -> List[Dict[str, Any]]:
    """Return data-deletion requests for authenticated admin operations staff."""
    init_db()
    with _connect() as conn:
        rows = conn.execute(
            "SELECT * FROM privacy_requests ORDER BY created_at DESC LIMIT ?;",
            (max(1, min(200, int(limit))),),
        ).fetchall()
    out: List[Dict[str, Any]] = []
    for r in rows:
        d = dict(r)
        d["requester_email"] = pii_crypto.decrypt_str(d.get("requester_email"))
        d.pop("email_hash", None)
        out.append(d)
    return out


def fulfill_privacy_request_admin(req_id: str) -> Optional[Dict[str, Any]]:
    """Anonymize matching customer/order data and mark a pending deletion request Completed."""
    init_db()
    with _connect() as conn:
        row = conn.execute("SELECT * FROM privacy_requests WHERE id = ?;", (req_id,)).fetchone()
    if not row:
        return None
    dec_email = pii_crypto.decrypt_str(row["requester_email"]).strip().lower()
    erasure = anonymize_customer_records(
        customer_id=row["customer_id"] or "",
        email=dec_email,
        order_id=row["order_id"] or "",
    )
    now_iso = _now_utc_iso()
    with _connect() as conn:
        conn.execute(
            """
            UPDATE privacy_requests
               SET status = 'Completed',
                   updated_at = ?,
                   requester_name = '[Fulfilled]',
                   requester_email = '',
                   email_hash = '',
                   customer_id = ''
             WHERE id = ?;
            """,
            (now_iso, req_id),
        )
        conn.commit()
        updated = conn.execute("SELECT * FROM privacy_requests WHERE id = ?;", (req_id,)).fetchone()
    d = dict(updated)
    d["requester_email"] = ""
    d.pop("email_hash", None)
    return {**d, **erasure}


def clear_all_history() -> Dict[str, int]:
    """Delete all orders, support tickets, feedback history, privacy logs, and uploaded files."""
    init_db()
    with _connect() as conn:
        deleted_orders = conn.execute("SELECT COUNT(*) FROM orders;").fetchone()[0]
        deleted_tickets = conn.execute("SELECT COUNT(*) FROM support_tickets;").fetchone()[0]
        deleted_feedbacks = conn.execute("SELECT COUNT(*) FROM feedbacks;").fetchone()[0]
        deleted_privacy = conn.execute("SELECT COUNT(*) FROM privacy_requests;").fetchone()[0]
        conn.execute("DELETE FROM orders;")
        conn.execute("DELETE FROM support_tickets;")
        conn.execute("DELETE FROM feedbacks;")
        conn.execute("DELETE FROM privacy_requests;")
        conn.execute("DELETE FROM email_unsubscribes;")
        conn.commit()

    deleted_files = 0
    up_dir = uploads_dir()
    if up_dir.is_dir():
        for item in up_dir.iterdir():
            if not item.is_file():
                continue
            for attempt in range(4):
                try:
                    item.unlink(missing_ok=True)
                    deleted_files += 1
                    break
                except PermissionError:
                    if attempt < 3:
                        time.sleep(0.08 * (attempt + 1))

    return {
        "deleted_orders": int(deleted_orders),
        "deleted_tickets": int(deleted_tickets),
        "deleted_feedbacks": int(deleted_feedbacks),
        "deleted_privacy_requests": int(deleted_privacy),
        "deleted_files": deleted_files,
    }
