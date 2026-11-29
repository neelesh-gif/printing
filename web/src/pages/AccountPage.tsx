import { useEffect, useMemo, useState } from "react";
import { Tabs } from "@base-ui/react/tabs";
import { Download, ExternalLink, History, LogOut, Package, RotateCcw, Search, User } from "lucide-react";
import { toast } from "sonner";
import type { CatalogResponse, CustomerProfile, PrintOrder } from "../types/catalog";
import { inr, statusTone } from "../lib/format";

interface AccountPageProps {
  catalog: CatalogResponse;
  customer: CustomerProfile | null;
  initialTab?: "history" | "profile";
  onTabChange?: (tab: "history" | "profile") => void;
  onOrdersLoaded?: (count: number) => void;
  onAuthChange: (cust: CustomerProfile | null) => void;
  onLogout?: () => Promise<void> | void;
  onOpenOrder: (orderId: string) => void;
  onReorder?: (order: PrintOrder) => void;
  onNewOrder: () => void;
}

export function AccountPage({
  catalog,
  customer,
  initialTab = "history",
  onTabChange,
  onOrdersLoaded,
  onAuthChange,
  onLogout,
  onOpenOrder,
  onReorder,
  onNewOrder,
}: AccountPageProps) {
  const [orders, setOrders] = useState<PrintOrder[]>([]);
  const [loadingOrders, setLoadingOrders] = useState(false);
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "pending" | "completed">("all");
  const [lookupId, setLookupId] = useState("");

  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");

  const [regName, setRegName] = useState("");
  const [regPhone, setRegPhone] = useState("");
  const [regEmail, setRegEmail] = useState("");
  const [regPassword, setRegPassword] = useState("");
  const [regAvatar, setRegAvatar] = useState(catalog.avatars[0]?.url || "/assets/avatars/avatar_1.svg");
  const [regPrivacyConsent, setRegPrivacyConsent] = useState(false);
  const [regAgeConfirmed, setRegAgeConfirmed] = useState(false);
  const [regMarketingOptIn, setRegMarketingOptIn] = useState(false);
  const [busy, setBusy] = useState(false);

  const [editName, setEditName] = useState(customer?.name || "");
  const [editPhone, setEditPhone] = useState(customer?.phone || "");
  const [editAvatar, setEditAvatar] = useState(customer?.avatar_url || catalog.avatars[0]?.url || "/assets/avatars/avatar_1.svg");
  const [savingProfile, setSavingProfile] = useState(false);

  const [prefBusy, setPrefBusy] = useState(false);
  const [delPassword, setDelPassword] = useState("");
  const [delPhrase, setDelPhrase] = useState("");
  const [delReason, setDelReason] = useState("");
  const [deletingAcct, setDeletingAcct] = useState(false);

  useEffect(() => {
    if (customer) {
      setEditName(customer.name || "");
      setEditPhone(customer.phone || "");
      setEditAvatar(customer.avatar_url || catalog.avatars[0]?.url || "/assets/avatars/avatar_1.svg");
    }
  }, [customer, catalog.avatars]);

  useEffect(() => {
    if (!customer) {
      setOrders([]);
      return;
    }
    setLoadingOrders(true);
    fetch("/api/auth/orders", { cache: "no-store", credentials: "same-origin" })
      .then((r) => (r.ok ? r.json() : { orders: [] }))
      .then((data) => {
        const list: PrintOrder[] = data.orders || [];
        setOrders(list);
        onOrdersLoaded?.(list.length);
      })
      .catch(() => {})
      .finally(() => setLoadingOrders(false));
  }, [customer, onOrdersLoaded]);

  const filteredOrders = useMemo(() => {
    if (statusFilter === "all") return orders;
    if (statusFilter === "pending") return orders.filter((o) => !o.payment_completed);
    if (statusFilter === "completed") return orders.filter((o) => o.status === "Completed");
    return orders.filter(
      (o) => o.payment_completed && o.status !== "Completed" && o.status !== "Cancelled"
    );
  }, [orders, statusFilter]);

  const metrics = useMemo(() => {
    const sheets = orders.reduce((acc, o) => acc + (Number(o.sheets) || 0), 0);
    const total = orders.reduce((acc, o) => acc + (Number(o.estimated_cost) || 0), 0);
    return { count: orders.length, sheets, total };
  }, [orders]);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const id = toast.loading("Signing in...");
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: loginEmail.trim(), password: loginPassword }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.detail || "Sign-in failed.");
      onAuthChange(data.customer);
      toast.success(`Welcome back, ${data.customer.name}`, { id });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Sign-in failed.", { id });
    } finally {
      setBusy(false);
    }
  }

  async function handleRegister(e: React.FormEvent) {
    e.preventDefault();
    if (!regPrivacyConsent || !regAgeConfirmed) {
      toast.error("Please accept Privacy/Terms and confirm age 18+ or guardian permission.");
      return;
    }
    setBusy(true);
    const id = toast.loading("Creating your encrypted customer account...");
    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: regName.trim(),
          phone: regPhone.trim(),
          email: regEmail.trim(),
          password: regPassword,
          avatar_url: regAvatar,
          privacy_consent: regPrivacyConsent,
          age_confirmed: regAgeConfirmed,
          marketing_opt_in: regMarketingOptIn,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.detail || "Registration failed.");
      onAuthChange(data.customer);
      toast.success(`Account created for ${data.customer.name}`, { id });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Registration failed.", { id });
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    setSavingProfile(true);
    const tid = toast.loading("Updating your profile...");
    try {
      const res = await fetch("/api/auth/profile", {
        method: "PATCH",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: editName.trim(),
          phone: editPhone.trim(),
          avatar_url: editAvatar,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.detail || "Could not update profile.");
      onAuthChange(data.customer);
      toast.success("Profile updated and saved.", { id: tid });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Update failed.", { id: tid });
    } finally {
      setSavingProfile(false);
    }
  }

  async function handleEmailPreference(emailUnsubscribed: boolean, marketingOptIn: boolean) {
    setPrefBusy(true);
    const tid = toast.loading("Saving email preferences...");
    try {
      const res = await fetch("/api/auth/preferences", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email_unsubscribed: emailUnsubscribed,
          marketing_opt_in: emailUnsubscribed ? false : marketingOptIn,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.detail || "Could not update email preferences.");
      onAuthChange(data.customer);
      toast.success(emailUnsubscribed ? "Unsubscribed from non-essential emails." : "Email preferences saved.", {
        id: tid,
      });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Update failed.", { id: tid });
    } finally {
      setPrefBusy(false);
    }
  }

  async function handleDeleteAccount(e: React.FormEvent) {
    e.preventDefault();
    setDeletingAcct(true);
    const tid = toast.loading("Erasing account and scrubbing personal order data...");
    try {
      const res = await fetch("/api/auth/delete-account", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          password: delPassword,
          confirm_phrase: delPhrase.trim(),
          reason: delReason.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.detail || "Could not delete account.");
      onAuthChange(null);
      setDelPassword("");
      setDelPhrase("");
      toast.success("Account erased and order contact details anonymized.", { id: tid });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Deletion failed.", { id: tid });
    } finally {
      setDeletingAcct(false);
    }
  }

  async function handleLogoutClick() {
    if (onLogout) {
      await onLogout();
      return;
    }
    await fetch("/api/auth/logout", { method: "POST", credentials: "same-origin" });
    onAuthChange(null);
    toast.success("Signed out safely.");
  }

  function handleLookup(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = lookupId.trim().toUpperCase();
    if (!cleaned) return;
    onOpenOrder(cleaned);
  }

  if (!customer) {
    return (
      <div className="kl-wrap" style={{ paddingBottom: 64 }}>
        <div className="kl-page-head">
          <div>
            <h1 className="kl-h1">Customer Account &amp; Order History</h1>
            <p className="kl-lead">
              Sign in or register to view previous print orders, track press progress, and download receipts.
            </p>
          </div>
        </div>

        <div className="kl-card" style={{ maxWidth: 560 }}>
          <Tabs.Root defaultValue="login">
            <Tabs.List
              style={{
                display: "flex",
                gap: 8,
                borderBottom: "1px solid var(--line)",
                paddingBottom: 14,
                marginBottom: 18,
              }}
            >
              <Tabs.Tab value="login" className="kl-chip" style={{ minHeight: 38, padding: "0 16px" }}>
                Sign In
              </Tabs.Tab>
              <Tabs.Tab value="register" className="kl-chip" style={{ minHeight: 38, padding: "0 16px" }}>
                Create Account
              </Tabs.Tab>
            </Tabs.List>

            <Tabs.Panel value="login">
              <form className="kl-stack" style={{ gap: 14 }} onSubmit={handleLogin}>
                <div className="kl-field">
                  <label className="kl-label" htmlFor="acc-login-email">
                    Email Address
                  </label>
                  <input
                    id="acc-login-email"
                    type="email"
                    className="kl-input"
                    value={loginEmail}
                    onChange={(e) => setLoginEmail(e.target.value)}
                    placeholder="you@example.com"
                    required
                  />
                </div>
                <div className="kl-field">
                  <label className="kl-label" htmlFor="acc-login-pass">
                    Password
                  </label>
                  <input
                    id="acc-login-pass"
                    type="password"
                    className="kl-input"
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    placeholder="Your password"
                    required
                  />
                </div>
                <button type="submit" className="kl-btn kl-btn-primary" disabled={busy}>
                  Sign In to Davalath Printers
                </button>
              </form>
            </Tabs.Panel>

            <Tabs.Panel value="register">
              <form className="kl-stack" style={{ gap: 14 }} onSubmit={handleRegister}>
                <div className="kl-field">
                  <span className="kl-label">Choose Profile Mark</span>
                  <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                    {catalog.avatars.map((av) => (
                      <button
                        key={av.id}
                        type="button"
                        onClick={() => setRegAvatar(av.url)}
                        aria-label={av.label}
                        style={{
                          padding: 3,
                          borderRadius: "50%",
                          border: regAvatar === av.url ? "2px solid var(--accent)" : "2px solid transparent",
                          background: "transparent",
                          cursor: "pointer",
                        }}
                      >
                        <img src={av.url} alt={av.label} width={44} height={44} style={{ display: "block", borderRadius: "50%" }} />
                      </button>
                    ))}
                  </div>
                </div>

                <div className="kl-field-grid">
                  <div className="kl-field">
                    <label className="kl-label" htmlFor="acc-reg-name">
                      Full Name
                    </label>
                    <input
                      id="acc-reg-name"
                      className="kl-input"
                      value={regName}
                      onChange={(e) => setRegName(e.target.value)}
                      required
                    />
                  </div>
                  <div className="kl-field">
                    <label className="kl-label" htmlFor="acc-reg-phone">
                      Phone Number
                    </label>
                    <input
                      id="acc-reg-phone"
                      className="kl-input tabular"
                      value={regPhone}
                      onChange={(e) => setRegPhone(e.target.value)}
                      placeholder="+91 98XXXXXXXX"
                      required
                    />
                  </div>
                </div>

                <div className="kl-field">
                  <label className="kl-label" htmlFor="acc-reg-email">
                    Email Address
                  </label>
                  <input
                    id="acc-reg-email"
                    type="email"
                    className="kl-input"
                    value={regEmail}
                    onChange={(e) => setRegEmail(e.target.value)}
                    required
                  />
                </div>
                <div className="kl-field">
                  <label className="kl-label" htmlFor="acc-reg-pass">
                    Password (min 8 chars, letters + number)
                  </label>
                  <input
                    id="acc-reg-pass"
                    type="password"
                    className="kl-input"
                    value={regPassword}
                    onChange={(e) => setRegPassword(e.target.value)}
                    minLength={8}
                    maxLength={128}
                    autoComplete="new-password"
                    required
                  />
                </div>
                <div className="kl-check-box">
                  <label className="kl-check-row" htmlFor="acc-reg-privacy">
                    <input
                      id="acc-reg-privacy"
                      type="checkbox"
                      checked={regPrivacyConsent}
                      onChange={(e) => setRegPrivacyConsent(e.target.checked)}
                      required
                    />
                    <span>
                      I agree to the <a href="/privacy.html">Privacy Policy</a> and{" "}
                      <a href="/terms.html">Terms of Service</a>. <span className="kl-req">*</span>
                    </span>
                  </label>
                  <label className="kl-check-row" htmlFor="acc-reg-age">
                    <input
                      id="acc-reg-age"
                      type="checkbox"
                      checked={regAgeConfirmed}
                      onChange={(e) => setRegAgeConfirmed(e.target.checked)}
                      required
                    />
                    <span>
                      I confirm I am at least 18 years old or registering with parent/guardian permission.{" "}
                      <span className="kl-req">*</span>
                    </span>
                  </label>
                  <label className="kl-check-row" htmlFor="acc-reg-marketing">
                    <input
                      id="acc-reg-marketing"
                      type="checkbox"
                      checked={regMarketingOptIn}
                      onChange={(e) => setRegMarketingOptIn(e.target.checked)}
                    />
                    <span>
                      Send optional paper stock &amp; studio notices by email (you can unsubscribe anytime).
                    </span>
                  </label>
                </div>
                <button type="submit" className="kl-btn kl-btn-primary" disabled={busy}>
                  Create Account
                </button>
              </form>
            </Tabs.Panel>
          </Tabs.Root>
        </div>
      </div>
    );
  }

  return (
    <div className="kl-wrap" style={{ paddingBottom: 64 }}>
      <div className="kl-page-head">
        <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
          <img
            src={customer.avatar_url}
            alt={customer.name}
            width={56}
            height={56}
            style={{ borderRadius: "50%" }}
          />
          <div>
            <h1 className="kl-h1" style={{ fontSize: 32 }}>{customer.name}</h1>
            <p className="kl-lead" style={{ marginTop: 2 }}>
              {customer.email} · {customer.phone}
            </p>
          </div>
        </div>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <button type="button" className="kl-btn kl-btn-primary kl-btn-sm" onClick={onNewOrder}>
            + New Print Order
          </button>
          <button type="button" className="kl-btn kl-btn-secondary kl-btn-sm" onClick={handleLogoutClick}>
            <LogOut size={15} />
            <span>Sign Out</span>
          </button>
        </div>
      </div>

      <Tabs.Root
        value={initialTab}
        onValueChange={(val) => {
          const next = val === "profile" ? "profile" : "history";
          onTabChange?.(next);
        }}
      >
        <Tabs.List
          style={{
            display: "flex",
            gap: 8,
            flexWrap: "wrap",
            marginBottom: 18,
          }}
        >
          <Tabs.Tab value="history" className="kl-chip" style={{ minHeight: 40, padding: "0 16px" }}>
            <History size={15} />
            <span>Order History &amp; Previous Orders ({orders.length})</span>
          </Tabs.Tab>
          <Tabs.Tab value="profile" className="kl-chip" style={{ minHeight: 40, padding: "0 16px" }}>
            <User size={15} />
            <span>My Profile Details</span>
          </Tabs.Tab>
        </Tabs.List>

        <Tabs.Panel value="history">
          <div className="kl-stack" style={{ gap: 18 }}>
            <div className="kl-kpi-grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", marginBottom: 0 }}>
              <div className="kl-kpi-card">
                <div className="kl-kpi-label">Previous Orders</div>
                <div className="kl-kpi-value">{metrics.count}</div>
              </div>
              <div className="kl-kpi-card">
                <div className="kl-kpi-label">Total Sheets Printed</div>
                <div className="kl-kpi-value">{metrics.sheets.toLocaleString("en-IN")}</div>
              </div>
              <div className="kl-kpi-card">
                <div className="kl-kpi-label">Total Order Value</div>
                <div className="kl-kpi-value">{inr(metrics.total)}</div>
              </div>
            </div>

            <section className="kl-card">
              <div className="kl-card-head" style={{ flexWrap: "wrap", gap: 12 }}>
                <div>
                  <h2 className="kl-card-title">Previous Orders Placed</h2>
                  <p style={{ margin: "2px 0 0", fontSize: 13, color: "var(--muted)" }}>
                    Click any order to view tracking details, pay pending balance, or download its GST PDF receipt.
                  </p>
                </div>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  {(
                    [
                      ["all", "All"],
                      ["active", "In Press"],
                      ["pending", "Pending Payment"],
                      ["completed", "Completed"],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      className="kl-chip"
                      aria-pressed={statusFilter === key}
                      onClick={() => setStatusFilter(key)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {loadingOrders ? (
                <p style={{ color: "var(--muted)" }}>Loading your previous print orders...</p>
              ) : filteredOrders.length === 0 ? (
                <div style={{ padding: "24px 0" }}>
                  <p style={{ color: "var(--muted)", margin: "0 0 14px" }}>
                    {orders.length === 0
                      ? "No print orders linked to this account yet. Any orders placed with your email or phone attach here automatically."
                      : "No orders match this filter."}
                  </p>
                  <button type="button" className="kl-btn kl-btn-primary" onClick={onNewOrder}>
                    <Package size={16} />
                    <span>Configure Print Order</span>
                  </button>
                </div>
              ) : (
                <div className="kl-table-wrap">
                  <table className="kl-table">
                    <thead>
                      <tr>
                        <th>Order ID</th>
                        <th>Format &amp; Specs</th>
                        <th>Document</th>
                        <th>Payment</th>
                        <th>Total</th>
                        <th>Status</th>
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredOrders.map((o) => (
                        <tr key={o.id} onClick={() => onOpenOrder(o.id)}>
                          <td>
                            <strong className="tabular">{o.id}</strong>
                            <div style={{ fontSize: 12, color: "var(--muted)" }}>
                              {new Date(o.created_at).toLocaleDateString("en-IN", {
                                day: "numeric",
                                month: "short",
                                year: "numeric",
                              })}
                            </div>
                          </td>
                          <td>
                            <div>{o.product_type_name}</div>
                            <div style={{ fontSize: 12, color: "var(--muted)" }}>
                              {o.sheets} sheets · {o.material_name} · {o.binding_name}
                            </div>
                          </td>
                          <td style={{ maxWidth: 200, overflowWrap: "anywhere" }}>{o.document_original_name}</td>
                          <td>{o.payment_status}</td>
                          <td className="tabular">
                            <strong>{inr(o.estimated_cost)}</strong>
                          </td>
                          <td>
                            <span className={`kl-badge ${statusTone(o.status) === "ok" ? "kl-badge-ok" : "kl-badge-accent"}`}>
                              {o.status}
                            </span>
                          </td>
                          <td>
                            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                              <button
                                type="button"
                                className="kl-btn kl-btn-secondary kl-btn-sm"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onOpenOrder(o.id);
                                }}
                              >
                                <ExternalLink size={14} />
                                <span>Details</span>
                              </button>
                              {o.payment_completed && (
                                <button
                                  type="button"
                                  className="kl-btn kl-btn-secondary kl-btn-sm"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    window.location.href = `/api/orders/${encodeURIComponent(o.id)}/receipt`;
                                  }}
                                >
                                  <Download size={14} />
                                  <span>Receipt</span>
                                </button>
                              )}
                              {onReorder && (
                                <button
                                  type="button"
                                  className="kl-btn kl-btn-secondary kl-btn-sm"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onReorder(o);
                                  }}
                                >
                                  <RotateCcw size={14} />
                                  <span>Reorder</span>
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            <section className="kl-card">
              <div className="kl-card-head">
                <h2 className="kl-card-title">Open a Specific Order Reference</h2>
                <span className="kl-card-meta">e.g. KL-20261129-XXXXXX</span>
              </div>
              <form
                onSubmit={handleLookup}
                style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}
              >
                <input
                  className="kl-input tabular"
                  style={{ maxWidth: 320 }}
                  value={lookupId}
                  onChange={(e) => setLookupId(e.target.value)}
                  placeholder="Enter Order ID (KL-...)"
                  aria-label="Enter Order Reference ID"
                />
                <button type="submit" className="kl-btn kl-btn-secondary kl-btn-sm">
                  <Search size={15} />
                  <span>Open Order</span>
                </button>
              </form>
            </section>
          </div>
        </Tabs.Panel>

        <Tabs.Panel value="profile">
          <section className="kl-card" style={{ maxWidth: 620 }}>
            <div className="kl-card-head">
              <h2 className="kl-card-title">Profile Settings &amp; Contact Info</h2>
              <button
                type="button"
                className="kl-btn kl-btn-secondary kl-btn-sm"
                onClick={() => onTabChange?.("history")}
              >
                <History size={14} />
                <span>View Order History ({orders.length})</span>
              </button>
            </div>

            <form className="kl-stack" style={{ gap: 16 }} onSubmit={handleSaveProfile}>
              <div className="kl-field">
                <span className="kl-label">Profile Mark</span>
                <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                  {catalog.avatars.map((av) => (
                    <button
                      key={av.id}
                      type="button"
                      onClick={() => setEditAvatar(av.url)}
                      aria-label={av.label}
                      style={{
                        padding: 3,
                        borderRadius: "50%",
                        border: editAvatar === av.url ? "2px solid var(--accent)" : "2px solid transparent",
                        background: "transparent",
                        cursor: "pointer",
                      }}
                    >
                      <img src={av.url} alt={av.label} width={44} height={44} style={{ display: "block", borderRadius: "50%" }} />
                    </button>
                  ))}
                </div>
              </div>

              <div className="kl-field-grid">
                <div className="kl-field">
                  <label className="kl-label" htmlFor="prof-name">
                    Full Name
                  </label>
                  <input
                    id="prof-name"
                    className="kl-input"
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    required
                  />
                </div>
                <div className="kl-field">
                  <label className="kl-label" htmlFor="prof-phone">
                    Phone Number
                  </label>
                  <input
                    id="prof-phone"
                    className="kl-input tabular"
                    value={editPhone}
                    onChange={(e) => setEditPhone(e.target.value)}
                    required
                  />
                </div>
              </div>

              <div className="kl-field">
                <span className="kl-label">Registered Email</span>
                <div className="kl-input" style={{ display: "flex", alignItems: "center", opacity: 0.78 }}>
                  {customer.email}
                </div>
              </div>

              <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                <button type="submit" className="kl-btn kl-btn-primary" disabled={savingProfile}>
                  {savingProfile ? "Saving..." : "Save Profile Changes"}
                </button>
              </div>
            </form>

            <div style={{ marginTop: 28, paddingTop: 22, borderTop: "1px solid var(--line)" }}>
              <h3 style={{ margin: "0 0 8px", fontSize: 17, fontFamily: "var(--font-display)" }}>
                Email Preferences &amp; Unsubscribe
              </h3>
              <p className="kl-lead" style={{ fontSize: 14, marginBottom: 14 }}>
                Current email status:{" "}
                <strong>{customer.email_unsubscribed ? "Unsubscribed from non-essential emails" : "Active"}</strong>
              </p>
              <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                {!customer.email_unsubscribed ? (
                  <button
                    type="button"
                    className="kl-btn kl-btn-secondary kl-btn-sm"
                    disabled={prefBusy}
                    onClick={() => handleEmailPreference(true, false)}
                  >
                    Unsubscribe From Non-Essential Emails
                  </button>
                ) : (
                  <button
                    type="button"
                    className="kl-btn kl-btn-secondary kl-btn-sm"
                    disabled={prefBusy}
                    onClick={() => handleEmailPreference(false, false)}
                  >
                    Re-enable Order Email Notifications
                  </button>
                )}
              </div>
            </div>

            <div className="kl-danger-zone" style={{ marginTop: 24 }}>
              <h3 style={{ margin: "0 0 6px", fontSize: 17, fontFamily: "var(--font-display)", color: "var(--danger)" }}>
                Data Deletion &amp; Permanent Account Erasure
              </h3>
              <p style={{ margin: "0 0 14px", fontSize: 13, lineHeight: 1.5 }}>
                Permanently deletes your account profile, removes stored print documents from disk, and anonymizes all
                personal details attached to your orders. Or file a partial guest request at{" "}
                <a href="/privacy-request">/privacy-request</a>.
              </p>
              <form className="kl-stack" style={{ gap: 12 }} onSubmit={handleDeleteAccount}>
                <div className="kl-field-grid">
                  <div className="kl-field">
                    <label className="kl-label" htmlFor="prof-del-pass">
                      Confirm Current Password <span className="kl-req">*</span>
                    </label>
                    <input
                      id="prof-del-pass"
                      type="password"
                      className="kl-input"
                      value={delPassword}
                      onChange={(e) => setDelPassword(e.target.value)}
                      autoComplete="current-password"
                      required
                    />
                  </div>
                  <div className="kl-field">
                    <label className="kl-label" htmlFor="prof-del-confirm">
                      Type &ldquo;DELETE&rdquo; to confirm <span className="kl-req">*</span>
                    </label>
                    <input
                      id="prof-del-confirm"
                      type="text"
                      className="kl-input"
                      value={delPhrase}
                      onChange={(e) => setDelPhrase(e.target.value)}
                      placeholder="DELETE"
                      required
                    />
                  </div>
                </div>
                <div className="kl-field">
                  <label className="kl-label" htmlFor="prof-del-reason">
                    Reason (optional)
                  </label>
                  <input
                    id="prof-del-reason"
                    type="text"
                    className="kl-input"
                    value={delReason}
                    onChange={(e) => setDelReason(e.target.value)}
                    placeholder="Optional reason for erasure"
                  />
                </div>
                <div>
                  <button type="submit" className="kl-btn kl-btn-danger kl-btn-sm" disabled={deletingAcct}>
                    {deletingAcct ? "Deleting..." : "Permanently Delete Account & Data"}
                  </button>
                </div>
              </form>
            </div>
          </section>
        </Tabs.Panel>
      </Tabs.Root>
    </div>
  );
}
