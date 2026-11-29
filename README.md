# Davalath Printers — Customer & Admin Websites

Two separate FastAPI web applications backed by a shared SQLite WAL database (`data/orders.db`) with Fernet PII encryption at rest and an isolated document upload store (`data/uploads/`), paired with a custom editorial showcase landing page (`landing/`) and a React 19 + TypeScript + Vite Studio & Admin suite (`web/`).

## Websites
1. **Customer Website** (`customer_app.py`, port `5000` -> `http://127.0.0.1:5000`)
   - Editorial Showcase (`/`): `limewash-ochre` + self-hosted `Newsreader` / `Hanken Grotesk` system, interactive format peek list, pinned production workflow chapters, and paper stock pricing.
   - Order Studio (`/order`): Configure 7 print formats, sheet count (`1–50,000`), ink (`B&W` / `CMYK`), single/duplex, 5 calibrated GSM stocks (`75–250 GSM`), 5 paper sizes, 7 bindings, drag-and-drop file upload (up to `50 MB`), custom instructions, delivery speed with stage tracking inside `/account`, and Indian States/Cities address selector with live server estimate (`@number-flow/react`) and `⌘K` Command Palette (`cmdk`).
   - Estimate & Payment Checkout (`/order/<order_id>`): Itemized cost breakdown + 12% GST, UPI / Card / Net Banking (100% online) and **Cash / UPI on Delivery (50% online advance required + 50% on delivery)**, and payment-locked downloadable PDF 1.4 Receipt.
   - Customer Account & Support (`/account`, `/support`): Password-protected registration (`scrypt`), avatar selection, order history, support ticket desk, and star feedback wall.

2. **Separate Admin Website** (`admin_app.py`, port `5001` -> `http://127.0.0.1:5001`)
   - Protected by HMAC-SHA256 signed `HttpOnly` (`SameSite=Strict`) session login (`/login`), rate limiting, and `scrypt` hashed credentials stored in `.env` (see `.env.example`; generate keys/hashes with `"printing website/.venv/Scripts/python.exe" -m shared.security --gen-keys --hash-password "<password>"`)
   - Paid-orders-only operational queue, KPI strip, Recharts format revenue chart, encrypted-phone search, decrypted address/instructions inspector, uploaded file download, production status & press notes updates, support ticket desk, feedback ratings, and Clear All History dialog.

## Environment & Security Setup
- `.env` is gitignored and holds runtime secrets (`KAGAZLINE_CUSTOMER_SECRET`, `KAGAZLINE_ADMIN_SECRET`, `KAGAZLINE_PII_KEY`) and hashed admin credentials (`KAGAZLINE_ADMIN_PASS_HASH`). Never commit `.env`, `data/`, `*.db`, or secret files.
- Debug mode and OpenAPI docs (`/docs`, `/redoc`, `/openapi.json`) remain disabled unless `KAGAZLINE_DEBUG=true` is explicitly set.

## Quick Launch
```cmd
start_kagazline.bat
```

## Build Frontend
```cmd
cd web && npm run build
```

## Run Tests
```cmd
"c:\Users\neele\OneDrive\Desktop\AI antigravity\printing website\.venv\Scripts\python.exe" -m pytest -q
```
