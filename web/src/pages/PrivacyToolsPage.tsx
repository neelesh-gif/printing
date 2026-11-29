import { useState } from "react";
import { MailMinus, ShieldAlert, Trash2 } from "lucide-react";
import { toast } from "sonner";
import type { CustomerProfile } from "../types/catalog";

interface PrivacyToolsPageProps {
  mode: "unsubscribe" | "deletion";
  customer: CustomerProfile | null;
  onNavigate: (path: string) => void;
}

export function PrivacyToolsPage({ mode, customer, onNavigate }: PrivacyToolsPageProps) {
  const [unsubEmail, setUnsubEmail] = useState(customer?.email || "");
  const [unsubBusy, setUnsubBusy] = useState(false);
  const [unsubDoneMsg, setUnsubDoneMsg] = useState("");

  const [delName, setDelName] = useState(customer?.name || "");
  const [delEmail, setDelEmail] = useState(customer?.email || "");
  const [delOrderId, setDelOrderId] = useState("");
  const [delReason, setDelReason] = useState("");
  const [confirmDeletion, setConfirmDeletion] = useState(false);
  const [ageConfirmed, setAgeConfirmed] = useState(false);
  const [delBusy, setDelBusy] = useState(false);
  const [delRefId, setDelRefId] = useState("");

  async function handleUnsubscribe(e: React.FormEvent) {
    e.preventDefault();
    setUnsubBusy(true);
    const tid = toast.loading("Updating email preference...");
    try {
      const res = await fetch("/api/unsubscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ email: unsubEmail.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.detail || "Could not unsubscribe email.");
      setUnsubDoneMsg(data.message || "Email unsubscribed cleanly.");
      toast.success("Email unsubscribed.", { id: tid });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to unsubscribe.", { id: tid });
    } finally {
      setUnsubBusy(false);
    }
  }

  async function handleDeletionRequest(e: React.FormEvent) {
    e.preventDefault();
    if (!confirmDeletion || !ageConfirmed) {
      toast.error("Please confirm permanent deletion intent and age/guardian authorization.");
      return;
    }
    setDelBusy(true);
    const tid = toast.loading("Submitting data deletion request...");
    try {
      const res = await fetch("/api/privacy/deletion-request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          name: delName.trim(),
          email: delEmail.trim(),
          order_id: delOrderId.trim().toUpperCase(),
          reason: delReason.trim(),
          confirm_deletion: confirmDeletion,
          age_confirmed: ageConfirmed,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.detail || "Could not log deletion request.");
      setDelRefId(data.request?.id || "");
      toast.success("Data deletion request recorded.", { id: tid });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to submit request.", { id: tid });
    } finally {
      setDelBusy(false);
    }
  }

  return (
    <div className="kl-wrap" style={{ paddingBottom: 64 }}>
      <div className="kl-page-head">
        <div>
          <h1 className="kl-h1">
            {mode === "unsubscribe" ? "Email Preferences & Unsubscribe" : "Personal Data Deletion Request"}
          </h1>
          <p className="kl-lead">
            {mode === "unsubscribe"
              ? "Opt out of non-essential studio updates and email communications in one click."
              : "Request removal of guest order details, contact info, and uploaded files, or delete your signed-in account directly."}
          </p>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button
            type="button"
            className={`kl-btn ${mode === "unsubscribe" ? "kl-btn-primary" : "kl-btn-secondary"} kl-btn-sm`}
            onClick={() => onNavigate("/unsubscribe")}
          >
            <MailMinus size={14} />
            <span>Email Unsubscribe</span>
          </button>
          <button
            type="button"
            className={`kl-btn ${mode === "deletion" ? "kl-btn-primary" : "kl-btn-secondary"} kl-btn-sm`}
            onClick={() => onNavigate("/privacy-request")}
          >
            <Trash2 size={14} />
            <span>Data Deletion</span>
          </button>
        </div>
      </div>

      {mode === "unsubscribe" ? (
        <section className="kl-card" style={{ maxWidth: 640 }}>
          <div className="kl-card-head">
            <h2 className="kl-card-title">Unsubscribe From Studio Emails</h2>
            <span className="kl-card-meta">Takes effect immediately</span>
          </div>

          {unsubDoneMsg && (
            <div className="kl-notice kl-notice-ok" style={{ marginBottom: 16 }}>
              {unsubDoneMsg}
            </div>
          )}

          <form className="kl-stack" style={{ gap: 14 }} onSubmit={handleUnsubscribe}>
            <div className="kl-field">
              <label className="kl-label" htmlFor="unsub-email">
                Email Address <span className="kl-req">*</span>
              </label>
              <input
                id="unsub-email"
                type="email"
                className="kl-input"
                value={unsubEmail}
                onChange={(e) => setUnsubEmail(e.target.value)}
                placeholder="you@domain.com"
                required
              />
            </div>

            <div className="kl-notice" style={{ fontSize: 13 }}>
              Unsubscribing suppresses all optional studio updates and notices. If you hold a registered account, you can
              also adjust email preferences inside{" "}
              <button
                type="button"
                className="kl-cookie-manage-link"
                onClick={() => onNavigate("/account?tab=profile")}
              >
                My Profile Details
              </button>
              .
            </div>

            <button type="submit" className="kl-btn kl-btn-primary" disabled={unsubBusy}>
              <MailMinus size={16} />
              <span>{unsubBusy ? "Updating..." : "Unsubscribe This Email"}</span>
            </button>
          </form>
        </section>
      ) : (
        <div className="kl-field-grid" style={{ gap: 24, alignItems: "start" }}>
          <section className="kl-card">
            <div className="kl-card-head">
              <h2 className="kl-card-title">Submit a Data Erasure Request</h2>
              <span className="kl-card-meta">For guest orders or minor-data removal</span>
            </div>

            {delRefId && (
              <div className="kl-notice kl-notice-ok" style={{ marginBottom: 16 }}>
                Deletion Request <strong className="tabular">{delRefId}</strong> logged for press operations review.
                Matching personal details and uploaded documents will be scrubbed after verification.
              </div>
            )}

            <form className="kl-stack" style={{ gap: 14 }} onSubmit={handleDeletionRequest}>
              <div className="kl-field-grid">
                <div className="kl-field">
                  <label className="kl-label" htmlFor="del-name">
                    Full Name <span className="kl-req">*</span>
                  </label>
                  <input
                    id="del-name"
                    type="text"
                    className="kl-input"
                    value={delName}
                    onChange={(e) => setDelName(e.target.value)}
                    required
                  />
                </div>
                <div className="kl-field">
                  <label className="kl-label" htmlFor="del-email">
                    Associated Email Address <span className="kl-req">*</span>
                  </label>
                  <input
                    id="del-email"
                    type="email"
                    className="kl-input"
                    value={delEmail}
                    onChange={(e) => setDelEmail(e.target.value)}
                    required
                  />
                </div>
              </div>

              <div className="kl-field">
                <label className="kl-label" htmlFor="del-order-id">
                  Specific Order Reference (optional, e.g. KL-20261129-XXXXXX)
                </label>
                <input
                  id="del-order-id"
                  type="text"
                  className="kl-input tabular"
                  value={delOrderId}
                  onChange={(e) => setDelOrderId(e.target.value)}
                  placeholder="Leave blank to erase all orders under this email"
                />
              </div>

              <div className="kl-field">
                <label className="kl-label" htmlFor="del-reason">
                  Notes (optional — e.g. minor/parental erasure request)
                </label>
                <textarea
                  id="del-reason"
                  className="kl-textarea"
                  value={delReason}
                  onChange={(e) => setDelReason(e.target.value)}
                  placeholder="Optional details for our privacy desk..."
                />
              </div>

              <div className="kl-check-box">
                <label className="kl-check-row" htmlFor="del-confirm">
                  <input
                    id="del-confirm"
                    type="checkbox"
                    checked={confirmDeletion}
                    onChange={(e) => setConfirmDeletion(e.target.checked)}
                    required
                  />
                  <span>
                    I request permanent erasure/anonymization of personal contact details and uploaded print files linked
                    to this email under the <a href="/privacy.html">Privacy Policy</a>.
                  </span>
                </label>
                <label className="kl-check-row" htmlFor="del-age">
                  <input
                    id="del-age"
                    type="checkbox"
                    checked={ageConfirmed}
                    onChange={(e) => setAgeConfirmed(e.target.checked)}
                    required
                  />
                  <span>
                    I confirm I am 18+ or submitting this request as the parent/legal guardian of a minor.
                  </span>
                </label>
              </div>

              <button type="submit" className="kl-btn kl-btn-primary" disabled={delBusy}>
                <Trash2 size={16} />
                <span>{delBusy ? "Submitting..." : "Submit Deletion Request"}</span>
              </button>
            </form>
          </section>

          <aside className="kl-card">
            <div className="kl-card-head">
              <h2 className="kl-card-title">Instant Account Self-Erasure</h2>
              <ShieldAlert size={18} style={{ color: "var(--accent)" }} />
            </div>
            <p className="kl-lead" style={{ fontSize: 14, marginBottom: 14 }}>
              Signed-in customers can permanently delete their account and scrub personal contact info + uploaded files
              immediately inside Profile Settings.
            </p>
            <button
              type="button"
              className="kl-btn kl-btn-secondary"
              style={{ width: "100%" }}
              onClick={() => onNavigate("/account?tab=profile")}
            >
              Open My Profile &amp; Account Erasure
            </button>
          </aside>
        </div>
      )}
    </div>
  );
}
