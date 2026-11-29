import { useEffect, useState } from "react";
import { MessageSquare, Send, Star } from "lucide-react";
import { toast } from "sonner";
import type { CatalogResponse, CustomerProfile, FeedbackEntry } from "../types/catalog";

interface SupportFeedbackPageProps {
  catalog: CatalogResponse;
  customer: CustomerProfile | null;
}

export function SupportFeedbackPage({ catalog, customer }: SupportFeedbackPageProps) {
  const [supName, setSupName] = useState(customer?.name || "");
  const [supPhone, setSupPhone] = useState(customer?.phone || "");
  const [supEmail, setSupEmail] = useState(customer?.email || "");
  const [supTopic, setSupTopic] = useState("Artwork & File Preparation");
  const [supMessage, setSupMessage] = useState("");
  const [supPrivacyConsent, setSupPrivacyConsent] = useState(false);
  const [supAgeConfirmed, setSupAgeConfirmed] = useState(false);
  const [supTicketId, setSupTicketId] = useState("");
  const [supBusy, setSupBusy] = useState(false);

  const [fbName, setFbName] = useState(customer?.name || "");
  const [fbRating, setFbRating] = useState(5);
  const [fbCategory, setFbCategory] = useState("Print Quality");
  const [fbMessage, setFbMessage] = useState("");
  const [fbConsentPublic, setFbConsentPublic] = useState(false);
  const [fbAgeConfirmed, setFbAgeConfirmed] = useState(false);
  const [fbBusy, setFbBusy] = useState(false);
  const [feedbacks, setFeedbacks] = useState<FeedbackEntry[]>([]);

  useEffect(() => {
    if (!customer) return;
    setSupName((p) => p || customer.name);
    setSupPhone((p) => p || customer.phone);
    setSupEmail((p) => p || customer.email);
    setFbName((p) => p || customer.name);
  }, [customer]);

  function loadFeedbacks() {
    fetch("/api/feedback")
      .then((r) => (r.ok ? r.json() : { feedbacks: [] }))
      .then((d) => setFeedbacks(d.feedbacks || []))
      .catch(() => {});
  }

  useEffect(() => {
    loadFeedbacks();
  }, []);

  async function submitSupport(e: React.FormEvent) {
    e.preventDefault();
    if (!supPrivacyConsent || !supAgeConfirmed) {
      toast.error("Please accept Privacy Policy consent and confirm age 18+ or guardian permission.");
      return;
    }
    setSupBusy(true);
    const id = toast.loading("Sending inquiry to press desk...");
    try {
      const res = await fetch("/api/support", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          name: supName,
          phone: supPhone,
          email: supEmail,
          topic: supTopic,
          message: supMessage,
          privacy_consent: supPrivacyConsent,
          age_confirmed: supAgeConfirmed,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.detail || "Could not submit ticket.");
      setSupTicketId(data.ticket.id);
      setSupMessage("");
      toast.success(`Support ticket ${data.ticket.id} opened.`, { id });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to send support ticket.", { id });
    } finally {
      setSupBusy(false);
    }
  }

  async function submitFeedback(e: React.FormEvent) {
    e.preventDefault();
    if (!fbConsentPublic || !fbAgeConfirmed) {
      toast.error("Please confirm review consent and age 18+ or guardian permission.");
      return;
    }
    setFbBusy(true);
    const id = toast.loading("Posting review...");
    try {
      const res = await fetch("/api/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          name: fbName,
          rating: fbRating,
          category: fbCategory,
          message: fbMessage,
          consent_public_review: fbConsentPublic,
          age_confirmed: fbAgeConfirmed,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.detail || "Could not submit feedback.");
      setFbMessage("");
      loadFeedbacks();
      toast.success("Thank you for sharing feedback with Davalath Printers.", { id });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to post feedback.", { id });
    } finally {
      setFbBusy(false);
    }
  }

  return (
    <div className="kl-wrap" style={{ paddingBottom: 64 }}>
      <div className="kl-page-head">
        <div>
          <h1 className="kl-h1">Press Desk Support &amp; Customer Feedback</h1>
          <p className="kl-lead">
            Reach our print technicians in {catalog.support.address} ({catalog.support.hours}) or share feedback on
            recent print runs.
          </p>
        </div>
      </div>

      <div className="kl-field-grid" style={{ gap: 24, alignItems: "start" }}>
        {/* Support Request Card */}
        <section className="kl-card">
          <div className="kl-card-head">
            <h2 className="kl-card-title">Open a Support Ticket</h2>
            <span className="kl-card-meta">Encrypted contact</span>
          </div>

          {supTicketId && (
            <div className="kl-notice kl-notice-ok" style={{ marginBottom: 14 }}>
              Ticket <strong className="tabular">{supTicketId}</strong> logged. Our press desk will follow up during{" "}
              {catalog.support.hours}.
            </div>
          )}

          <form className="kl-stack" style={{ gap: 14 }} onSubmit={submitSupport}>
            <div className="kl-field-grid">
              <div className="kl-field">
                <label className="kl-label" htmlFor="sup-name">
                  Your Name <span className="kl-req">*</span>
                </label>
                <input
                  id="sup-name"
                  type="text"
                  className="kl-input"
                  value={supName}
                  onChange={(e) => setSupName(e.target.value)}
                  required
                />
              </div>
              <div className="kl-field">
                <label className="kl-label" htmlFor="sup-phone">
                  Contact Phone (optional)
                </label>
                <input
                  id="sup-phone"
                  type="tel"
                  className="kl-input tabular"
                  value={supPhone}
                  onChange={(e) => setSupPhone(e.target.value)}
                />
              </div>
            </div>

            <div className="kl-field-grid">
              <div className="kl-field">
                <label className="kl-label" htmlFor="sup-email">
                  Email Address (optional)
                </label>
                <input
                  id="sup-email"
                  type="email"
                  className="kl-input"
                  value={supEmail}
                  onChange={(e) => setSupEmail(e.target.value)}
                />
              </div>
              <div className="kl-field">
                <label className="kl-label" htmlFor="sup-topic">
                  Topic <span className="kl-req">*</span>
                </label>
                <select
                  id="sup-topic"
                  className="kl-select"
                  value={supTopic}
                  onChange={(e) => setSupTopic(e.target.value)}
                >
                  <option value="Artwork & File Preparation">Artwork &amp; File Preparation</option>
                  <option value="Binding & Paper GSM Advice">Binding &amp; Paper GSM Advice</option>
                  <option value="Order & Delivery Timeline">Order &amp; Delivery Timeline</option>
                  <option value="Refund or Print Defect Claim">Refund or Print Defect Claim</option>
                  <option value="Bulk Corporate / College Quote">Bulk Corporate / College Quote</option>
                </select>
              </div>
            </div>

            <div className="kl-field">
              <label className="kl-label" htmlFor="sup-msg">
                Message <span className="kl-req">*</span>
              </label>
              <textarea
                id="sup-msg"
                className="kl-textarea"
                value={supMessage}
                onChange={(e) => setSupMessage(e.target.value)}
                placeholder="Tell us about your document, page count, or binding question..."
                required
              />
            </div>

            <div className="kl-check-box">
              <label className="kl-check-row" htmlFor="sup-consent-privacy">
                <input
                  id="sup-consent-privacy"
                  type="checkbox"
                  checked={supPrivacyConsent}
                  onChange={(e) => setSupPrivacyConsent(e.target.checked)}
                  required
                />
                <span>
                  I agree to the <a href="/privacy.html">Privacy Policy</a> for handling this support ticket.{" "}
                  <span className="kl-req">*</span>
                </span>
              </label>
              <label className="kl-check-row" htmlFor="sup-consent-age">
                <input
                  id="sup-consent-age"
                  type="checkbox"
                  checked={supAgeConfirmed}
                  onChange={(e) => setSupAgeConfirmed(e.target.checked)}
                  required
                />
                <span>
                  I confirm I am 18+ or contacting support with parent/guardian permission.{" "}
                  <span className="kl-req">*</span>
                </span>
              </label>
            </div>

            <button type="submit" className="kl-btn kl-btn-primary" disabled={supBusy}>
              <MessageSquare size={16} />
              <span>{supBusy ? "Sending..." : "Send Support Request"}</span>
            </button>
          </form>
        </section>

        {/* Feedback Form & Wall (data-minimized: no unnecessary email collected) */}
        <section className="kl-card">
          <div className="kl-card-head">
            <h2 className="kl-card-title">Share Print Feedback</h2>
            <span className="kl-card-meta">Data minimized · No email collected</span>
          </div>

          <form className="kl-stack" style={{ gap: 14 }} onSubmit={submitFeedback}>
            <div className="kl-field">
              <span className="kl-label">Rating</span>
              <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                {[1, 2, 3, 4, 5].map((star) => (
                  <button
                    key={star}
                    type="button"
                    aria-label={`${star} star${star === 1 ? "" : "s"}`}
                    onClick={() => setFbRating(star)}
                    style={{
                      background: "transparent",
                      border: 0,
                      padding: 4,
                      cursor: "pointer",
                      color: star <= fbRating ? "var(--accent)" : "var(--line-strong)",
                    }}
                  >
                    <Star size={22} fill={star <= fbRating ? "currentColor" : "none"} />
                  </button>
                ))}
                <span className="tabular" style={{ marginLeft: 8, fontSize: 14, color: "var(--muted)" }}>
                  {fbRating} / 5
                </span>
              </div>
            </div>

            <div className="kl-field-grid">
              <div className="kl-field">
                <label className="kl-label" htmlFor="fb-name">
                  Display Name <span className="kl-req">*</span>
                </label>
                <input
                  id="fb-name"
                  type="text"
                  className="kl-input"
                  value={fbName}
                  onChange={(e) => setFbName(e.target.value)}
                  required
                />
              </div>

              <div className="kl-field">
                <label className="kl-label" htmlFor="fb-cat">
                  Category
                </label>
                <select
                  id="fb-cat"
                  className="kl-select"
                  value={fbCategory}
                  onChange={(e) => setFbCategory(e.target.value)}
                >
                  <option value="Print Quality">Print Quality</option>
                  <option value="Delivery & Packaging">Delivery &amp; Packaging</option>
                  <option value="Binding & Materials">Binding &amp; Materials</option>
                  <option value="Website & Checkout">Website &amp; Checkout</option>
                  <option value="Overall Experience">Overall Experience</option>
                </select>
              </div>
            </div>

            <div className="kl-field">
              <label className="kl-label" htmlFor="fb-msg">
                Your Review <span className="kl-req">*</span>
              </label>
              <textarea
                id="fb-msg"
                className="kl-textarea"
                value={fbMessage}
                onChange={(e) => setFbMessage(e.target.value)}
                placeholder="Share what stood out on your printed order..."
                required
              />
            </div>

            <div className="kl-check-box">
              <label className="kl-check-row" htmlFor="fb-consent-public">
                <input
                  id="fb-consent-public"
                  type="checkbox"
                  checked={fbConsentPublic}
                  onChange={(e) => setFbConsentPublic(e.target.checked)}
                  required
                />
                <span>
                  I consent to displaying my display name and review publicly under our{" "}
                  <a href="/privacy.html">Privacy Policy</a>. <span className="kl-req">*</span>
                </span>
              </label>
              <label className="kl-check-row" htmlFor="fb-consent-age">
                <input
                  id="fb-consent-age"
                  type="checkbox"
                  checked={fbAgeConfirmed}
                  onChange={(e) => setFbAgeConfirmed(e.target.checked)}
                  required
                />
                <span>
                  I confirm I am 18+ or submitting feedback with parent/guardian permission.{" "}
                  <span className="kl-req">*</span>
                </span>
              </label>
            </div>

            <button type="submit" className="kl-btn kl-btn-primary" disabled={fbBusy}>
              <Send size={16} />
              <span>{fbBusy ? "Submitting..." : "Submit Feedback"}</span>
            </button>
          </form>

          {feedbacks.length > 0 && (
            <div style={{ marginTop: 24, paddingTop: 18, borderTop: "1px solid var(--line)" }}>
              <h3 style={{ margin: "0 0 12px", fontSize: 16, fontWeight: 600 }}>Recent Customer Reviews</h3>
              <div className="kl-stack" style={{ gap: 10 }}>
                {feedbacks.slice(0, 5).map((fb) => (
                  <div key={fb.id} className="kl-notice">
                    <div style={{ display: "flex", justifyContent: "space-between", gap: 8, marginBottom: 4 }}>
                      <strong>{fb.name}</strong>
                      <span className="tabular" style={{ color: "var(--accent)", fontSize: 13 }}>
                        {"★".repeat(fb.rating)}
                        {"☆".repeat(Math.max(0, 5 - fb.rating))}
                      </span>
                    </div>
                    <div style={{ fontSize: 12, color: "var(--muted)", marginBottom: 4 }}>{fb.category}</div>
                    <div>{fb.message}</div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
