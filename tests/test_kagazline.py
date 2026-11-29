"""End-to-end verification tests for Customer & Admin portals of Kagazline Press."""

import sqlite3
import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

ROOT_DIR = Path(__file__).resolve().parent.parent
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from shared import db, pii_crypto, pricing, security  # noqa: E402
import customer_app  # noqa: E402
import admin_app  # noqa: E402


@pytest.fixture()
def clients(tmp_path, monkeypatch):
    """Run both websites against an isolated temporary SQLite DB and uploads folder."""
    security.rate_limiter.reset()
    monkeypatch.setenv("KAGAZLINE_DATA_DIR", str(tmp_path / "data"))
    monkeypatch.setenv("KAGAZLINE_ADMIN_USER", "admin")
    monkeypatch.setenv("KAGAZLINE_ADMIN_PASS", "testpass123")
    monkeypatch.setenv("KAGAZLINE_ADMIN_SECRET", "unit-test-secret-key")
    db.init_db()
    with TestClient(customer_app.app) as cust, TestClient(admin_app.app) as adm:
        yield cust, adm


def test_pricing_estimate_and_bounds():
    est = pricing.calculate_estimate(
        sheets=100,
        material_id="maplitho_75",
        size_id="a4",
        binding_id="spiral",
        color_mode_id="bw",
        print_side_id="single",
        delivery_mode_id="standard",
    )
    assert est["printing_cost"] == 150.00
    assert est["binding_cost"] == 45.00
    assert est["gst_amount"] == 23.40
    assert est["delivery_fee"] == 60.00
    assert est["total_cost"] == 278.40

    bulk = pricing.calculate_estimate(
        sheets=200,
        material_id="bond_100",
        size_id="a4",
        binding_id="loose",
        color_mode_id="color",
        print_side_id="single",
        delivery_mode_id="standard",
    )
    assert bulk["print_subtotal"] >= 999.00
    assert bulk["delivery_fee"] == 0.00

    with pytest.raises(ValueError):
        pricing.calculate_estimate(0, "maplitho_75", "a4", "loose")
    with pytest.raises(ValueError):
        pricing.calculate_estimate(10, "nonexistent", "a4", "loose")


def test_customer_order_validation_and_live_estimate(clients):
    cust, _ = clients

    live_est = cust.post(
        "/api/estimate",
        json={
            "product_type_id": "books",
            "sheets": 100,
            "material_id": "maplitho_75",
            "size_id": "a4",
            "binding_id": "spiral",
            "color_mode_id": "bw",
            "print_side_id": "single",
            "delivery_mode_id": "standard",
        },
    )
    assert live_est.status_code == 200
    assert live_est.json()["total_cost"] == 278.40

    base_form = {
        "sheets": "20",
        "material_id": "maplitho_75",
        "size_id": "a4",
        "binding_id": "loose",
        "color_mode_id": "bw",
        "print_side_id": "single",
        "delivery_mode_id": "standard",
        "custom_instructions": "None",
        "customer_name": "Riya Patel",
        "customer_phone": "9876543210",
        "customer_email": "riya@example.com",
        "address_line": "12 MG Road",
        "city": "Pune",
        "state": "Maharashtra",
        "postal_code": "411001",
        "privacy_consent": "true",
        "age_confirmed": "true",
    }

    r_bad_ext = cust.post(
        "/api/orders",
        data=base_form,
        files={"document": ("malware.exe", b"MZ123", "application/octet-stream")},
    )
    assert r_bad_ext.status_code == 400

    r_empty = cust.post(
        "/api/orders",
        data=base_form,
        files={"document": ("doc.pdf", b"", "application/pdf")},
    )
    assert r_empty.status_code == 400

    bad_phone = dict(base_form, customer_phone="123")
    r_phone = cust.post(
        "/api/orders",
        data=bad_phone,
        files={"document": ("doc.pdf", b"%PDF-1.4 content", "application/pdf")},
    )
    assert r_phone.status_code == 400


def test_full_customer_to_admin_lifecycle(clients):
    cust, adm = clients

    # Showcase landing, order studio, and catalog load cleanly
    assert cust.get("/").status_code == 200
    assert cust.get("/order").status_code == 200
    assert cust.get("/account").status_code == 200
    assert cust.get("/support").status_code == 200

    cat = cust.get("/api/catalog").json()
    assert len(cat["product_types"]) == 7
    assert len(cat["materials"]) == 5
    assert len(cat["bindings"]) == 7
    assert len(cat["payment_methods"]) == 4
    assert "Karnataka" in cat["states_cities"] and "Bengaluru" in cat["states_cities"]["Karnataka"]
    for pt in cat["product_types"]:
        assert cust.get(pt["image"]).status_code == 200
    for av in cat["avatars"]:
        assert cust.get(av["url"]).status_code == 200

    sample_pdf = b"%PDF-1.4 Kagazline sample document payload %EOF"
    r_create = cust.post(
        "/api/orders",
        data={
            "product_type_id": "books",
            "sheets": "120",
            "material_id": "glossy_130",
            "size_id": "a4",
            "binding_id": "wiro",
            "color_mode_id": "color",
            "print_side_id": "single",
            "delivery_mode_id": "express",
            "custom_instructions": "Print cover thicker and keep crisp margins.",
            "customer_name": "Karthik Rao",
            "customer_phone": "9845012345",
            "customer_email": "karthik@example.com",
            "address_line": "45 Indiranagar 2nd Stage",
            "city": "Bengaluru",
            "state": "Karnataka",
            "postal_code": "560038",
            "privacy_consent": "true",
            "age_confirmed": "true",
        },
        files={"document": ("../../annual_report.pdf", sample_pdf, "application/pdf")},
    )
    assert r_create.status_code == 201, r_create.text
    created = r_create.json()
    order_id = created["order_id"]
    access_token = created.get("access_token", "")
    assert order_id.startswith("KL-")
    assert len(access_token) >= 20
    assert "document_stored_name" not in created["order"]
    assert created["order"]["customer_phone"].endswith("2345")
    assert "98450" not in created["order"]["customer_phone"]
    assert created["order"]["customer_email"] == "k***@example.com"

    # Third-party client without browser grant cookie or access token MUST get 403
    with TestClient(customer_app.app) as stranger:
        assert stranger.get(f"/api/orders/{order_id}").status_code == 403
        assert stranger.post(f"/api/orders/{order_id}/payment", json={"payment_method_id": "upi"}).status_code == 403
        assert stranger.get(f"/api/orders/{order_id}/receipt").status_code == 403
        assert stranger.get(f"/api/orders/{order_id}", headers={"X-Order-Token": access_token}).status_code == 200

    # Receipt download MUST be blocked before payment is completed
    assert cust.get(f"/api/orders/{order_id}/receipt").status_code == 403

    # Separate Admin site blocks unauthenticated access
    assert adm.get("/", follow_redirects=False).status_code == 302
    assert adm.get("/api/orders").status_code == 401
    assert adm.post("/api/login", json={"username": "admin", "password": "wrong"}).status_code == 401

    # Admin logs in: UNPAID orders MUST NOT show up on Admin Portal yet
    assert adm.post("/api/login", json={"username": "admin", "password": "testpass123"}).status_code == 200
    assert adm.get("/").status_code == 200
    assert adm.get("/api/orders").json()["stats"]["total"] == 0
    assert adm.get(f"/api/orders/{order_id}").status_code == 404

    # Selecting COD without 50% advance keeps order hidden from Admin
    cust.post(f"/api/orders/{order_id}/payment", json={"payment_method_id": "cod", "complete_payment": False})
    assert adm.get("/api/orders").json()["stats"]["total"] == 0

    # Paying 50% advance online for COD unlocks Admin Portal visibility
    r_cod = cust.post(
        f"/api/orders/{order_id}/payment",
        json={
            "payment_method_id": "cod",
            "complete_payment": True,
            "online_advance_channel": "UPI / QR Settlement",
        },
    )
    assert r_cod.status_code == 200
    cod_ord = r_cod.json()["order"]
    expected_half = round(cod_ord["estimated_cost"] * 0.50, 2)
    assert cod_ord["payment_completed"] is True
    assert cod_ord["paid_amount"] == expected_half
    assert adm.get("/api/orders").json()["stats"]["total"] == 1

    # Switching to full UPI payment
    r_pay = cust.post(f"/api/orders/{order_id}/payment", json={"payment_method_id": "upi", "complete_payment": True})
    assert r_pay.status_code == 200
    paid_ord = r_pay.json()["order"]
    assert paid_ord["status"] == "Confirmed"
    assert paid_ord["paid_amount"] == paid_ord["estimated_cost"]
    assert paid_ord["balance_on_delivery"] == 0.0

    # Receipt PDF now downloads cleanly
    rec_res = cust.get(f"/api/orders/{order_id}/receipt")
    assert rec_res.status_code == 200
    assert rec_res.headers["content-type"].startswith("application/pdf")
    assert rec_res.content.startswith(b"%PDF-1.4")

    # Verify raw SQLite stores PII encrypted at rest
    with sqlite3.connect(str(db.db_path())) as conn:
        raw_row = conn.execute(
            "SELECT customer_phone, customer_email, address_line, access_token_hash FROM orders WHERE id = ?;",
            (order_id,),
        ).fetchone()
    assert raw_row[0].startswith("enc::") and "9845012345" not in raw_row[0]
    assert raw_row[1].startswith("enc::") and "karthik@example.com" not in raw_row[1]
    assert raw_row[2].startswith("enc::") and "Indiranagar" not in raw_row[2]
    assert raw_row[3] and raw_row[3] != access_token

    # Admin searches by encrypted phone & downloads exact file bytes
    listed = adm.get("/api/orders?q=9845012345").json()
    assert len(listed["orders"]) == 1
    assert listed["orders"][0]["customer_phone"] == "9845012345"
    assert adm.get(f"/api/orders/{order_id}/document").content == sample_pdf

    # Admin updates status and internal press notes
    upd = adm.patch(
        f"/api/orders/{order_id}",
        json={"status": "In Printing", "admin_notes": "Loaded 130gsm glossy tray B"},
    )
    assert upd.status_code == 200
    assert upd.json()["order"]["status"] == "In Printing"
    assert adm.patch(f"/api/orders/{order_id}", json={"status": "Invalid"}).status_code == 400


def test_customer_auth_support_feedback_and_clear_history(clients):
    cust, adm = clients

    reg_res = cust.post(
        "/api/auth/register",
        json={
            "name": "Meera Kulkarni",
            "phone": "+91 99887 76655",
            "email": "meera@example.in",
            "password": "StrongPressPassword99",
            "avatar_url": "/assets/avatars/avatar_2.svg",
            "privacy_consent": True,
            "age_confirmed": True,
        },
    )
    assert reg_res.status_code == 201
    assert cust.post("/api/auth/logout").status_code == 200
    assert cust.post("/api/auth/login", json={"email": "meera@example.in", "password": "wrong"}).status_code == 401
    assert cust.post("/api/auth/login", json={"email": "meera@example.in", "password": "StrongPressPassword99"}).status_code == 200

    # Place order linked to Meera
    placed = cust.post(
        "/api/orders",
        data={
            "product_type_id": "pamphlets",
            "sheets": "50",
            "material_id": "glossy_130",
            "size_id": "a5",
            "binding_id": "loose",
            "color_mode_id": "color",
            "print_side_id": "single",
            "delivery_mode_id": "standard",
            "customer_name": "Meera Kulkarni",
            "customer_phone": "+91 99887 76655",
            "customer_email": "meera@example.in",
            "address_line": "14 Residency Road",
            "city": "Bengaluru",
            "state": "Karnataka",
            "postal_code": "560025",
            "privacy_consent": "true",
            "age_confirmed": "true",
        },
        files={"document": ("flyer.pdf", b"%PDF-1.4 flyer", "application/pdf")},
    )
    assert placed.status_code == 201
    assert len(cust.get("/api/auth/orders").json()["orders"]) == 1

    # Support & Feedback
    sup_res = cust.post(
        "/api/support",
        json={
            "name": "Meera Kulkarni",
            "phone": "+91 99887 76655",
            "email": "meera@example.in",
            "topic": "Binding & Paper GSM Advice",
            "message": "Need matte finish suggestions for 150-page manual.",
            "privacy_consent": True,
            "age_confirmed": True,
        },
    )
    assert sup_res.status_code == 201
    assert "email" not in sup_res.json()["ticket"]

    fb_res = cust.post(
        "/api/feedback",
        json={
            "name": "Meera Kulkarni",
            "rating": 5,
            "category": "Print Quality",
            "message": "Crisp CMYK colors and smooth spiral binding.",
            "consent_public_review": True,
            "age_confirmed": True,
        },
    )
    assert fb_res.status_code == 201
    assert "email" not in fb_res.json()["feedback"]

    assert adm.post("/api/login", json={"username": "admin", "password": "testpass123"}).status_code == 200
    assert len(adm.get("/api/support").json()["tickets"]) == 1
    assert adm.get("/api/feedbacks").json()["average_rating"] == 5.0

    clr = adm.delete("/api/history")
    assert clr.status_code == 200
    assert clr.json()["deleted_orders"] >= 1
    assert adm.get("/api/orders").json()["orders"] == []
    assert adm.get("/api/support").json()["tickets"] == []
    assert adm.get("/api/feedbacks").json()["feedbacks"] == []
    assert cust.get("/api/auth/me").json()["authenticated"] is True


def test_guest_order_claimed_on_later_login_and_profile_update(clients):
    """Verify prior guest orders with matching email/phone appear in Order History and profile updates persist."""
    cust, _ = clients
    sample_pdf = b"%PDF-1.4 Kagazline guest order claim test %EOF"
    guest_form = {
        "product_type_id": "brochures",
        "sheets": "50",
        "material_id": "maplitho_75",
        "size_id": "a4",
        "binding_id": "staple",
        "color_mode_id": "color",
        "print_side_id": "double",
        "delivery_mode_id": "standard",
        "custom_instructions": "Leave crisp bleed trim.",
        "customer_name": "Meera Nair",
        "customer_phone": "9988776655",
        "customer_email": "meera@example.com",
        "address_line": "42 Residency Road",
        "city": "Bengaluru",
        "state": "Karnataka",
        "postal_code": "560025",
        "privacy_consent": "true",
        "age_confirmed": "true",
    }

    with TestClient(customer_app.app) as guest_browser:
        r_guest1 = guest_browser.post(
            "/api/orders",
            data=guest_form,
            files={"document": ("brochure.pdf", sample_pdf, "application/pdf")},
        )
        assert r_guest1.status_code == 201
        order_1_id = r_guest1.json()["order_id"]

    # Register in a fresh session (no guest grant cookie) with matching email & phone
    r_reg = cust.post(
        "/api/auth/register",
        json={
            "name": "Meera Nair",
            "phone": "+91 99887 76655",
            "email": "MEERA@example.com",
            "password": "Password123!",
            "avatar_url": "/assets/avatars/avatar_2.svg",
            "privacy_consent": True,
            "age_confirmed": True,
        },
    )
    assert r_reg.status_code == 201
    assert r_reg.json()["customer"]["email"] == "meera@example.com"

    # Prior guest order is already claimed and returned under Order History
    hist_1 = cust.get("/api/auth/orders")
    assert hist_1.status_code == 200
    assert [o["id"] for o in hist_1.json()["orders"]] == [order_1_id]

    # Prior guest order placed with matching verified email claims; different email with same phone MUST NOT claim (IDOR check)
    with TestClient(customer_app.app) as second_device:
        r_guest2 = second_device.post(
            "/api/orders",
            data=dict(guest_form, customer_email="MEERA@Example.com"),
            files={"document": ("poster.pdf", sample_pdf, "application/pdf")},
        )
        assert r_guest2.status_code == 201
        order_2_id = r_guest2.json()["order_id"]

        r_other = second_device.post(
            "/api/orders",
            data=dict(guest_form, customer_email="other-person@example.com", customer_phone="9988770011"),
            files={"document": ("victim.pdf", sample_pdf, "application/pdf")},
        )
        assert r_other.status_code == 201
        other_order_id = r_other.json()["order_id"]

    hist_2 = cust.get("/api/auth/orders")
    assert hist_2.status_code == 200
    ids_2 = {o["id"] for o in hist_2.json()["orders"]}
    assert ids_2 == {order_1_id, order_2_id}
    assert other_order_id not in ids_2

    # Profile update validation and persistence (changing phone cannot hijack other_order_id)
    bad_prof = cust.patch("/api/auth/profile", json={"name": "A", "phone": "123", "avatar_url": "/assets/avatars/avatar_1.svg"})
    assert bad_prof.status_code == 400

    r_prof = cust.patch(
        "/api/auth/profile",
        json={
            "name": "Meera K. Nair",
            "phone": "9988770011",
            "avatar_url": "/assets/avatars/avatar_3.svg",
        },
    )
    assert r_prof.status_code == 200
    assert r_prof.json()["customer"]["name"] == "Meera K. Nair"
    assert r_prof.json()["customer"]["avatar_url"] == "/assets/avatars/avatar_3.svg"

    me = cust.get("/api/auth/me")
    assert me.status_code == 200
    assert me.json()["authenticated"] is True
    assert me.json()["customer"]["name"] == "Meera K. Nair"
    assert me.json()["customer"]["phone"] == "9988770011"

    # Sign out clears cookie, sign back in restores session & owned history only
    assert cust.post("/api/auth/logout").status_code == 200
    assert cust.get("/api/auth/me").json()["authenticated"] is False

    r_login = cust.post("/api/auth/login", json={"email": "meera@example.com", "password": "Password123!"})
    assert r_login.status_code == 200
    hist_3 = cust.get("/api/auth/orders")
    assert hist_3.status_code == 200
    assert {o["id"] for o in hist_3.json()["orders"]} == {order_1_id, order_2_id}


def test_security_hardening_audit(clients, monkeypatch):
    """Verify security headers, debug docs lock, exposed-file blocks, XSS/magic-bytes, CSRF/CORS, scrypt admin, and rate limits."""
    cust, adm = clients

    # 1. Security headers + disabled OpenAPI/Swagger docs + debug mode off
    res_home = cust.get("/")
    assert res_home.status_code == 200
    assert res_home.headers.get("x-content-type-options") == "nosniff"
    assert res_home.headers.get("x-frame-options") == "DENY"
    assert "script-src 'self'" in res_home.headers.get("content-security-policy", "")
    assert "unsafe-eval" not in res_home.headers.get("content-security-policy", "")
    assert "nosniff" == adm.get("/login").headers.get("x-content-type-options")

    for doc_path in ("/docs", "/redoc", "/openapi.json"):
        assert cust.get(doc_path).status_code == 404
        assert adm.get(doc_path).status_code == 404

    # 2. Exposed file / path traversal / dotfile blocking
    for bad_path in (
        "/.env",
        "/.git/config",
        "/.taste-skill/found.json",
        "/data/orders.db",
        "/requirements.txt",
        "/run_all.py",
        "/shared/db.py",
        "/package.json",
    ):
        assert cust.get(bad_path).status_code == 404
        assert adm.get(bad_path).status_code == 404

    # 3. CORS & CSRF origin enforcement
    evil_cors = cust.options("/api/catalog", headers={"Origin": "https://attacker.example", "Access-Control-Request-Method": "GET"})
    assert evil_cors.headers.get("access-control-allow-origin") != "*"
    assert evil_cors.headers.get("access-control-allow-origin") != "https://attacker.example"

    csrf_cust = cust.post("/api/support", headers={"Origin": "https://attacker.example"}, json={
        "name": "Mallory", "topic": "Other", "message": "Cross-site attempt"
    })
    assert csrf_cust.status_code == 403
    csrf_adm = adm.post("/api/login", headers={"Origin": "https://attacker.example"}, json={
        "username": "admin", "password": "testpass123"
    })
    assert csrf_adm.status_code == 403

    # 4. XSS sanitization on form submissions
    xss_sup = cust.post("/api/support", json={
        "name": "<script>alert(1)</script>Arjun Mehta",
        "topic": "<b>Billing</b>",
        "message": "Need GST receipt <img src=x onerror=alert(1)>",
        "privacy_consent": True,
        "age_confirmed": True,
    })
    assert xss_sup.status_code == 201
    t = xss_sup.json()["ticket"]
    assert "<script" not in t["name"] and "<" not in t["name"] and "Arjun Mehta" in t["name"]
    assert "<" not in t["message"] and ">" not in t["message"]

    # 5. Customer password strength validation
    weak_reg = cust.post("/api/auth/register", json={
        "name": "Rohan Kumar",
        "phone": "9876501234",
        "email": "rohan@example.com",
        "password": "onlyletters",
        "privacy_consent": True,
        "age_confirmed": True,
    })
    assert weak_reg.status_code == 400

    # 6. Upload magic-byte signature validation rejects spoofed .pdf / .png payloads
    bad_pdf = cust.post(
        "/api/orders",
        data={
            "sheets": "10",
            "material_id": "maplitho_75",
            "size_id": "a4",
            "binding_id": "loose",
            "color_mode_id": "bw",
            "print_side_id": "single",
            "delivery_mode_id": "standard",
            "customer_name": "Arjun",
            "customer_phone": "9876543210",
            "address_line": "10 Church Street",
            "city": "Bengaluru",
            "state": "Karnataka",
            "postal_code": "560001",
            "privacy_consent": "true",
            "age_confirmed": "true",
        },
        files={"document": ("evil.pdf", b"<script>alert(1)</script>", "application/pdf")},
    )
    assert bad_pdf.status_code == 400

    # 7. Admin scrypt hash authentication & fail-closed when unconfigured
    scrypt_hash = pii_crypto.hash_password("UltraSecurePress#2026")
    monkeypatch.delenv("KAGAZLINE_ADMIN_PASS", raising=False)
    monkeypatch.delenv("KAGAZLINE_ADMIN_PASS_HASH", raising=False)
    assert adm.post("/api/login", json={"username": "admin", "password": "kagazline2026"}).status_code == 503

    monkeypatch.setenv("KAGAZLINE_ADMIN_PASS_HASH", scrypt_hash)
    assert adm.post("/api/login", json={"username": "admin", "password": "wrong"}).status_code == 401
    assert adm.post("/api/login", json={"username": "admin", "password": "UltraSecurePress#2026"}).status_code == 200

    # 8. Rate limiting blocks repeated brute-force login attempts with 429
    security.rate_limiter.reset()
    for _ in range(8):
        assert adm.post("/api/login", json={"username": "admin", "password": "wrong"}).status_code == 401
    throttled = adm.post("/api/login", json={"username": "admin", "password": "wrong"})
    assert throttled.status_code == 429
    assert "retry-after" in throttled.headers


def test_privacy_compliance_unsubscribe_and_data_deletion(clients):
    """Verify legal routes, self-hosted fonts, strict consents/18+ checks, email unsubscribe, and data erasure."""
    cust, adm = clients

    # Legal, license, unsubscribe & deletion routes + self-hosted font CSS load cleanly without external font CDNs
    for route in (
        "/privacy.html",
        "/terms.html",
        "/refund.html",
        "/cookies.html",
        "/credits.html",
        "/privacy",
        "/terms",
        "/refund",
        "/cookies",
        "/credits",
        "/unsubscribe",
        "/privacy-request",
        "/assets/fonts/fonts.css",
    ):
        res = cust.get(route)
        assert res.status_code == 200, route
        if route.endswith(".html") or route in ("/privacy", "/terms", "/refund", "/cookies", "/credits"):
            assert "fonts.googleapis.com" not in res.text

    # Unchecked policy/age consent rejected on registration, order, support, and feedback
    assert cust.post("/api/auth/register", json={
        "name": "Kid Test", "phone": "9876543210", "email": "kid@example.com",
        "password": "Password123!", "privacy_consent": True, "age_confirmed": False,
    }).status_code == 400
    assert cust.post("/api/support", json={
        "name": "Arjun", "topic": "Other", "message": "Missing consent test",
        "privacy_consent": False, "age_confirmed": True,
    }).status_code == 400
    assert cust.post("/api/feedback", json={
        "name": "Arjun", "rating": 5, "message": "Missing consent test",
        "consent_public_review": False, "age_confirmed": True,
    }).status_code == 400
    assert cust.post(
        "/api/orders",
        data={
            "sheets": "10", "material_id": "maplitho_75", "size_id": "a4", "binding_id": "loose",
            "color_mode_id": "bw", "print_side_id": "single", "delivery_mode_id": "standard",
            "customer_name": "Arjun", "customer_phone": "9876543210",
            "address_line": "10 Church Street", "city": "Bengaluru", "state": "Karnataka", "postal_code": "560001",
            "privacy_consent": "true", "age_confirmed": "false",
        },
        files={"document": ("test.pdf", b"%PDF-1.4 sample", "application/pdf")},
    ).status_code == 400

    # Guest order + guest deletion request + admin fulfillment scrubs PII & unlinks uploaded file
    sample_pdf = b"%PDF-1.4 Guest erase file %EOF"
    g_ord = cust.post(
        "/api/orders",
        data={
            "sheets": "20", "material_id": "maplitho_75", "size_id": "a4", "binding_id": "loose",
            "color_mode_id": "bw", "print_side_id": "single", "delivery_mode_id": "standard",
            "customer_name": "Kiran Rao", "customer_phone": "9811223344", "customer_email": "kiran@example.com",
            "address_line": "99 Lavelle Road", "city": "Bengaluru", "state": "Karnataka", "postal_code": "560001",
            "privacy_consent": "true", "age_confirmed": "true",
        },
        files={"document": ("kiran_secret.pdf", sample_pdf, "application/pdf")},
    )
    assert g_ord.status_code == 201
    g_id = g_ord.json()["order_id"]
    stored_path = db.resolve_document_path(db.get_order(g_id))
    assert stored_path is not None and stored_path.is_file()

    # Pay so Admin queue also covers anonymization cleanly
    assert cust.post(f"/api/orders/{g_id}/payment", json={"payment_method_id": "upi", "complete_payment": True}).status_code == 200

    # Public unsubscribe works cleanly
    unsub = cust.post("/api/unsubscribe", json={"email": "kiran@example.com"})
    assert unsub.status_code == 200

    # Guest submits Data Deletion Request
    del_req = cust.post("/api/privacy/deletion-request", json={
        "name": "Kiran Rao", "email": "kiran@example.com", "order_id": g_id,
        "reason": "Remove personal details", "confirm_deletion": True, "age_confirmed": True,
    })
    assert del_req.status_code == 201
    priv_id = del_req.json()["request"]["id"]

    assert adm.post("/api/login", json={"username": "admin", "password": "testpass123"}).status_code == 200
    assert len(adm.get("/api/privacy-requests").json()["requests"]) == 1
    ful = adm.post(f"/api/privacy-requests/{priv_id}/fulfill")
    assert ful.status_code == 200
    assert ful.json()["request"]["status"] == "Completed"
    assert ful.json()["request"]["scrubbed_orders"] == 1
    assert not stored_path.exists()
    scrubbed = db.get_order(g_id)
    assert scrubbed["customer_name"] == "[Deleted by Request]"
    assert scrubbed["customer_email"] == ""

    # Authenticated user preferences + self-service account deletion erases customer & session
    assert cust.post("/api/auth/register", json={
        "name": "Priya Menon", "phone": "9900112233", "email": "priya@example.com",
        "password": "PriyaPassword9", "privacy_consent": True, "age_confirmed": True, "marketing_opt_in": True,
    }).status_code == 201
    assert cust.get("/api/auth/me").json()["customer"]["marketing_opt_in"] is True
    assert cust.post("/api/auth/preferences", json={"email_unsubscribed": True, "marketing_opt_in": True}).json()["customer"]["email_unsubscribed"] is True

    # Bad password or missing DELETE phrase fails cleanly
    assert cust.post("/api/auth/delete-account", json={"password": "wrong", "confirm_phrase": "DELETE"}).status_code == 401
    assert cust.post("/api/auth/delete-account", json={"password": "PriyaPassword9", "confirm_phrase": "NOPE"}).status_code == 400
    # Valid password + DELETE erases account permanently
    self_del = cust.post("/api/auth/delete-account", json={"password": "PriyaPassword9", "confirm_phrase": "DELETE"})
    assert self_del.status_code == 200
    assert self_del.json()["deleted_customer"] == 1
    assert cust.get("/api/auth/me").json()["authenticated"] is False
    assert cust.post("/api/auth/login", json={"email": "priya@example.com", "password": "PriyaPassword9"}).status_code == 401



