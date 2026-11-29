import { useEffect, useMemo, useState } from "react";
import NumberFlow from "@number-flow/react";
import { CheckCircle2, Download, Lock, MessageSquare, Printer } from "lucide-react";
import { toast } from "sonner";
import type { PaymentMethodOption, PrintOrder } from "../types/catalog";
import { formatBytes, inr, statusTone } from "../lib/format";

interface CheckoutPageProps {
  orderId: string;
  onPlaceAnother: () => void;
}

export function CheckoutPage({ orderId, onPlaceAnother }: CheckoutPageProps) {
  const [order, setOrder] = useState<PrintOrder | null>(null);
  const [methods, setMethods] = useState<PaymentMethodOption[]>([]);
  const [advanceChannels, setAdvanceChannels] = useState<string[]>([]);
  const [selectedMethod, setSelectedMethod] = useState<string>("upi");
  const [advanceChannel, setAdvanceChannel] = useState<string>("UPI / QR Settlement");
  const [loading, setLoading] = useState(true);
  const [paying, setPaying] = useState(false);
  const [error, setError] = useState("");

  const accessToken = useMemo(() => {
    const fromQuery = new URLSearchParams(window.location.search).get("token") || "";
    if (fromQuery) return fromQuery;
    try {
      return sessionStorage.getItem(`kl_order_token_${orderId}`) || "";
    } catch {
      return "";
    }
  }, [orderId]);

  const tokenHeaders = useMemo(() => {
    const h: Record<string, string> = {};
    if (accessToken) h["X-Order-Token"] = accessToken;
    return h;
  }, [accessToken]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    fetch(`/api/orders/${encodeURIComponent(orderId)}`, {
      headers: tokenHeaders,
      credentials: "same-origin",
    })
      .then(async (res) => {
        const body = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(body.detail || "Order could not be opened.");
        }
        return body;
      })
      .then((data) => {
        if (!active) return;
        setOrder(data.order);
        setMethods(data.payment_methods || []);
        setSelectedMethod(data.order.payment_method_id || data.payment_methods?.[0]?.id || "upi");
        const channels = data.online_advance_channels || ["UPI / QR Settlement", "Credit / Debit Card", "Net Banking"];
        setAdvanceChannels(channels);
        if (data.order.online_advance_channel && channels.includes(data.order.online_advance_channel)) {
          setAdvanceChannel(data.order.online_advance_channel);
        } else if (channels.length > 0) {
          setAdvanceChannel(channels[0]);
        }
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : "Failed to load order.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [orderId, tokenHeaders]);

  async function handleDownloadReceipt() {
    if (!order) return;
    try {
      const res = await fetch(`/api/orders/${encodeURIComponent(order.id)}/receipt`, {
        headers: tokenHeaders,
        credentials: "same-origin",
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.detail || "Receipt download blocked.");
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `Davalath-Printers-Receipt-${order.id}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not download receipt.");
    }
  }

  async function handleConfirmPayment() {
    if (!order) return;
    setPaying(true);
    const toastId = toast.loading("Confirming payment & locking press slot...");
    try {
      const res = await fetch(`/api/orders/${encodeURIComponent(order.id)}/payment`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...tokenHeaders },
        credentials: "same-origin",
        body: JSON.stringify({
          payment_method_id: selectedMethod,
          complete_payment: true,
          online_advance_channel: selectedMethod === "cod" ? advanceChannel : "",
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.detail || "Could not complete payment.");
      }
      setOrder(data.order);
      toast.success("Payment confirmed! Official PDF receipt unlocked.", { id: toastId });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Payment failed.", { id: toastId });
    } finally {
      setPaying(false);
    }
  }

  if (loading) {
    return (
      <div className="kl-wrap" style={{ padding: "48px 0" }}>
        <div className="kl-card">Loading order estimate &amp; payment options...</div>
      </div>
    );
  }

  if (error || !order) {
    return (
      <div className="kl-wrap" style={{ padding: "48px 0" }}>
        <div className="kl-card">
          <h1 className="kl-h1" style={{ fontSize: 28 }}>Order Access Restricted</h1>
          <p className="kl-lead">{error || "Order not found."}</p>
          <button type="button" className="kl-btn kl-btn-primary" style={{ marginTop: 18 }} onClick={onPlaceAnother}>
            Open Order Studio
          </button>
        </div>
      </div>
    );
  }

  const total = Number(order.estimated_cost || 0);
  const half = Math.round(total * 50) / 100;
  const balanceAfterHalf = Math.round((total - half) * 100) / 100;
  const isCod = selectedMethod === "cod";
  const dueNow = isCod ? half : total;
  const dueLater = isCod ? balanceAfterHalf : 0;
  const activeMethodObj = methods.find((m) => m.id === selectedMethod);
  const c = order.cost_breakdown;

  return (
    <div className="kl-wrap">
      <div className="kl-page-head">
        <div>
          <h1 className="kl-h1">Estimated Cost &amp; Payment</h1>
          <p className="kl-lead" style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10 }}>
            <span>Order Reference:</span>
            <strong className="tabular">{order.id}</strong>
            <span className={`kl-badge ${statusTone(order.status) === "ok" ? "kl-badge-ok" : "kl-badge-accent"}`}>
              {order.status}
            </span>
          </p>
        </div>
      </div>

      <div className="kl-studio-grid">
        <div className="kl-stack">
          {/* Cost Table */}
          <section className="kl-card">
            <div className="kl-card-head">
              <h2 className="kl-card-title">Estimated Cost Breakdown</h2>
              <span className="kl-card-meta">Authoritative INR pricing</span>
            </div>

            <ul className="kl-summary-rows">
              <li>
                <span>
                  Printing ({c.sheets} sheets × {inr(c.per_sheet_rate)} / sheet · {c.color_mode_name}, {c.print_side_name})
                </span>
                <strong className="tabular">{inr(c.printing_cost)}</strong>
              </li>
              <li>
                <span>Binding ({c.binding_name})</span>
                <strong className="tabular">{inr(c.binding_cost)}</strong>
              </li>
              <li>
                <span>Print Subtotal</span>
                <strong className="tabular">{inr(c.print_subtotal)}</strong>
              </li>
              <li>
                <span>GST ({c.gst_rate_pct || 12}%)</span>
                <strong className="tabular">{inr(c.gst_amount)}</strong>
              </li>
              <li>
                <span>Delivery ({c.delivery_mode_name})</span>
                <strong className="tabular">{Number(c.delivery_fee) === 0 ? "FREE" : inr(c.delivery_fee)}</strong>
              </li>
            </ul>

            <div className="kl-total-box">
              <strong>Estimated Total Cost</strong>
              <span className="kl-total-figure">{inr(total)}</span>
            </div>
          </section>

          {/* Specs & Masked Address */}
          <section className="kl-card">
            <div className="kl-card-head">
              <h2 className="kl-card-title">Print Specifications &amp; Delivery</h2>
            </div>

            <ul className="kl-summary-rows">
              <li>
                <span>Format</span>
                <strong>{order.product_type_name}</strong>
              </li>
              <li>
                <span>Uploaded File</span>
                <strong>
                  {order.document_original_name} ({formatBytes(order.document_size_bytes)})
                </strong>
              </li>
              <li>
                <span>Sheets</span>
                <strong className="tabular">{order.sheets.toLocaleString()} sheets</strong>
              </li>
              <li>
                <span>Paper Stock</span>
                <strong>{order.material_name}</strong>
              </li>
              <li>
                <span>Size &amp; Binding</span>
                <strong>
                  {order.size_name} · {order.binding_name}
                </strong>
              </li>
              <li>
                <span>Ink &amp; Sides</span>
                <strong>
                  {order.color_mode_name} · {order.print_side_name}
                </strong>
              </li>
            </ul>

            <div className="kl-notice kl-notice-ok" style={{ marginTop: 14, display: "flex", gap: 10 }}>
              <MessageSquare size={17} style={{ color: "var(--ok)", flexShrink: 0, marginTop: 2 }} />
              <span>
                Order contact on file: <strong>{order.customer_phone}</strong> &middot; Live press stages appear in
                Order History (demo settlement mode &mdash; no live bank charge).
              </span>
            </div>

            {order.custom_instructions && (
              <div style={{ marginTop: 14 }}>
                <div className="kl-label" style={{ marginBottom: 6 }}>Custom Instructions</div>
                <div className="kl-notice" style={{ whiteSpace: "pre-line" }}>{order.custom_instructions}</div>
              </div>
            )}

            <div style={{ marginTop: 14 }}>
              <div className="kl-label" style={{ marginBottom: 6 }}>Delivery Address</div>
              <div className="kl-notice">
                <strong>{order.customer_name}</strong> · {order.customer_phone}
                {order.customer_email ? ` · ${order.customer_email}` : ""}
                <br />
                {order.address_line}
                <br />
                {order.city}, {order.state} — <strong className="tabular">{order.postal_code}</strong>
              </div>
            </div>
          </section>
        </div>

        {/* Sticky Payment Sidebar */}
        <aside className="kl-card kl-sticky">
          <div className="kl-card-head">
            <h2 className="kl-card-title">Payment &amp; Receipt</h2>
          </div>

          <div className="kl-notice kl-notice-warn" style={{ marginBottom: 14 }}>
            <strong>50% Online Advance Policy (COD / UPI on Delivery):</strong> Selecting Cash or UPI on Delivery
            requires <strong>50% (<span className="tabular">{inr(half)}</span>) online right now</strong>; the
            remaining 50% is settled on delivery.
          </div>

          {order.payment_completed && (
            <div className="kl-notice kl-notice-ok" style={{ marginBottom: 14 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 600 }}>
                <CheckCircle2 size={18} style={{ color: "var(--ok)" }} />
                <span>Order &amp; Payment Confirmed</span>
              </div>
              <div style={{ marginTop: 4, fontSize: 13 }}>
                {order.payment_method_id === "cod"
                  ? `Paid ${inr(order.paid_amount)} online (${order.online_advance_channel || "Online"}). Remaining ${inr(order.balance_on_delivery)} due on delivery.`
                  : `Paid ${inr(order.paid_amount)} online in full.`}
              </div>
              <div style={{ marginTop: 4, fontSize: 12, color: "var(--muted)" }} className="tabular">
                Txn Ref: {order.payment_txn_ref}
              </div>
            </div>
          )}

          <div className="kl-stack" style={{ gap: 10, marginBottom: 14 }}>
            {methods.map((m) => (
              <button
                key={m.id}
                type="button"
                className="kl-choice"
                data-selected={selectedMethod === m.id}
                onClick={() => setSelectedMethod(m.id)}
              >
                <div style={{ display: "flex", justifyContent: "space-between", width: "100%", gap: 8 }}>
                  <span className="kl-choice-title">{m.name}</span>
                  <span className="kl-badge">{m.badge}</span>
                </div>
                <div className="kl-choice-sub">{m.subtitle}</div>
              </button>
            ))}
          </div>

          {isCod && (
            <div className="kl-field" style={{ marginBottom: 12 }}>
              <label className="kl-label" htmlFor="kl-adv-channel">
                Pay 50% Online Advance Via
              </label>
              <select
                id="kl-adv-channel"
                className="kl-select"
                value={advanceChannel}
                onChange={(e) => setAdvanceChannel(e.target.value)}
              >
                {advanceChannels.map((ch) => (
                  <option key={ch} value={ch}>
                    {ch}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="kl-total-box" style={{ flexDirection: "column", alignItems: "stretch", gap: 8 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
              <span style={{ fontSize: 14 }}>Pay Online Now ({isCod ? "50% Advance" : "100%"})</span>
              <strong style={{ fontSize: 24, color: "var(--accent)", fontFamily: "var(--font-display)" }}>
                <NumberFlow
                  value={dueNow}
                  format={{ style: "currency", currency: "INR", maximumFractionDigits: 2 }}
                />
              </strong>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, color: "var(--muted)" }}>
              <span>Balance on Delivery</span>
              <strong className="tabular">{inr(dueLater)}</strong>
            </div>
          </div>

          {activeMethodObj && (
            <div className="kl-notice" style={{ marginTop: 12, fontSize: 13 }}>
              {activeMethodObj.instructions}
            </div>
          )}

          <button
            type="button"
            className="kl-btn kl-btn-primary no-print"
            style={{ width: "100%", marginTop: 14 }}
            disabled={paying}
            onClick={handleConfirmPayment}
          >
            {paying
              ? "Processing Payment..."
              : order.payment_completed
                ? `Update Payment (${inr(dueNow)})`
                : isCod
                  ? `Pay 50% Advance (${inr(dueNow)}) & Confirm COD`
                  : `Pay ${inr(dueNow)} Online & Complete Order`}
          </button>

          <div
            className={`kl-notice no-print ${order.payment_completed ? "kl-notice-ok" : ""}`}
            style={{ marginTop: 12, display: "flex", gap: 8, alignItems: "center", fontSize: 13 }}
          >
            {order.payment_completed ? (
              <>
                <CheckCircle2 size={16} style={{ color: "var(--ok)", flexShrink: 0 }} />
                <span>Official PDF receipt unlocked for download.</span>
              </>
            ) : (
              <>
                <Lock size={16} style={{ color: "var(--muted)", flexShrink: 0 }} />
                <span>Receipt download unlocks after payment (or 50% COD online advance).</span>
              </>
            )}
          </div>

          <div style={{ display: "flex", gap: 8, marginTop: 12 }} className="no-print">
            <button
              type="button"
              className={`kl-btn ${order.payment_completed ? "kl-btn-ink" : "kl-btn-secondary"}`}
              style={{ flex: 1 }}
              disabled={!order.payment_completed}
              onClick={handleDownloadReceipt}
            >
              <Download size={15} />
              <span>Receipt PDF</span>
            </button>
            <button
              type="button"
              className="kl-btn kl-btn-secondary"
              style={{ flex: 1 }}
              disabled={!order.payment_completed}
              onClick={() => window.print()}
            >
              <Printer size={15} />
              <span>Print</span>
            </button>
          </div>

          <button
            type="button"
            className="kl-btn kl-btn-secondary no-print"
            style={{ width: "100%", marginTop: 10 }}
            onClick={onPlaceAnother}
          >
            + Configure Another Print Run
          </button>
        </aside>
      </div>
    </div>
  );
}
