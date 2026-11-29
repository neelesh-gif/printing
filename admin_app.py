"""Separate Admin Website backend for Kagazline Press (runs independently on port 5001)."""

import re
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Optional

from fastapi import FastAPI, HTTPException, Query, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from shared import auth_cookie, db, env_loader, pricing, security

env_loader.load_dotenv()

BASE_DIR = Path(__file__).resolve().parent
LANDING_DIR = BASE_DIR / "landing"
WEB_DIST_DIR = BASE_DIR / "web" / "dist"
SESSION_COOKIE = "kl_admin_session"
SESSION_TTL_SEC = 8 * 3600
ADMIN_TOKEN_PREFIX = "admin:"

_DEBUG = security.is_debug_mode()
_ALLOWED_ORIGINS = security.allowed_origins(
    "KAGAZLINE_ADMIN_ORIGINS",
    ["http://127.0.0.1:5001", "http://localhost:5001"],
)
_ALLOWED_ORIGIN_SET = {o.lower() for o in _ALLOWED_ORIGINS}


@asynccontextmanager
async def lifespan(app: FastAPI):
    db.init_db()
    yield


app = FastAPI(
    title="Davalath Printers — Admin Portal",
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
    allow_methods=["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Content-Type"],
)

if (LANDING_DIR / "assets").is_dir():
    app.mount("/assets", StaticFiles(directory=str(LANDING_DIR / "assets")), name="admin_shared_assets")
if (WEB_DIST_DIR / "app-assets").is_dir():
    app.mount("/app-assets", StaticFiles(directory=str(WEB_DIST_DIR / "app-assets")), name="admin_web_assets")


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
    if p in ("/", "/login") or p.startswith("/api/") or p.endswith((".css", ".js", ".html")):
        resp.headers["Cache-Control"] = "no-store, no-cache, must-revalidate, max-age=0"
        resp.headers["Pragma"] = "no-cache"
    security.apply_security_headers(request, resp)
    return resp


def _is_https(request: Request) -> bool:
    return request.url.scheme == "https" or request.headers.get("x-forwarded-proto") == "https"


def _session_secret() -> bytes:
    return auth_cookie.get_session_secret("KAGAZLINE_ADMIN_SECRET", ".admin_secret")


def _sign_admin_token(username: str) -> str:
    return auth_cookie.sign_token(f"{ADMIN_TOKEN_PREFIX}{username}", _session_secret(), SESSION_TTL_SEC)


def _current_admin(request: Request) -> Optional[str]:
    token = request.cookies.get(SESSION_COOKIE, "")
    if not token:
        return None
    sub = auth_cookie.verify_token(token, _session_secret())
    if not sub or not sub.startswith(ADMIN_TOKEN_PREFIX):
        return None
    return sub[len(ADMIN_TOKEN_PREFIX) :] or None


def _require_admin(request: Request) -> str:
    admin = _current_admin(request)
    if not admin:
        raise HTTPException(401, "Admin sign-in required.")
    return admin


class LoginBody(BaseModel):
    username: str
    password: str


class AdminOrderUpdate(BaseModel):
    status: Optional[str] = None
    admin_notes: Optional[str] = None


class AdminSupportUpdate(BaseModel):
    status: str


def _serve_admin_entry() -> FileResponse:
    target = WEB_DIST_DIR / "admin.html"
    if not target.is_file():
        raise HTTPException(503, "Admin frontend bundle 'admin.html' not built yet.")
    return FileResponse(target)


@app.get("/", include_in_schema=False)
def admin_home(request: Request) -> Response:
    if not _current_admin(request):
        return RedirectResponse("/login", status_code=302)
    return _serve_admin_entry()


@app.get("/login", include_in_schema=False)
def admin_login_page(request: Request) -> Response:
    if _current_admin(request):
        return RedirectResponse("/", status_code=302)
    return _serve_admin_entry()


@app.get("/favicon.svg", include_in_schema=False)
def admin_favicon() -> FileResponse:
    return FileResponse(LANDING_DIR / "favicon.svg", media_type="image/svg+xml")


@app.post("/api/login")
def api_login(body: LoginBody, request: Request, response: Response) -> dict:
    security.rate_limiter.check(request, "admin_login", max_calls=8, window_sec=300)
    if not security.verify_admin_credentials(body.username, body.password):
        raise HTTPException(401, "Invalid admin username or password.")

    clean_user = body.username.strip()
    token = _sign_admin_token(clean_user)
    response.set_cookie(
        key=SESSION_COOKIE,
        value=token,
        max_age=SESSION_TTL_SEC,
        httponly=True,
        samesite="strict",
        secure=_is_https(request),
        path="/",
    )
    return {"ok": True, "username": clean_user}


@app.post("/api/logout")
def api_logout(request: Request, response: Response) -> dict:
    response.delete_cookie(
        SESSION_COOKIE,
        path="/",
        httponly=True,
        samesite="strict",
        secure=_is_https(request),
    )
    return {"ok": True}


@app.get("/api/me")
def api_me(request: Request) -> dict:
    admin = _current_admin(request)
    if not admin:
        return {"authenticated": False, "username": None}
    return {"authenticated": True, "username": admin}


def _require_paid_order(order_id: str) -> dict:
    if not security.SAFE_ORDER_ID_RE.match(order_id or ""):
        raise HTTPException(404, "Order not found or awaiting customer payment.")
    order = db.get_order(order_id)
    if not order or not order.get("payment_completed") or float(order.get("paid_amount", 0.0)) <= 0:
        raise HTTPException(404, "Order not found or awaiting customer payment.")
    return order


@app.get("/api/orders")
def api_list_orders(
    request: Request,
    status: Optional[str] = Query(None, max_length=40),
    q: Optional[str] = Query(None, max_length=80),
) -> dict:
    _require_admin(request)
    clean_status = security.sanitize_text(status, max_len=40) if status else None
    clean_q = security.sanitize_text(q, max_len=80) if q else None
    all_orders = db.list_orders(only_paid=True)
    filtered = (
        db.list_orders(status=clean_status, query=clean_q, only_paid=True)
        if (clean_status and clean_status != "All") or clean_q
        else all_orders
    )

    total_est = round(
        sum(float(o["estimated_cost"]) for o in all_orders if o["status"] != "Cancelled"),
        2,
    )
    counts = {
        "total": len(all_orders),
        "pending": sum(1 for o in all_orders if o["status"] == "Confirmed"),
        "printing": sum(1 for o in all_orders if o["status"] in ("In Printing", "Binding & Finishing", "Out for Delivery")),
        "completed": sum(1 for o in all_orders if o["status"] == "Completed"),
        "estimated_revenue": total_est,
    }
    admin_statuses = [s for s in pricing.ORDER_STATUSES if s != "Pending Payment"]
    return {
        "stats": counts,
        "orders": filtered,
        "statuses": admin_statuses,
    }


@app.get("/api/orders/{order_id}")
def api_get_order(order_id: str, request: Request) -> dict:
    _require_admin(request)
    order = _require_paid_order(order_id)
    admin_statuses = [s for s in pricing.ORDER_STATUSES if s != "Pending Payment"]
    return {"order": order, "statuses": admin_statuses}


@app.patch("/api/orders/{order_id}")
def api_update_order(order_id: str, body: AdminOrderUpdate, request: Request) -> dict:
    _require_admin(request)
    security.rate_limiter.check(request, "admin_write", max_calls=60, window_sec=60)
    _require_paid_order(order_id)
    clean_notes = (
        security.sanitize_text(body.admin_notes, max_len=2000, multiline=True)
        if body.admin_notes is not None
        else None
    )
    try:
        updated = db.update_order_admin(order_id, status=body.status, admin_notes=clean_notes)
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from exc
    if not updated:
        raise HTTPException(404, "Order not found.")
    return {"ok": True, "order": updated}


@app.get("/api/orders/{order_id}/document")
def api_download_document(order_id: str, request: Request) -> FileResponse:
    _require_admin(request)
    order = _require_paid_order(order_id)
    path = db.resolve_document_path(order)
    if not path:
        raise HTTPException(404, "Uploaded document file not found on disk.")
    safe_name = db.sanitize_filename(order.get("document_original_name") or "document.pdf")
    safe_mime = security.SAFE_MIME_BY_EXT.get(path.suffix.lower(), "application/octet-stream")
    return FileResponse(
        path=path,
        media_type=safe_mime,
        filename=safe_name,
        content_disposition_type="attachment",
        headers={
            "X-Content-Type-Options": "nosniff",
            "Content-Security-Policy": "default-src 'none'; sandbox",
        },
    )


@app.delete("/api/history")
def api_clear_history(request: Request) -> dict:
    _require_admin(request)
    security.rate_limiter.check(request, "admin_write", max_calls=20, window_sec=60)
    summary = db.clear_all_history()
    return {"ok": True, **summary}


@app.get("/api/support")
def api_admin_list_support(request: Request) -> dict:
    _require_admin(request)
    return {
        "tickets": db.list_support_tickets_admin(),
        "statuses": db.SUPPORT_STATUSES,
    }


@app.patch("/api/support/{ticket_id}")
def api_admin_update_support(
    ticket_id: str,
    body: AdminSupportUpdate,
    request: Request,
) -> dict:
    _require_admin(request)
    security.rate_limiter.check(request, "admin_write", max_calls=60, window_sec=60)
    if not security.SAFE_TICKET_ID_RE.match(ticket_id or ""):
        raise HTTPException(404, "Support ticket not found.")
    try:
        updated = db.update_support_ticket_status(ticket_id, body.status)
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from exc
    if not updated:
        raise HTTPException(404, "Support ticket not found.")
    return {"ok": True, "ticket": updated}


_SAFE_PRIVACY_ID_RE = re.compile(r"^PRIV-[0-9]{8}-[A-F0-9]{6}$")


@app.get("/api/feedbacks")
def api_admin_list_feedbacks(request: Request) -> dict:
    _require_admin(request)
    items = db.list_feedbacks_admin()
    avg = round(sum(int(f["rating"]) for f in items) / len(items), 2) if items else 0.0
    return {
        "feedbacks": items,
        "average_rating": avg,
        "count": len(items),
    }


@app.get("/api/privacy-requests")
def api_admin_list_privacy_requests(request: Request) -> dict:
    _require_admin(request)
    return {"requests": db.list_privacy_requests_admin()}


@app.post("/api/privacy-requests/{req_id}/fulfill")
def api_admin_fulfill_privacy_request(req_id: str, request: Request) -> dict:
    _require_admin(request)
    security.rate_limiter.check(request, "admin_write", max_calls=30, window_sec=60)
    if not _SAFE_PRIVACY_ID_RE.match(req_id or ""):
        raise HTTPException(404, "Privacy deletion request not found.")
    res = db.fulfill_privacy_request_admin(req_id)
    if not res:
        raise HTTPException(404, "Privacy deletion request not found.")
    return {"ok": True, "request": res}
