"""Zero-dependency valid PDF receipt generator for paid Kagazline Press orders."""

from typing import Any, Dict, List, Tuple

from . import pii_crypto


def _pdf_escape(text: str) -> str:
    """Keep pure ASCII and escape PDF string delimiters cleanly."""
    clean = str(text or "").replace("₹", "INR ").encode("ascii", "replace").decode("ascii")
    return clean.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")


def build_receipt_pdf(order: Dict[str, Any]) -> bytes:
    """Render an itemized, readable official payment receipt as valid PDF 1.4 bytes."""
    cost = order.get("cost_breakdown") or {}
    total = float(order.get("estimated_cost", 0.0))
    paid = float(order.get("paid_amount", 0.0))
    balance = float(order.get("balance_on_delivery", 0.0))
    is_cod = order.get("payment_method_id") == "cod"

    lines: List[Tuple[str, int, str]] = [
        ("F2", 16, "DAVALATH PRINTERS - OFFICIAL PAYMENT RECEIPT"),
        ("F1", 10, f"Receipt No: {order.get('receipt_number') or 'REC-' + str(order.get('id', ''))}"),
        ("F1", 10, f"Order ID  : {order.get('id', '')}    |    Status: {order.get('status', '')}"),
        ("F1", 10, f"Txn Ref   : {order.get('payment_txn_ref', '')}    |    Paid At: {order.get('updated_at', '')}"),
        ("F1", 10, "----------------------------------------------------------------------"),
        ("F2", 11, "CUSTOMER & DELIVERY ADDRESS"),
        ("F1", 10, f"Name    : {order.get('customer_name', '')} ({pii_crypto.mask_phone(order.get('customer_phone', ''))})"),
        ("F1", 10, f"Email   : {pii_crypto.mask_email(order.get('customer_email') or '') or 'N/A'}"),
        ("F1", 10, f"Location: {order.get('city', '')}, {order.get('state', '')} - {order.get('postal_code', '')}"),
        ("F1", 10, "----------------------------------------------------------------------"),
        ("F2", 11, "PRINTING SPECIFICATIONS"),
        ("F1", 10, f"Product : {order.get('product_type_name', '')}"),
        ("F1", 10, f"Document: {order.get('document_original_name', '')}"),
        ("F1", 10, f"Sheets  : {order.get('sheets', 0)} sheets | {order.get('color_mode_name', '')} | {order.get('print_side_name', '')}"),
        ("F1", 10, f"Material: {order.get('material_name', '')}"),
        ("F1", 10, f"Size    : {order.get('size_name', '')} | Binding: {order.get('binding_name', '')}"),
        ("F1", 10, f"Delivery: {order.get('delivery_mode_name', '')}"),
        ("F1", 10, "----------------------------------------------------------------------"),
        ("F2", 11, "COST BREAKDOWN & PAYMENT SUMMARY"),
        ("F1", 10, f"Printing Cost  : INR {float(cost.get('printing_cost', 0.0)):,.2f}"),
        ("F1", 10, f"Binding Cost   : INR {float(cost.get('binding_cost', 0.0)):,.2f}"),
        ("F1", 10, f"Print Subtotal : INR {float(cost.get('print_subtotal', 0.0)):,.2f}"),
        ("F1", 10, f"GST ({cost.get('gst_rate_pct', 12)}%)      : INR {float(cost.get('gst_amount', 0.0)):,.2f}"),
        ("F1", 10, f"Delivery Fee   : INR {float(cost.get('delivery_fee', 0.0)):,.2f}"),
        ("F2", 11, f"Estimated Total Cost : INR {total:,.2f}"),
        ("F1", 10, f"Payment Method       : {order.get('payment_method_name', '')}"),
    ]

    if is_cod:
        lines.append(("F1", 10, f"Online Advance Paid (50% via {order.get('online_advance_channel') or 'Online'}): INR {paid:,.2f}"))
        lines.append(("F2", 11, f"Remaining Balance Due on Delivery (50%): INR {balance:,.2f}"))
    else:
        lines.append(("F2", 11, f"Paid Online (100%)   : INR {paid:,.2f}"))
        lines.append(("F1", 10, "Balance Due on Delivery: INR 0.00"))

    lines.append(("F1", 9, "----------------------------------------------------------------------"))
    lines.append(("F1", 9, "Thank you for printing with Davalath Printers. Track progress at /account."))

    stream_ops = ["BT"]
    y = 760
    for font_name, size, txt in lines:
        stream_ops.append(f"/{font_name} {size} Tf")
        stream_ops.append(f"1 0 0 1 48 {y} Tm ({_pdf_escape(txt)}) Tj")
        y -= (size + 7)
    stream_ops.append("ET")
    content_bytes = "\n".join(stream_ops).encode("ascii")

    objects = [
        b"1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n",
        b"2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n",
        b"3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >> endobj\n",
        b"4 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj\n",
        b"5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >> endobj\n",
        f"6 0 obj << /Length {len(content_bytes)} >>\nstream\n".encode("ascii") + content_bytes + b"\nendstream endobj\n",
    ]

    pdf = bytearray(b"%PDF-1.4\n%\xe2\xe3\xcf\xd3\n")
    offsets = [0]
    for obj in objects:
        offsets.append(len(pdf))
        pdf.extend(obj)

    xref_pos = len(pdf)
    pdf.extend(f"xref\n0 {len(offsets)}\n".encode("ascii"))
    pdf.extend(b"0000000000 65535 f \n")
    for off in offsets[1:]:
        pdf.extend(f"{off:010d} 00000 n \n".encode("ascii"))
    pdf.extend(f"trailer << /Size {len(offsets)} /Root 1 0 R >>\nstartxref\n{xref_pos}\n%%EOF\n".encode("ascii"))
    return bytes(pdf)
