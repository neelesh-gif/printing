"""Customer website backend for Kagazline Press (runs separately from Admin on port 5000)."""

from contextlib import asynccontextmanager
import re
from pathlib import Path
from typing import Optional

from fastapi import FastAPI, File, Form, HTTPException, Query, Request, Response, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from shared import auth_cookie, db, env_loader, pii_crypto, pricing, receipt, security

env_loader.load_dotenv()

BASE_DIR = Path(__file__).resolve().parent
LANDING_DIR = BASE_DIR / "landing"
WEB_DIST_DIR = BASE_DIR / "web" / "dist"
CUSTOMER_COOKIE = "kl_customer_session"
ORDER_GRANT_COOKIE = "kl_order_grants"
CUSTOMER_TTL_SEC = 7 * 24 * 3600
CUST_TOKEN_PREFIX = "cust:"
GRANT_TOKEN_PREFIX = "grant:"
VALID_AVATAR_URLS = {a["url"] for a in pricing.CUSTOMER_AVATARS}

_DEBUG = security.is_debug_mode()
_ALLOWED_ORIGINS = security.allowed_origins(
    "KAGAZLINE_CUSTOMER_ORIGINS",
    ["http://127.0.0.1:5000", "http://localhost:5000"],
)
_ALLOWED_ORIGIN_SET = {o.lower() for o in _ALLOWED_ORIGINS}


@asynccontextmanager
async def lifespan(app: FastAPI):
    db.init_db()
    yield


app = FastAPI(
    title="Davalath Printers — Customer Portal",
    lifespan=lifespan,
    debug=_DEBUG,
    docs_url="/docs" if _DEBUG else None,
    redoc_url="/redoc" if _DEBUG else None,
    openapi_url="/openapi.json" if _DEBUG else None,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=_ALLOWED_ORIGINS,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PATCH", "OPTIONS"],
    allow_headers=["Content-Type", "X-Order-Token"],
)

if (LANDING_DIR / "assets").is_dir():
    app.mount("/assets", StaticFiles(directory=str(LANDING_DIR / "assets")), name="landing_assets")
if (WEB_DIST_DIR / "app-assets").is_dir():
    app.mount("/app-assets", StaticFiles(directory=str(WEB_DIST_DIR / "app-assets")), name="web_assets")


@app.exception_handler(Exception)
async def _unhandled_exception_handler(request: Request, exc: Exception) -> JSONResponse:
    resp = JSONResponse(status_code=500, content={"detail": "Internal server error."})
    security.apply_security_headers(request, resp)
    return resp


@app.middleware("http")
async def _security_and_cache_middleware(request: Request, call_next):
    p = request.url.path or ""
    if security.is_blocked_exposed_path(p):
        resp = JSONResponse(status_code=404, content={"detail": "Not found."})
        security.apply_security_headers(request, resp)
        return resp

    csrf_err = security.enforce_csrf_origin(request, _ALLOWED_ORIGIN_SET)
    if csrf_err is not None:
        security.apply_security_headers(request, csrf_err)
        return csrf_err

    resp = await call_next(request)
    if (
        p in ("/", "/order", "/account", "/support")
        or p.startswith("/order/")
        or p.startswith("/api/auth/")
        or p.startswith("/api/orders")
        or p.endswith((".css", ".js", ".html"))
    ):
        resp.headers["Cache-Control"] = "no-store, no-cache, must-revalidate, max-age=0"
        resp.headers["Pragma"] = "no-cache"
    security.apply_security_headers(request, resp)
    return resp


def _customer_secret() -> bytes:
    return auth_cookie.get_session_secret("KAGAZLINE_CUSTOMER_SECRET", ".customer_secret")


def _current_customer(request: Request) -> Optional[dict]:
    token = request.cookies.get(CUSTOMER_COOKIE, "")
    if not token:
        return None
    sub = auth_cookie.verify_token(token, _customer_secret())
    if not sub or not sub.startswith(CUST_TOKEN_PREFIX):
        return None
    cust_id = sub[len(CUST_TOKEN_PREFIX) :]
    if not cust_id:
        return None
    return db.get_customer(cust_id)


class EstimateBody(BaseModel):
    product_type_id: str = "sheets"
    sheets: int = 50
    material_id: str = "maplitho_75"
    size_id: str = "a4"
    binding_id: str = "loose"
    color_mode_id: str = "bw"
    print_side_id: str = "single"
    delivery_mode_id: str = "standard"


class CustomerRegisterBody(BaseModel):
    name: str
    phone: str
    email: str
    password: str
    avatar_url: Optional[str] = "/assets/avatars/avatar_1.svg"
    privacy_consent: bool = False
    age_confirmed: bool = False
    marketing_opt_in: bool = False


class CustomerLoginBody(BaseModel):
    email: str
    password: str


class CustomerProfileUpdateBody(BaseModel):
    name: str
    phone: str
    avatar_url: Optional[str] = "/assets/avatars/avatar_1.svg"


class EmailPreferencesBody(BaseModel):
    email_unsubscribed: bool
    marketing_opt_in: bool = False


class UnsubscribeBody(BaseModel):
    email: str


class PrivacyDeletionRequestBody(BaseModel):
    name: str
    email: str
    order_id: str = ""
    reason: str = ""
    confirm_deletion: bool = False
    age_confirmed: bool = False


class AccountDeleteBody(BaseModel):
    password: str
    confirm_phrase: str
    reason: str = ""


class SupportTicketBody(BaseModel):
    name: str
    phone: str = ""
    email: str = ""
    topic: str
    message: str
    privacy_consent: bool = False
    age_confirmed: bool = False


class FeedbackBody(BaseModel):
    name: str
    rating: int = 5
    category: str = "Overall Experience"
    message: str
    consent_public_review: bool = False
    age_confirmed: bool = False


class PaymentConfirmBody(BaseModel):
    payment_method_id: str
    complete_payment: bool = True
    online_advance_channel: str = ""


def _is_https(request: Request) -> bool:
    return request.url.scheme == "https" or request.headers.get("x-forwarded-proto") == "https"


def _set_customer_session(request: Request, response: Response, customer_id: str) -> None:
    token = auth_cookie.sign_token(f"{CUST_TOKEN_PREFIX}{customer_id}", _customer_secret(), CUSTOMER_TTL_SEC)
    response.set_cookie(
        key=CUSTOMER_COOKIE,
        value=token,
        max_age=CUSTOMER_TTL_SEC,
        httponly=True,
        samesite="lax",
        secure=_is_https(request),
        path="/",
    )


def _grant_order_ids(request: Request) -> list[str]:
    token = request.cookies.get(ORDER_GRANT_COOKIE, "")
    if not token:
        return []
    raw = auth_cookie.verify_token(token, _customer_secret())
    if not raw or not raw.startswith(GRANT_TOKEN_PREFIX):
        return []
    csv = raw[len(GRANT_TOKEN_PREFIX) :]
    return [oid for oid in csv.split(",") if oid and security.SAFE_ORDER_ID_RE.match(oid)]


def _append_order_grant(request: Request, response: Response, order_id: str) -> None:
    existing = _grant_order_ids(request)
    updated = [oid for oid in existing if oid != order_id]
    updated.append(order_id)
    updated = updated[-20:]
    token = auth_cookie.sign_token(
        f"{GRANT_TOKEN_PREFIX}{','.join(updated)}",
        _customer_secret(),
        CUSTOMER_TTL_SEC,
    )
    response.set_cookie(
        key=ORDER_GRANT_COOKIE,
        value=token,
        max_age=CUSTOMER_TTL_SEC,
        httponly=True,
        samesite="lax",
        secure=_is_https(request),
        path="/",
    )


def _authorize_order_access(request: Request, order: dict, token: Optional[str] = None) -> None:
    """Require signed order-grant cookie, customer ownership, or exact per-order token."""
    order_id = order["id"]
    if order_id in _grant_order_ids(request):
        return
    cust = _current_customer(request)
    if cust and order.get("customer_id") and order["customer_id"] == cust["id"]:
        return
    candidate = (
        (token or "").strip()
        or request.headers.get("X-Order-Token", "").strip()
        or request.query_params.get("token", "").strip()
    )
    if candidate and len(candidate) <= 128 and db.verify_order_access_token(order_id, candidate):
        return
    raise HTTPException(
        403,
        "Access denied. Please open this order from the browser session where you placed it or provide its private access token.",
    )


def _public_order_view(order: dict) -> dict:
    """Mask PII and strip internal columns from customer-facing order responses."""
    out = dict(order)
    out.pop("document_stored_name", None)
    out.pop("admin_notes", None)
    out.pop("customer_id", None)
    out.pop("_raw_access_token", None)
    out["customer_phone"] = pii_crypto.mask_phone(out.get("customer_phone", ""))
    if out.get("customer_email"):
        out["customer_email"] = pii_crypto.mask_email(out["customer_email"])
    return out


def _validate_order_fields(
    sheets: int,
    customer_name: str,
    customer_phone: str,
    customer_email: str,
    address_line: str,
    city: str,
    state: str,
    postal_code: str,
) -> None:
    if sheets < pricing.MIN_SHEETS or sheets > pricing.MAX_SHEETS:
        raise HTTPException(400, f"Number of sheets must be between {pricing.MIN_SHEETS} and {pricing.MAX_SHEETS}.")
    if len(customer_name) < 2:
        raise HTTPException(400, "Please enter the recipient's full name.")
    digits = re.sub(r"\D", "", customer_phone or "")
    if len(digits) < 7 or len(digits) > 15:
        raise HTTPException(400, "Please enter a valid contact phone number (7–15 digits).")
    if customer_email and (len(customer_email) > 160 or not re.match(r"^[^@\s]+@[^@\s]+\.[^@\s]+$", customer_email)):
        raise HTTPException(400, "Please enter a valid email address or leave it blank.")
    if len(address_line) < 5:
        raise HTTPException(400, "Please enter a complete street / delivery address.")
    if len(city) < 2:
        raise HTTPException(400, "Please enter the delivery city.")
    if len(state) < 2:
        raise HTTPException(400, "Please enter the delivery state.")
    if len(postal_code) < 3:
        raise HTTPException(400, "Please enter a valid PIN / postal code.")


def _serve_web_entry(filename: str) -> FileResponse:
    target = WEB_DIST_DIR / filename
    if not target.is_file():
        raise HTTPException(503, f"Frontend bundle '{filename}' not built yet.")
    return FileResponse(target)


@app.get("/", include_in_schema=False)
def home_page() -> FileResponse:
    return FileResponse(LANDING_DIR / "index.html")


@app.get("/privacy.html", include_in_schema=False)
@app.get("/privacy", include_in_schema=False)
def privacy_page() -> FileResponse:
    return FileResponse(LANDING_DIR / "privacy.html")


@app.get("/terms.html", include_in_schema=False)
@app.get("/terms", include_in_schema=False)
def terms_page() -> FileResponse:
    return FileResponse(LANDING_DIR / "terms.html")


@app.get("/refund.html", include_in_schema=False)
@app.get("/refund", include_in_schema=False)
def refund_page() -> FileResponse:
    return FileResponse(LANDING_DIR / "refund.html")


@app.get("/cookies.html", include_in_schema=False)
@app.get("/cookies", include_in_schema=False)
def cookies_page() -> FileResponse:
    return FileResponse(LANDING_DIR / "cookies.html")


@app.get("/credits.html", include_in_schema=False)
@app.get("/credits", include_in_schema=False)
def credits_page() -> FileResponse:
    return FileResponse(LANDING_DIR / "credits.html")


@app.get("/unsubscribe", include_in_schema=False)
def unsubscribe_page() -> FileResponse:
    return _serve_web_entry("order.html")


@app.get("/privacy-request", include_in_schema=False)
def privacy_request_page() -> FileResponse:
    return _serve_web_entry("order.html")


@app.get("/favicon.svg", include_in_schema=False)
def favicon_file() -> FileResponse:
    return FileResponse(LANDING_DIR / "favicon.svg", media_type="image/svg+xml")


@app.get("/share.jpg", include_in_schema=False)
def share_file() -> FileResponse:
    return FileResponse(LANDING_DIR / "share.jpg", media_type="image/jpeg")


@app.get("/order", include_in_schema=False)
def order_studio_page() -> FileResponse:
    return _serve_web_entry("order.html")


@app.get("/order/{order_id}", include_in_schema=False)
def order_checkout_page(order_id: str) -> FileResponse:
    return _serve_web_entry("order.html")


@app.get("/account", include_in_schema=False)
def account_page() -> FileResponse:
    return _serve_web_entry("order.html")


@app.get("/support", include_in_schema=False)
def support_page() -> FileResponse:
    return _serve_web_entry("order.html")


@app.get("/api/catalog")
def api_catalog() -> dict:
    return pricing.get_public_catalog()


@app.post("/api/estimate")
def api_estimate(body: EstimateBody, request: Request) -> dict:
    security.rate_limiter.check(request, "estimate", max_calls=90, window_sec=60)
    try:
        return pricing.calculate_estimate(
            sheets=int(body.sheets),
            material_id=body.material_id,
            size_id=body.size_id,
            binding_id=body.binding_id,
            color_mode_id=body.color_mode_id,
            print_side_id=body.print_side_id,
            delivery_mode_id=body.delivery_mode_id,
            product_type_id=body.product_type_id,
        )
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from exc


@app.post("/api/orders", status_code=201)
async def api_create_order(
    request: Request,
    product_type_id: str = Form("sheets"),
    sheets: int = Form(...),
    material_id: str = Form(...),
    size_id: str = Form(...),
    binding_id: str = Form(...),
    color_mode_id: str = Form("bw"),
    print_side_id: str = Form("single"),
    delivery_mode_id: str = Form("standard"),
    custom_instructions: str = Form(""),
    customer_name: str = Form(...),
    customer_phone: str = Form(...),
    customer_email: str = Form(""),
    address_line: str = Form(...),
    city: str = Form(...),
    state: str = Form(...),
    postal_code: str = Form(...),
    privacy_consent: bool = Form(False),
    age_confirmed: bool = Form(False),
    document: UploadFile = File(...),
) -> JSONResponse:
    security.rate_limiter.check(request, "order_create", max_calls=15, window_sec=600)

    if not privacy_consent:
        raise HTTPException(400, "Please review and accept the Privacy Policy & Terms of Service to place an order.")
    if not age_confirmed:
        raise HTTPException(400, "You must confirm that you are 18+ or ordering with parent/guardian permission.")

    content_len = request.headers.get("content-length")
    if content_len and content_len.isdigit() and int(content_len) > db.MAX_UPLOAD_BYTES + 2 * 1024 * 1024:
        raise HTTPException(413, "Upload payload exceeds the 50 MB order size limit.")

    clean_name = security.sanitize_text(customer_name, max_len=120)
    clean_phone = security.sanitize_text(customer_phone, max_len=24)
    clean_email = security.sanitize_text(customer_email, max_len=160).lower()
    clean_addr = security.sanitize_text(address_line, max_len=300)
    clean_city = security.sanitize_text(city, max_len=80)
    clean_state = security.sanitize_text(state, max_len=80)
    clean_pin = security.sanitize_text(postal_code, max_len=20)
    clean_notes = security.sanitize_text(custom_instructions, max_len=1000, multiline=True)

    _validate_order_fields(
        sheets,
        clean_name,
        clean_phone,
        clean_email,
        clean_addr,
        clean_city,
        clean_state,
        clean_pin,
    )

    try:
        estimate = pricing.calculate_estimate(
            sheets=int(sheets),
            material_id=material_id,
            size_id=size_id,
            binding_id=binding_id,
            color_mode_id=color_mode_id,
            print_side_id=print_side_id,
            delivery_mode_id=delivery_mode_id,
            product_type_id=product_type_id,
        )
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from exc

    raw_bytes = await document.read(db.MAX_UPLOAD_BYTES + 1)
    if len(raw_bytes) > db.MAX_UPLOAD_BYTES:
        raise HTTPException(413, "Document exceeds the 50 MB upload limit.")

    try:
        orig_name, stored_name, size_bytes = db.save_uploaded_document(
            document.filename or "document.pdf",
            raw_bytes,
        )
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from exc

    ext = Path(orig_name).suffix.lower()
    safe_mime = security.SAFE_MIME_BY_EXT.get(ext, "application/octet-stream")

    cust = _current_customer(request)
    try:
        created = db.create_order(
            {
                "product_type_id": product_type_id,
                "product_type_name": estimate["product_type_name"],
                "sheets": int(sheets),
                "material_id": material_id,
                "material_name": estimate["material_name"],
                "size_id": size_id,
                "size_name": estimate["size_name"],
                "binding_id": binding_id,
                "binding_name": estimate["binding_name"],
                "color_mode_id": color_mode_id,
                "color_mode_name": estimate["color_mode_name"],
                "print_side_id": print_side_id,
                "print_side_name": estimate["print_side_name"],
                "delivery_mode_id": delivery_mode_id,
                "delivery_mode_name": estimate["delivery_mode_name"],
                "document_original_name": orig_name,
                "document_stored_name": stored_name,
                "document_size_bytes": size_bytes,
                "document_content_type": safe_mime,
                "custom_instructions": clean_notes,
                "customer_name": clean_name,
                "customer_phone": clean_phone,
                "customer_email": clean_email,
                "address_line": clean_addr,
                "city": clean_city,
                "state": clean_state,
                "postal_code": clean_pin,
                "estimated_cost": estimate["total_cost"],
                "cost_breakdown": estimate,
                "customer_id": cust["id"] if cust else "",
                "age_confirmed": True,
            }
        )
    except Exception:
        (db.uploads_dir() / stored_name).unlink(missing_ok=True)
        raise

    raw_access_token = created.pop("_raw_access_token", "")
    resp = JSONResponse(
        status_code=201,
        content={
            "ok": True,
            "order_id": created["id"],
            "redirect_url": f"/order/{created['id']}",
            "access_token": raw_access_token,
            "order": _public_order_view(created),
        },
    )
    _append_order_grant(request, resp, created["id"])
    return resp


@app.get("/api/orders/{order_id}")
def api_get_order(order_id: str, request: Request, token: Optional[str] = Query(None)) -> dict:
    security.rate_limiter.check(request, "order_read", max_calls=60, window_sec=300)
    if not security.SAFE_ORDER_ID_RE.match(order_id or ""):
        raise HTTPException(404, "Order not found.")
    order = db.get_order(order_id)
    if not order:
        raise HTTPException(404, "Order not found.")
    _authorize_order_access(request, order, token)
    return {
        "order": _public_order_view(order),
        "payment_methods": list(pricing.PAYMENT_METHODS.values()),
        "online_advance_channels": pricing.ONLINE_ADVANCE_CHANNELS,
    }


@app.post("/api/orders/{order_id}/payment")
def api_confirm_payment(
    order_id: str,
    body: PaymentConfirmBody,
    request: Request,
    token: Optional[str] = Query(None),
) -> dict:
    security.rate_limiter.check(request, "order_pay", max_calls=30, window_sec=300)
    if not security.SAFE_ORDER_ID_RE.match(order_id or ""):
        raise HTTPException(404, "Order not found.")
    existing = db.get_order(order_id)
    if not existing:
        raise HTTPException(404, "Order not found.")
    _authorize_order_access(request, existing, token)

    method = pricing.PAYMENT_METHODS.get(body.payment_method_id)
    if not method:
        raise HTTPException(400, f"Invalid payment method: {body.payment_method_id}")
    if body.payment_method_id == "cod" and body.online_advance_channel:
        if body.online_advance_channel not in pricing.ONLINE_ADVANCE_CHANNELS:
            raise HTTPException(400, "Invalid online advance channel selected.")
    updated = db.set_payment_method(
        order_id,
        method["id"],
        method["name"],
        complete_payment=bool(body.complete_payment),
        online_advance_channel=body.online_advance_channel,
    )
    if not updated:
        raise HTTPException(404, "Order not found.")
    return {
        "ok": True,
        "order": _public_order_view(updated),
        "payment_method": method,
    }


@app.get("/api/orders/{order_id}/receipt")
def api_download_receipt(order_id: str, request: Request, token: Optional[str] = Query(None)) -> Response:
    security.rate_limiter.check(request, "order_receipt", max_calls=30, window_sec=300)
    if not security.SAFE_ORDER_ID_RE.match(order_id or ""):
        raise HTTPException(404, "Order not found.")
    order = db.get_order(order_id)
    if not order:
        raise HTTPException(404, "Order not found.")
    _authorize_order_access(request, order, token)
    if not order.get("payment_completed"):
        raise HTTPException(
            403,
            "Receipt download is unlocked only after payment (or 50% online advance for Cash / UPI on Delivery) is completed.",
        )
    pdf_bytes = receipt.build_receipt_pdf(order)
    safe_id = db.sanitize_filename(order["id"])
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'attachment; filename="Davalath-Printers-Receipt-{safe_id}.pdf"'
        },
    )


def _public_customer_view(cust: dict) -> dict:
    return {
        "id": cust["id"],
        "name": cust["name"],
        "phone": cust["phone"],
        "email": cust["email"],
        "avatar_url": cust["avatar_url"],
        "email_unsubscribed": bool(cust.get("email_unsubscribed", False)),
        "marketing_opt_in": bool(cust.get("marketing_opt_in", False)),
    }


@app.get("/api/auth/me")
def api_customer_me(request: Request) -> dict:
    cust = _current_customer(request)
    if not cust:
        return {"authenticated": False, "customer": None}
    return {
        "authenticated": True,
        "customer": _public_customer_view(cust),
    }


@app.post("/api/auth/register", status_code=201)
def api_customer_register(body: CustomerRegisterBody, request: Request, response: Response) -> dict:
    security.rate_limiter.check(request, "cust_register", max_calls=6, window_sec=600)
    if not body.privacy_consent:
        raise HTTPException(400, "Please accept the Privacy Policy and Terms of Service to create an account.")
    if not body.age_confirmed:
        raise HTTPException(400, "Please confirm you are 18+ or have parent/guardian permission.")
    name = security.sanitize_text(body.name, max_len=120)
    phone = security.sanitize_text(body.phone, max_len=24)
    email = security.sanitize_text(body.email, max_len=160).lower()
    password = body.password
    if len(name) < 2:
        raise HTTPException(400, "Please enter your full name (at least 2 characters).")
    digits = re.sub(r"\D", "", phone)
    if len(digits) < 7 or len(digits) > 15:
        raise HTTPException(400, "Please enter a valid phone number (7–15 digits).")
    if not re.match(r"^[^@\s]+@[^@\s]+\.[^@\s]+$", email):
        raise HTTPException(400, "Please enter a valid email address.")
    try:
        security.validate_password_strength(password)
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from exc
    avatar_url = body.avatar_url if body.avatar_url in VALID_AVATAR_URLS else pricing.CUSTOMER_AVATARS[0]["url"]

    try:
        cust = db.register_customer(
            name=name,
            phone=phone,
            email=email,
            password=password,
            avatar_url=avatar_url,
            age_confirmed=True,
            marketing_opt_in=bool(body.marketing_opt_in),
        )
    except ValueError as exc:
        raise HTTPException(409, str(exc)) from exc

    db.claim_granted_orders(cust["id"], _grant_order_ids(request))
    db.claim_matching_customer_orders(cust["id"], cust["email"])
    _set_customer_session(request, response, cust["id"])
    return {
        "ok": True,
        "customer": _public_customer_view(cust),
    }


@app.post("/api/auth/login")
def api_customer_login(body: CustomerLoginBody, request: Request, response: Response) -> dict:
    email = security.sanitize_text(body.email, max_len=160).lower()
    security.rate_limiter.check(request, "cust_login_ip", max_calls=12, window_sec=300)
    if email:
        security.rate_limiter.check(request, "cust_login_email", max_calls=8, window_sec=300, extra_key=email)
    if not re.match(r"^[^@\s]+@[^@\s]+\.[^@\s]+$", email) or not body.password or len(body.password) > 128:
        raise HTTPException(400, "Please enter a valid email and password.")

    cust = db.authenticate_customer(email=email, password=body.password)
    if not cust:
        raise HTTPException(401, "Invalid email or password.")

    db.claim_granted_orders(cust["id"], _grant_order_ids(request))
    db.claim_matching_customer_orders(cust["id"], cust["email"])
    _set_customer_session(request, response, cust["id"])
    return {
        "ok": True,
        "customer": _public_customer_view(cust),
    }


@app.patch("/api/auth/profile")
def api_customer_update_profile(body: CustomerProfileUpdateBody, request: Request) -> dict:
    security.rate_limiter.check(request, "cust_profile", max_calls=20, window_sec=300)
    cust = _current_customer(request)
    if not cust:
        raise HTTPException(401, "Sign in to update your profile.")
    name = security.sanitize_text(body.name, max_len=120)
    phone = security.sanitize_text(body.phone, max_len=24)
    if len(name) < 2:
        raise HTTPException(400, "Please enter your full name (at least 2 characters).")
    digits = re.sub(r"\D", "", phone)
    if len(digits) < 7 or len(digits) > 15:
        raise HTTPException(400, "Please enter a valid phone number (7–15 digits).")
    avatar_url = body.avatar_url if body.avatar_url in VALID_AVATAR_URLS else cust["avatar_url"]
    updated = db.update_customer_profile(cust["id"], name=name, phone=phone, avatar_url=avatar_url)
    if not updated:
        raise HTTPException(404, "Customer account not found.")
    return {
        "ok": True,
        "customer": _public_customer_view(updated),
    }


@app.post("/api/auth/preferences")
def api_customer_preferences(body: EmailPreferencesBody, request: Request) -> dict:
    security.rate_limiter.check(request, "cust_prefs", max_calls=20, window_sec=300)
    cust = _current_customer(request)
    if not cust:
        raise HTTPException(401, "Sign in to update email preferences.")
    updated = db.update_customer_email_preferences(
        cust["id"],
        email_unsubscribed=bool(body.email_unsubscribed),
        marketing_opt_in=bool(body.marketing_opt_in),
    )
    if not updated:
        raise HTTPException(404, "Customer account not found.")
    return {"ok": True, "customer": _public_customer_view(updated)}


@app.post("/api/auth/delete-account")
def api_customer_delete_account(body: AccountDeleteBody, request: Request, response: Response) -> dict:
    security.rate_limiter.check(request, "cust_delete", max_calls=5, window_sec=600)
    cust = _current_customer(request)
    if not cust:
        raise HTTPException(401, "Sign in to delete your account.")
    if body.confirm_phrase.strip().upper() != "DELETE":
        raise HTTPException(400, 'Please type "DELETE" in the confirmation field to erase your account.')
    verified = db.authenticate_customer(email=cust["email"], password=body.password)
    if not verified:
        raise HTTPException(401, "Current password confirmation failed.")
    reason = security.sanitize_text(body.reason, max_len=500)
    summary = db.create_privacy_deletion_request(
        request_type="account_deletion",
        customer_id=cust["id"],
        order_id="",
        requester_name=cust["name"],
        requester_email=cust["email"],
        reason=reason,
        immediate=True,
    )
    response.delete_cookie(CUSTOMER_COOKIE, path="/", httponly=True, samesite="lax", secure=_is_https(request))
    response.delete_cookie(ORDER_GRANT_COOKIE, path="/", httponly=True, samesite="lax", secure=_is_https(request))
    return {"ok": True, **summary}


@app.post("/api/unsubscribe")
def api_public_unsubscribe(body: UnsubscribeBody, request: Request) -> dict:
    security.rate_limiter.check(request, "public_unsubscribe", max_calls=10, window_sec=600)
    email = security.sanitize_text(body.email, max_len=160).lower()
    if not re.match(r"^[^@\s]+@[^@\s]+\.[^@\s]+$", email):
        raise HTTPException(400, "Please enter a valid email address.")
    db.record_email_unsubscribe(email, source="unsubscribe_form")
    return {
        "ok": True,
        "message": "Your email address has been unsubscribed from non-essential print updates and notices.",
    }


@app.post("/api/privacy/deletion-request", status_code=201)
def api_public_deletion_request(body: PrivacyDeletionRequestBody, request: Request) -> JSONResponse:
    security.rate_limiter.check(request, "privacy_req", max_calls=6, window_sec=600)
    if not body.confirm_deletion or not body.age_confirmed:
        raise HTTPException(400, "Please confirm deletion intent and age/guardian authorization.")
    name = security.sanitize_text(body.name, max_len=120)
    email = security.sanitize_text(body.email, max_len=160).lower()
    order_id = security.sanitize_text(body.order_id, max_len=32).upper()
    reason = security.sanitize_text(body.reason, max_len=1000, multiline=True)
    if len(name) < 2:
        raise HTTPException(400, "Please enter your name (at least 2 characters).")
    if not re.match(r"^[^@\s]+@[^@\s]+\.[^@\s]+$", email):
        raise HTTPException(400, "Please enter a valid email address associated with your order or account.")
    if order_id and not security.SAFE_ORDER_ID_RE.match(order_id):
        raise HTTPException(400, "Order ID format must look like KL-YYYYMMDD-XXXXXX (or leave blank).")
    cust = _current_customer(request)
    rec = db.create_privacy_deletion_request(
        request_type="data_deletion",
        customer_id=cust["id"] if (cust and cust["email"].lower() == email) else "",
        order_id=order_id,
        requester_name=name,
        requester_email=email,
        reason=reason,
        immediate=False,
    )
    return JSONResponse(status_code=201, content={"ok": True, "request": rec})


@app.get("/api/auth/orders")
def api_customer_orders(request: Request) -> dict:
    security.rate_limiter.check(request, "cust_orders", max_calls=60, window_sec=300)
    cust = _current_customer(request)
    if not cust:
        raise HTTPException(401, "Sign in to view your placed orders.")
    db.claim_matching_customer_orders(cust["id"], cust["email"])
    orders = db.list_orders_for_customer(cust["id"], _grant_order_ids(request))
    return {"orders": [_public_order_view(o) for o in orders]}


@app.post("/api/auth/logout")
def api_customer_logout(request: Request, response: Response) -> dict:
    response.delete_cookie(
        CUSTOMER_COOKIE,
        path="/",
        httponly=True,
        samesite="lax",
        secure=_is_https(request),
    )
    return {"ok": True}


@app.post("/api/support")
def api_create_support_ticket(body: SupportTicketBody, request: Request) -> JSONResponse:
    security.rate_limiter.check(request, "support_create", max_calls=15, window_sec=600)
    if not body.privacy_consent:
        raise HTTPException(400, "Please consent to our Privacy Policy before submitting a support request.")
    if not body.age_confirmed:
        raise HTTPException(400, "Please confirm you are 18+ or acting with parent/guardian permission.")
    name = security.sanitize_text(body.name, max_len=120)
    phone = security.sanitize_text(body.phone, max_len=24)
    email = security.sanitize_text(body.email, max_len=160).lower()
    topic = security.sanitize_text(body.topic, max_len=120)
    message = security.sanitize_text(body.message, max_len=2000, multiline=True)
    if len(name) < 2:
        raise HTTPException(400, "Please enter your name.")
    if len(topic) < 2:
        raise HTTPException(400, "Please select a support topic.")
    if len(message) < 5:
        raise HTTPException(400, "Please describe how we can help (at least 5 characters).")
    ticket = db.create_support_ticket(
        name=name,
        phone=phone,
        email=email,
        topic=topic,
        message=message,
    )
    return JSONResponse(status_code=201, content={"ok": True, "ticket": ticket})


@app.get("/api/feedback")
def api_list_feedbacks() -> dict:
    return {"feedbacks": db.list_feedbacks(limit=12)}


@app.post("/api/feedback")
def api_create_feedback(body: FeedbackBody, request: Request) -> JSONResponse:
    security.rate_limiter.check(request, "feedback_create", max_calls=15, window_sec=600)
    if not body.consent_public_review:
        raise HTTPException(400, "Please consent to displaying your name and review under our Privacy Policy.")
    if not body.age_confirmed:
        raise HTTPException(400, "Please confirm you are 18+ or acting with parent/guardian permission.")
    name = security.sanitize_text(body.name, max_len=120)
    category = security.sanitize_text(body.category, max_len=80) or "Overall Experience"
    message = security.sanitize_text(body.message, max_len=2000, multiline=True)
    if len(name) < 2:
        raise HTTPException(400, "Please enter your name (at least 2 characters).")
    if body.rating < 1 or body.rating > 5:
        raise HTTPException(400, "Rating must be between 1 and 5 stars.")
    if len(message) < 5:
        raise HTTPException(400, "Please share at least 5 characters of feedback.")
    fb = db.create_feedback(
        name=name,
        email="",
        rating=body.rating,
        category=category,
        message=message,
    )
    return JSONResponse(status_code=201, content={"ok": True, "feedback": fb})
