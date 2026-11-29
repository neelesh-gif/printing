import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertDialog } from "@base-ui/react/alert-dialog";
import { Tabs } from "@base-ui/react/tabs";
import NumberFlow from "@number-flow/react";
import { MotionConfig } from "motion/react";
import {
  Bar,
  BarChart,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  Download,
  LogOut,
  Moon,
  RefreshCw,
  Search,
  Star,
  Sun,
  Trash2,
} from "lucide-react";
import { Toaster, toast } from "sonner";
import { BrandMark } from "../components/BrandMark";
import type { FeedbackEntry, PrintOrder, PrivacyDeletionRequest, SupportTicket } from "../types/catalog";
import { applyTheme, formatBytes, getSavedTheme, inr, statusTone, type ThemeMode } from "../lib/format";

interface AdminStats {
  total: number;
  pending: number;
  printing: number;
  completed: number;
  estimated_revenue: number;
}

export function AdminApp() {
  const [theme, setTheme] = useState<ThemeMode>(() => getSavedTheme());
  const [authChecked, setAuthChecked] = useState(false);
  const [adminUser, setAdminUser] = useState<string | null>(null);

  const [loginUser, setLoginUser] = useState("");
  const [loginPass, setLoginPass] = useState("");
  const [loginBusy, setLoginBusy] = useState(false);

  const [stats, setStats] = useState<AdminStats>({
    total: 0,
    pending: 0,
    printing: 0,
    completed: 0,
    estimated_revenue: 0,
  });
  const [orders, setOrders] = useState<PrintOrder[]>([]);
  const [statuses, setStatuses] = useState<string[]>([]);
  const [statusFilter, setStatusFilter] = useState("All");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [editStatus, setEditStatus] = useState("");
  const [editNotes, setEditNotes] = useState("");
  const [savingOrder, setSavingOrder] = useState(false);

  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [ticketStatuses, setTicketStatuses] = useState<string[]>(["Open", "In Progress", "Resolved"]);
  const [feedbacks, setFeedbacks] = useState<FeedbackEntry[]>([]);
  const [avgRating, setAvgRating] = useState(0);
  const [privacyRequests, setPrivacyRequests] = useState<PrivacyDeletionRequest[]>([]);
  const [clearModalOpen, setClearModalOpen] = useState(false);
  const [clearing, setClearing] = useState(false);

  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  const loadAllData = useCallback(async () => {
    const qs = new URLSearchParams();
    if (statusFilter !== "All") qs.set("status", statusFilter);
    if (searchQuery.trim()) qs.set("q", searchQuery.trim());

    const [ordRes, supRes, fbRes, privRes] = await Promise.all([
      fetch(`/api/orders${qs.toString() ? `?${qs.toString()}` : ""}`, { cache: "no-store" }),
      fetch("/api/support", { cache: "no-store" }),
      fetch("/api/feedbacks", { cache: "no-store" }),
      fetch("/api/privacy-requests", { cache: "no-store" }),
    ]);

    if (ordRes.status === 401) {
      setAdminUser(null);
      return;
    }

    if (ordRes.ok) {
      const ordData = await ordRes.json();
      setStats(ordData.stats);
      setOrders(ordData.orders || []);
      setStatuses(ordData.statuses || []);
    }
    if (supRes.ok) {
      const supData = await supRes.json();
      setTickets(supData.tickets || []);
      if (supData.statuses) setTicketStatuses(supData.statuses);
    }
    if (fbRes.ok) {
      const fbData = await fbRes.json();
      setFeedbacks(fbData.feedbacks || []);
      setAvgRating(fbData.average_rating || 0);
    }
    if (privRes.ok) {
      const privData = await privRes.json();
      setPrivacyRequests(privData.requests || []);
    }
  }, [statusFilter, searchQuery]);

  useEffect(() => {
    fetch("/api/me", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.username) {
          setAdminUser(d.username);
        } else {
          setAdminUser(null);
        }
      })
      .finally(() => setAuthChecked(true));
  }, []);

  useEffect(() => {
    if (adminUser) {
      loadAllData();
    }
  }, [adminUser, loadAllData]);

  const selectedOrder = useMemo(
    () => orders.find((o) => o.id === selectedOrderId) || null,
    [orders, selectedOrderId]
  );

  useEffect(() => {
    if (selectedOrder) {
      setEditStatus(selectedOrder.status);
      setEditNotes(selectedOrder.admin_notes || "");
    }
  }, [selectedOrder]);

  const formatChartData = useMemo(() => {
    const map = new Map<string, { name: string; revenue: number; count: number }>();
    for (const o of orders) {
      if (o.status === "Cancelled") continue;
      const key = (o.product_type_name || "Sheets").split("/")[0].trim();
      const prev = map.get(key) || { name: key, revenue: 0, count: 0 };
      prev.revenue += Number(o.estimated_cost || 0);
      prev.count += 1;
      map.set(key, prev);
    }
    return Array.from(map.values());
  }, [orders]);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setLoginBusy(true);
    const id = toast.loading("Authenticating operator session...");
    try {
      const res = await fetch("/api/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: loginUser.trim(), password: loginPass }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.detail || "Invalid credentials.");
      setAdminUser(data.username);
      if (window.location.pathname === "/login") {
        window.history.replaceState({}, "", "/");
      }
      toast.success("Signed in to Operations Desk.", { id });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Login failed.", { id });
    } finally {
      setLoginBusy(false);
    }
  }

  async function handleLogout() {
    await fetch("/api/logout", { method: "POST" });
    setAdminUser(null);
    window.history.replaceState({}, "", "/login");
    toast.success("Signed out of Admin Portal.");
  }

  async function handleSaveOrder() {
    if (!selectedOrder) return;
    setSavingOrder(true);
    const id = toast.loading(`Updating ${selectedOrder.id}...`);
    try {
      const res = await fetch(`/api/orders/${encodeURIComponent(selectedOrder.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: editStatus, admin_notes: editNotes }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.detail || "Update failed.");
      await loadAllData();
      toast.success(`Saved ${selectedOrder.id} (${editStatus}).`, { id });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Update failed.", { id });
    } finally {
      setSavingOrder(false);
    }
  }

  async function handleUpdateTicket(ticketId: string, nextStatus: string) {
    const id = toast.loading("Updating support ticket...");
    try {
      const res = await fetch(`/api/support/${encodeURIComponent(ticketId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      if (!res.ok) throw new Error("Failed to update ticket.");
      await loadAllData();
      toast.success(`Ticket ${ticketId} marked ${nextStatus}.`, { id });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Update failed.", { id });
    }
  }

  async function handleClearHistory() {
    setClearing(true);
    const id = toast.loading("Clearing orders, files, tickets, and feedback...");
    try {
      const res = await fetch("/api/history", { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.detail || "Failed to clear history.");
      setSelectedOrderId(null);
      setClearModalOpen(false);
      await loadAllData();
      toast.success(
        `Cleared ${data.deleted_orders} orders, ${data.deleted_files} files, ${data.deleted_tickets} tickets.`,
        { id }
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Clear failed.", { id });
    } finally {
      setClearing(false);
    }
  }

  async function handleFulfillPrivacyRequest(reqId: string) {
    const id = toast.loading("Anonymizing personal records & deleting files...");
    try {
      const res = await fetch(`/api/privacy-requests/${encodeURIComponent(reqId)}/fulfill`, {
        method: "POST",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.detail || "Could not fulfill deletion request.");
      await loadAllData();
      toast.success(`Fulfilled ${reqId} (${data.request?.scrubbed_orders ?? 0} orders anonymized).`, { id });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Fulfillment failed.", { id });
    }
  }

  function toggleTheme() {
    setTheme((t) => (t === "dark" ? "light" : "dark"));
  }

  if (!authChecked) {
    return (
      <div className="kl-wrap" style={{ padding: "64px 0" }}>
        <div className="kl-card">Checking operator session...</div>
      </div>
    );
  }

  if (!adminUser) {
    return (
      <MotionConfig reducedMotion="user">
        <Toaster theme={theme} richColors position="bottom-right" />
        <div
          style={{
            minHeight: "100dvh",
            display: "grid",
            placeItems: "center",
            padding: 24,
          }}
        >
          <div className="kl-card" style={{ width: "min(100%, 440px)" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <BrandMark size={22} />
                <span style={{ fontFamily: "var(--font-display)", fontSize: 22 }}>Davalath Printers</span>
              </div>
              <button type="button" className="kl-icon-btn" onClick={toggleTheme} aria-label="Toggle theme">
                {theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}
              </button>
            </div>

            <h1 className="kl-h1" style={{ fontSize: 28, marginBottom: 6 }}>
              Press Operations Sign In
            </h1>
            <p className="kl-lead" style={{ fontSize: 14, marginBottom: 20 }}>
              Protected console for paid print runs, uploaded customer files, support tickets, and ratings.
            </p>

            <form className="kl-stack" style={{ gap: 14 }} onSubmit={handleLogin}>
              <div className="kl-field">
                <label className="kl-label" htmlFor="adm-user">
                  Operator Username
                </label>
                <input
                  id="adm-user"
                  type="text"
                  className="kl-input"
                  value={loginUser}
                  onChange={(e) => setLoginUser(e.target.value)}
                  placeholder="Enter operator username"
                  autoComplete="username"
                  required
                />
              </div>
              <div className="kl-field">
                <label className="kl-label" htmlFor="adm-pass">
                  Password
                </label>
                <input
                  id="adm-pass"
                  type="password"
                  className="kl-input"
                  value={loginPass}
                  onChange={(e) => setLoginPass(e.target.value)}
                  placeholder="Enter admin password"
                  autoComplete="current-password"
                  required
                />
              </div>
              <button type="submit" className="kl-btn kl-btn-primary" disabled={loginBusy}>
                {loginBusy ? "Signing In..." : "Sign In to Operations Desk"}
              </button>
            </form>
          </div>
        </div>
      </MotionConfig>
    );
  }

  return (
    <MotionConfig reducedMotion="user">
      <Toaster theme={theme} richColors position="bottom-right" />
      <header className="kl-header">
        <a className="kl-skip-link" href="#main-content">
          Skip to operations desk
        </a>
        <div className="kl-wrap kl-header-inner">
          <div className="kl-brand">
            <BrandMark size={20} />
            <span>Davalath Printers Operations Desk</span>
            <span className="kl-badge kl-badge-ok">Paid Queue</span>
          </div>

          <div className="kl-header-actions">
            <button
              type="button"
              className="kl-btn kl-btn-secondary kl-btn-sm"
              onClick={() => {
                loadAllData();
                toast.success("Refreshed press queue.");
              }}
            >
              <RefreshCw size={14} />
              <span>Refresh</span>
            </button>

            <AlertDialog.Root open={clearModalOpen} onOpenChange={setClearModalOpen}>
              <AlertDialog.Trigger className="kl-btn kl-btn-secondary kl-btn-sm" style={{ color: "var(--danger)" }}>
                <Trash2 size={14} />
                <span>Clear All History</span>
              </AlertDialog.Trigger>
              <AlertDialog.Portal>
                <AlertDialog.Backdrop className="kl-backdrop" />
                <AlertDialog.Popup className="kl-dialog">
                  <AlertDialog.Title className="kl-card-title" style={{ color: "var(--danger)" }}>
                    Clear All History?
                  </AlertDialog.Title>
                  <AlertDialog.Description style={{ color: "var(--muted)", margin: "10px 0 20px", fontSize: 14 }}>
                    This permanently deletes all placed orders, uploaded print documents, support tickets, and customer
                    feedback entries. Registered customer login accounts remain intact.
                  </AlertDialog.Description>
                  <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
                    <AlertDialog.Close className="kl-btn kl-btn-secondary kl-btn-sm">Cancel</AlertDialog.Close>
                    <button
                      type="button"
                      className="kl-btn kl-btn-danger kl-btn-sm"
                      disabled={clearing}
                      onClick={handleClearHistory}
                    >
                      {clearing ? "Clearing..." : "Yes, Clear All History"}
                    </button>
                  </div>
                </AlertDialog.Popup>
              </AlertDialog.Portal>
            </AlertDialog.Root>

            <button type="button" className="kl-icon-btn" onClick={toggleTheme} aria-label="Toggle theme">
              {theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}
            </button>

            <button type="button" className="kl-btn kl-btn-secondary kl-btn-sm" onClick={handleLogout}>
              <LogOut size={14} />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      </header>

      <main id="main-content" tabIndex={-1} className="kl-wrap" style={{ paddingTop: 28, paddingBottom: 64 }}>
        {/* KPIs */}
        <section className="kl-kpi-grid" aria-label="Key press metrics">
          <div className="kl-kpi-card">
            <div className="kl-kpi-label">Paid Orders</div>
            <div className="kl-kpi-value">
              <NumberFlow value={stats.total} />
            </div>
          </div>
          <div className="kl-kpi-card">
            <div className="kl-kpi-label">Confirmed Queue</div>
            <div className="kl-kpi-value">
              <NumberFlow value={stats.pending} />
            </div>
          </div>
          <div className="kl-kpi-card">
            <div className="kl-kpi-label">In Press / Dispatch</div>
            <div className="kl-kpi-value">
              <NumberFlow value={stats.printing} />
            </div>
          </div>
          <div className="kl-kpi-card">
            <div className="kl-kpi-label">Completed</div>
            <div className="kl-kpi-value">
              <NumberFlow value={stats.completed} />
            </div>
          </div>
          <div className="kl-kpi-card">
            <div className="kl-kpi-label">Est. Order Value</div>
            <div className="kl-kpi-value">
              <NumberFlow
                value={stats.estimated_revenue}
                format={{ style: "currency", currency: "INR", maximumFractionDigits: 0 }}
              />
            </div>
          </div>
        </section>

        <Tabs.Root defaultValue="orders">
          <Tabs.List style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 20 }}>
            <Tabs.Tab value="orders" className="kl-chip" style={{ minHeight: 38, padding: "0 16px" }}>
              Orders Desk ({orders.length})
            </Tabs.Tab>
            <Tabs.Tab value="support" className="kl-chip" style={{ minHeight: 38, padding: "0 16px" }}>
              Support Requests ({tickets.length})
            </Tabs.Tab>
            <Tabs.Tab value="feedback" className="kl-chip" style={{ minHeight: 38, padding: "0 16px" }}>
              Customer Feedback ({feedbacks.length})
            </Tabs.Tab>
            <Tabs.Tab value="privacy" className="kl-chip" style={{ minHeight: 38, padding: "0 16px" }}>
              Deletion Requests ({privacyRequests.filter((r) => r.status !== "Completed").length})
            </Tabs.Tab>
          </Tabs.List>

          {/* View 1: Orders Desk */}
          <Tabs.Panel value="orders">
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                gap: 12,
                justifyContent: "space-between",
                alignItems: "center",
                marginBottom: 16,
              }}
            >
              <div className="kl-chips">
                {["All", ...statuses].map((st) => (
                  <button
                    key={st}
                    type="button"
                    className="kl-chip"
                    data-active={statusFilter === st}
                    onClick={() => setStatusFilter(st)}
                  >
                    {st}
                  </button>
                ))}
              </div>

              <div style={{ position: "relative", minWidth: 260 }}>
                <Search
                  size={15}
                  style={{
                    position: "absolute",
                    left: 12,
                    top: "50%",
                    transform: "translateY(-50%)",
                    color: "var(--muted)",
                  }}
                />
                <input
                  type="search"
                  className="kl-input"
                  style={{ paddingLeft: 36, minHeight: 40, fontSize: 14 }}
                  placeholder="Search ID, name, phone, city, file..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
              </div>
            </div>

            {formatChartData.length > 0 && (
              <section className="kl-card" style={{ marginBottom: 20, padding: "20px 24px" }}>
                <div className="kl-card-head" style={{ marginBottom: 14 }}>
                  <h2 className="kl-card-title" style={{ fontSize: 19 }}>
                    Order Value by Format
                  </h2>
                  <span className="kl-card-meta">Paid runs excluding cancelled</span>
                </div>
                <div style={{ width: "100%", height: 190 }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={formatChartData}>
                      <XAxis dataKey="name" stroke="var(--muted)" fontSize={12} tickLine={false} />
                      <YAxis stroke="var(--muted)" fontSize={12} tickLine={false} />
                      <RechartsTooltip
                        formatter={(value: unknown) => inr(Number(value))}
                        contentStyle={{
                          background: "var(--card)",
                          border: "1px solid var(--line-strong)",
                          borderRadius: 8,
                          color: "var(--ink)",
                        }}
                      />
                      <Bar dataKey="revenue" fill="var(--accent)" radius={[6, 6, 0, 0]} maxBarSize={68} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </section>
            )}

            <div className="kl-admin-split">
              <section className="kl-card" style={{ padding: 0, overflow: "hidden" }}>
                <div className="kl-table-wrap">
                  <table className="kl-table">
                    <thead>
                      <tr>
                        <th>Order</th>
                        <th>Customer</th>
                        <th>Print Specs</th>
                        <th>Payment</th>
                        <th>Estimate</th>
                        <th>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {orders.length === 0 ? (
                        <tr>
                          <td colSpan={6} style={{ textAlign: "center", color: "var(--muted)", padding: 32 }}>
                            No paid orders match the current filter.
                          </td>
                        </tr>
                      ) : (
                        orders.map((o) => (
                          <tr
                            key={o.id}
                            tabIndex={0}
                            data-selected={o.id === selectedOrderId}
                            onClick={() => setSelectedOrderId(o.id)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter" || e.key === " ") {
                                e.preventDefault();
                                setSelectedOrderId(o.id);
                              }
                            }}
                          >
                            <td>
                              <strong className="tabular">{o.id}</strong>
                              <div style={{ fontSize: 12, color: "var(--muted)" }}>{o.city}</div>
                            </td>
                            <td>
                              <div>{o.customer_name}</div>
                              <div className="tabular" style={{ fontSize: 12, color: "var(--muted)" }}>
                                {o.customer_phone}
                              </div>
                            </td>
                            <td>
                              <div>{o.product_type_name}</div>
                              <div style={{ fontSize: 12, color: "var(--muted)" }}>
                                {o.sheets} sh · {o.material_name} · {o.binding_name}
                              </div>
                            </td>
                            <td style={{ fontSize: 13 }}>
                              <div>{o.payment_method_name}</div>
                              <div className="tabular" style={{ fontSize: 12, color: "var(--ok)" }}>
                                Paid {inr(o.paid_amount)}
                              </div>
                            </td>
                            <td className="tabular">
                              <strong>{inr(o.estimated_cost)}</strong>
                            </td>
                            <td>
                              <span
                                className={`kl-badge ${
                                  statusTone(o.status) === "ok" ? "kl-badge-ok" : "kl-badge-accent"
                                }`}
                              >
                                {o.status}
                              </span>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </section>

              <aside className="kl-card kl-sticky">
                {!selectedOrder ? (
                  <p style={{ color: "var(--muted)", textAlign: "center", margin: "24px 0" }}>
                    Select an order row to inspect decrypted customer details, custom press instructions, and download
                    the uploaded print file.
                  </p>
                ) : (
                  <div className="kl-stack" style={{ gap: 14 }}>
                    <div className="kl-card-head" style={{ marginBottom: 0 }}>
                      <div>
                        <h3 className="kl-card-title tabular" style={{ fontSize: 20 }}>
                          {selectedOrder.id}
                        </h3>
                        <span style={{ fontSize: 12, color: "var(--muted)" }}>{selectedOrder.payment_status}</span>
                      </div>
                      <a
                        className="kl-btn kl-btn-primary kl-btn-sm"
                        href={`/api/orders/${encodeURIComponent(selectedOrder.id)}/document`}
                      >
                        <Download size={14} />
                        <span>Download File</span>
                      </a>
                    </div>

                    <ul className="kl-summary-rows">
                      <li>
                        <span>Document</span>
                        <strong>
                          {selectedOrder.document_original_name} ({formatBytes(selectedOrder.document_size_bytes)})
                        </strong>
                      </li>
                      <li>
                        <span>Format &amp; Sheets</span>
                        <strong className="tabular">
                          {selectedOrder.product_type_name} · {selectedOrder.sheets}
                        </strong>
                      </li>
                      <li>
                        <span>Specs</span>
                        <strong>
                          {selectedOrder.material_name} · {selectedOrder.size_name} · {selectedOrder.binding_name}
                        </strong>
                      </li>
                      <li>
                        <span>Ink &amp; Sides</span>
                        <strong>
                          {selectedOrder.color_mode_name} · {selectedOrder.print_side_name}
                        </strong>
                      </li>
                      <li>
                        <span>Paid / Balance</span>
                        <strong className="tabular">
                          {inr(selectedOrder.paid_amount)} / {inr(selectedOrder.balance_on_delivery)}
                        </strong>
                      </li>
                    </ul>

                    <div className="kl-notice">
                      <strong>{selectedOrder.customer_name}</strong> ·{" "}
                      <span className="tabular">{selectedOrder.customer_phone}</span>
                      {selectedOrder.customer_email ? ` · ${selectedOrder.customer_email}` : ""}
                      <br />
                      {selectedOrder.address_line}
                      <br />
                      {selectedOrder.city}, {selectedOrder.state} — {selectedOrder.postal_code}
                    </div>

                    {selectedOrder.custom_instructions && (
                      <div className="kl-notice kl-notice-warn" style={{ whiteSpace: "pre-line" }}>
                        <strong>Custom Instructions:</strong>
                        <br />
                        {selectedOrder.custom_instructions}
                      </div>
                    )}

                    <div className="kl-field">
                      <label className="kl-label" htmlFor="adm-status">
                        Production Status
                      </label>
                      <select
                        id="adm-status"
                        className="kl-select"
                        value={editStatus}
                        onChange={(e) => setEditStatus(e.target.value)}
                      >
                        {statuses.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="kl-field">
                      <label className="kl-label" htmlFor="adm-notes">
                        Internal Press Notes
                      </label>
                      <textarea
                        id="adm-notes"
                        className="kl-textarea"
                        style={{ minHeight: 74 }}
                        value={editNotes}
                        onChange={(e) => setEditNotes(e.target.value)}
                        placeholder="Tray calibration, courier AWB, binding batch..."
                      />
                    </div>

                    <button
                      type="button"
                      className="kl-btn kl-btn-primary"
                      disabled={savingOrder}
                      onClick={handleSaveOrder}
                    >
                      {savingOrder ? "Saving..." : "Update Order Status & Notes"}
                    </button>
                  </div>
                )}
              </aside>
            </div>
          </Tabs.Panel>

          {/* View 2: Support Requests */}
          <Tabs.Panel value="support">
            <section className="kl-card" style={{ padding: 0, overflow: "hidden" }}>
              <div className="kl-table-wrap">
                <table className="kl-table">
                  <thead>
                    <tr>
                      <th>Ticket</th>
                      <th>Customer Contact</th>
                      <th>Topic</th>
                      <th>Message</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {tickets.length === 0 ? (
                      <tr>
                        <td colSpan={5} style={{ textAlign: "center", color: "var(--muted)", padding: 32 }}>
                          No support requests submitted yet.
                        </td>
                      </tr>
                    ) : (
                      tickets.map((t) => (
                        <tr key={t.id}>
                          <td>
                            <strong className="tabular">{t.id}</strong>
                          </td>
                          <td>
                            <div>{t.name}</div>
                            <div style={{ fontSize: 12, color: "var(--muted)" }} className="tabular">
                              {[t.phone, t.email].filter(Boolean).join(" · ") || "No contact"}
                            </div>
                          </td>
                          <td>{t.topic}</td>
                          <td style={{ maxWidth: 340 }}>{t.message}</td>
                          <td>
                            <select
                              className="kl-select"
                              style={{ minHeight: 36, fontSize: 13, minWidth: 135 }}
                              value={t.status}
                              aria-label={`Status for ticket ${t.id}`}
                              onChange={(e) => handleUpdateTicket(t.id, e.target.value)}
                            >
                              {ticketStatuses.map((st) => (
                                <option key={st} value={st}>
                                  {st}
                                </option>
                              ))}
                            </select>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          </Tabs.Panel>

          {/* View 3: Customer Feedback */}
          <Tabs.Panel value="feedback">
            <div style={{ marginBottom: 14, fontSize: 15 }}>
              Average Rating:{" "}
              <strong className="tabular" style={{ color: "var(--accent)" }}>
                {avgRating.toFixed(1)} / 5.0
              </strong>{" "}
              · Total Reviews: <strong className="tabular">{feedbacks.length}</strong>
            </div>

            <section className="kl-card" style={{ padding: 0, overflow: "hidden" }}>
              <div className="kl-table-wrap">
                <table className="kl-table">
                  <thead>
                    <tr>
                      <th>ID</th>
                      <th>Customer</th>
                      <th>Rating</th>
                      <th>Category</th>
                      <th>Comment</th>
                    </tr>
                  </thead>
                  <tbody>
                    {feedbacks.length === 0 ? (
                      <tr>
                        <td colSpan={5} style={{ textAlign: "center", color: "var(--muted)", padding: 32 }}>
                          No customer feedback recorded yet.
                        </td>
                      </tr>
                    ) : (
                      feedbacks.map((f) => (
                        <tr key={f.id}>
                          <td>
                            <strong className="tabular">{f.id}</strong>
                          </td>
                          <td>
                            <div>{f.name}</div>
                            <div style={{ fontSize: 12, color: "var(--muted)" }}>Public review</div>
                          </td>
                          <td className="tabular">
                            <span style={{ display: "inline-flex", alignItems: "center", gap: 4, color: "var(--accent)" }}>
                              <Star size={14} fill="currentColor" />
                              {f.rating} / 5
                            </span>
                          </td>
                          <td>{f.category}</td>
                          <td style={{ maxWidth: 360 }}>{f.message}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          </Tabs.Panel>

          {/* View 4: Data Deletion Requests */}
          <Tabs.Panel value="privacy">
            <section className="kl-card" style={{ padding: 0, overflow: "hidden" }}>
              <div className="kl-table-wrap">
                <table className="kl-table">
                  <thead>
                    <tr>
                      <th>Request ID</th>
                      <th>Type</th>
                      <th>Requester</th>
                      <th>Order Ref</th>
                      <th>Reason</th>
                      <th>Status</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {privacyRequests.length === 0 ? (
                      <tr>
                        <td colSpan={7} style={{ textAlign: "center", color: "var(--muted)", padding: 32 }}>
                          No personal data deletion requests submitted yet.
                        </td>
                      </tr>
                    ) : (
                      privacyRequests.map((req) => (
                        <tr key={req.id}>
                          <td>
                            <strong className="tabular">{req.id}</strong>
                          </td>
                          <td>{req.request_type}</td>
                          <td>
                            <div>{req.requester_name || "Anonymized"}</div>
                            <div style={{ fontSize: 12, color: "var(--muted)" }}>
                              {req.requester_email || "Removed"}
                            </div>
                          </td>
                          <td className="tabular">{req.order_id || "All matching"}</td>
                          <td style={{ maxWidth: 280 }}>{req.reason || "—"}</td>
                          <td>
                            <span className={`kl-badge ${req.status === "Completed" ? "kl-badge-ok" : "kl-badge-accent"}`}>
                              {req.status}
                            </span>
                          </td>
                          <td>
                            {req.status !== "Completed" ? (
                              <button
                                type="button"
                                className="kl-btn kl-btn-danger kl-btn-sm"
                                onClick={() => handleFulfillPrivacyRequest(req.id)}
                              >
                                Fulfill &amp; Erase PII
                              </button>
                            ) : (
                              <span style={{ fontSize: 12, color: "var(--muted)" }}>Anonymized</span>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          </Tabs.Panel>
        </Tabs.Root>
      </main>
    </MotionConfig>
  );
}
