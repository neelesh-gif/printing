import { useEffect, useMemo, useRef, useState } from "react";
import NumberFlow from "@number-flow/react";
import { AnimatePresence, motion } from "motion/react";
import { Check, FileUp, MessageSquare, PackageCheck, Sparkles, X } from "lucide-react";
import { toast } from "sonner";
import { Drawer } from "vaul";
import type { CatalogResponse, CostBreakdown, CustomerProfile } from "../types/catalog";
import { formatBytes, inr } from "../lib/format";

interface OrderStudioPageProps {
  catalog: CatalogResponse;
  customer: CustomerProfile | null;
  initialType?: string | null;
  initialMaterial?: string | null;
  initialSize?: string | null;
  initialBinding?: string | null;
  onOrderCreated: (orderId: string, accessToken: string) => void;
}

const SHEET_PRESETS = [25, 50, 100, 250, 500, 1000];
const INSTRUCTION_TAGS = [
  "Print cover page in full color",
  "Add clear acetate front sheet & black back cover",
  "Glossy lamination on front cover",
  "Borderless trim & clean folding",
  "Call studio before parcel dispatch",
];

export function OrderStudioPage({
  catalog,
  customer,
  initialType,
  initialMaterial,
  initialSize,
  initialBinding,
  onOrderCreated,
}: OrderStudioPageProps) {
  const defaultProduct = useMemo(() => {
    const match = catalog.product_types.find((p) => p.id === initialType);
    return match || catalog.product_types[0];
  }, [catalog.product_types, initialType]);

  const [productTypeId, setProductTypeId] = useState(defaultProduct.id);
  const [sheets, setSheets] = useState<number>(50);
  const [colorModeId, setColorModeId] = useState(defaultProduct.default_color || "bw");
  const [printSideId, setPrintSideId] = useState(defaultProduct.default_sides || "single");
  const [materialId, setMaterialId] = useState(
    initialMaterial && catalog.materials.some((m) => m.id === initialMaterial)
      ? initialMaterial
      : defaultProduct.default_material
  );
  const [sizeId, setSizeId] = useState(
    initialSize && catalog.sizes.some((s) => s.id === initialSize)
      ? initialSize
      : defaultProduct.default_size || "a4"
  );
  const [bindingId, setBindingId] = useState(
    initialBinding && catalog.bindings.some((b) => b.id === initialBinding)
      ? initialBinding
      : defaultProduct.default_binding || "loose"
  );
  const [deliveryModeId, setDeliveryModeId] = useState("standard");

  const [file, setFile] = useState<File | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [instructions, setInstructions] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [customerEmail, setCustomerEmail] = useState("");
  const [addressLine, setAddressLine] = useState("");
  const [stateSelect, setStateSelect] = useState("Karnataka");
  const [customState, setCustomState] = useState("");
  const [citySelect, setCitySelect] = useState("Bengaluru");
  const [customCity, setCustomCity] = useState("");
  const [postalCode, setPostalCode] = useState("");
  const [privacyConsent, setPrivacyConsent] = useState(false);
  const [ageConfirmed, setAgeConfirmed] = useState(false);

  const [estimate, setEstimate] = useState<CostBreakdown | null>(null);
  const [formError, setFormError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // Sync URL preset changes
  useEffect(() => {
    if (initialType) {
      const pt = catalog.product_types.find((p) => p.id === initialType);
      if (pt) {
        setProductTypeId(pt.id);
        setColorModeId(pt.default_color);
        setPrintSideId(pt.default_sides);
        if (!initialMaterial) setMaterialId(pt.default_material);
        setSizeId(pt.default_size);
        setBindingId(pt.default_binding);
      }
    }
    if (initialMaterial && catalog.materials.some((m) => m.id === initialMaterial)) {
      setMaterialId(initialMaterial);
    }
    if (initialSize && catalog.sizes.some((s) => s.id === initialSize)) {
      setSizeId(initialSize);
    }
    if (initialBinding && catalog.bindings.some((b) => b.id === initialBinding)) {
      setBindingId(initialBinding);
    }
  }, [initialType, initialMaterial, initialSize, initialBinding, catalog]);

  // Prefill from authenticated customer profile
  useEffect(() => {
    if (!customer) return;
    setCustomerName((prev) => prev || customer.name || "");
    setCustomerPhone((prev) => prev || customer.phone || "");
    setCustomerEmail((prev) => prev || customer.email || "");
  }, [customer]);

  // Live server estimate
  useEffect(() => {
    const safeSheets = Number.isFinite(sheets) ? Math.max(1, Math.min(50000, Math.round(sheets))) : 1;
    const ctrl = new AbortController();
    fetch("/api/estimate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: ctrl.signal,
      body: JSON.stringify({
        product_type_id: productTypeId,
        sheets: safeSheets,
        material_id: materialId,
        size_id: sizeId,
        binding_id: bindingId,
        color_mode_id: colorModeId,
        print_side_id: printSideId,
        delivery_mode_id: deliveryModeId,
      }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: CostBreakdown | null) => {
        if (data) setEstimate(data);
      })
      .catch(() => {});
    return () => ctrl.abort();
  }, [productTypeId, sheets, materialId, sizeId, bindingId, colorModeId, printSideId, deliveryModeId]);

  const activeProduct = useMemo(
    () => catalog.product_types.find((p) => p.id === productTypeId) || catalog.product_types[0],
    [catalog.product_types, productTypeId]
  );

  const activeDelivery = useMemo(
    () => catalog.delivery_modes.find((d) => d.id === deliveryModeId) || catalog.delivery_modes[0],
    [catalog.delivery_modes, deliveryModeId]
  );

  const stateNames = useMemo(() => Object.keys(catalog.states_cities).sort(), [catalog.states_cities]);
  const citiesForState = useMemo(() => {
    if (stateSelect === "__other__" || !stateSelect) return [];
    return catalog.states_cities[stateSelect] || [];
  }, [catalog.states_cities, stateSelect]);

  const resolvedState = stateSelect === "__other__" ? customState.trim() : stateSelect.trim();
  const resolvedCity = citySelect === "__other__" ? customCity.trim() : citySelect.trim();

  function selectProductFormat(id: string) {
    const pt = catalog.product_types.find((p) => p.id === id);
    if (!pt) return;
    setProductTypeId(pt.id);
    setColorModeId(pt.default_color);
    setPrintSideId(pt.default_sides);
    setMaterialId(pt.default_material);
    setSizeId(pt.default_size);
    setBindingId(pt.default_binding);
  }

  function handleStateChange(nextState: string) {
    setStateSelect(nextState);
    if (!nextState || nextState === "__other__") {
      setCitySelect("__other__");
    } else {
      const list = catalog.states_cities[nextState] || [];
      setCitySelect(list.length > 0 ? list[0] : "__other__");
    }
  }

  function handleChosenFile(f: File | null) {
    setFormError("");
    if (!f) {
      setFile(null);
      return;
    }
    if (f.size === 0) {
      const msg = "Selected file is empty (0 bytes). Choose a valid document.";
      setFormError(msg);
      toast.error(msg);
      return;
    }
    if (f.size > 50 * 1024 * 1024) {
      const msg = "File exceeds the 50 MB upload limit.";
      setFormError(msg);
      toast.error(msg);
      return;
    }
    setFile(f);
    toast.success(`Attached ${f.name} (${formatBytes(f.size)})`);
  }

  function appendInstruction(note: string) {
    setInstructions((prev) => {
      const trimmed = prev.trim();
      if (trimmed.toLowerCase().includes(note.toLowerCase())) return prev;
      return trimmed ? `${trimmed}\n• ${note}` : `• ${note}`;
    });
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError("");

    if (!Number.isFinite(sheets) || sheets < 1 || sheets > 50000) {
      setFormError("Number of sheets must be between 1 and 50,000.");
      return;
    }
    if (!file) {
      setFormError("Please upload the document file you want printed.");
      toast.error("Upload a print-ready document first.");
      return;
    }
    if (customerName.trim().length < 2) {
      setFormError("Please enter the recipient's full name.");
      return;
    }
    if (customerPhone.replace(/\D/g, "").length < 7) {
      setFormError("Please enter a valid 7–15 digit contact phone number.");
      return;
    }
    if (addressLine.trim().length < 5 || !resolvedState || !resolvedCity || postalCode.trim().length < 3) {
      setFormError("Please complete the delivery street address, state, city, and PIN code.");
      return;
    }
    if (!privacyConsent) {
      setFormError("Please agree to our Privacy Policy, Terms of Service, and Refund Policy.");
      return;
    }
    if (!ageConfirmed) {
      setFormError("Please confirm you are 18+ years old or ordering with parent/guardian permission.");
      return;
    }

    const fd = new FormData();
    fd.append("product_type_id", productTypeId);
    fd.append("sheets", String(Math.round(sheets)));
    fd.append("material_id", materialId);
    fd.append("size_id", sizeId);
    fd.append("binding_id", bindingId);
    fd.append("color_mode_id", colorModeId);
    fd.append("print_side_id", printSideId);
    fd.append("delivery_mode_id", deliveryModeId);
    fd.append("custom_instructions", instructions.trim());
    fd.append("customer_name", customerName.trim());
    fd.append("customer_phone", customerPhone.trim());
    fd.append("customer_email", customerEmail.trim());
    fd.append("address_line", addressLine.trim());
    fd.append("city", resolvedCity);
    fd.append("state", resolvedState);
    fd.append("postal_code", postalCode.trim());
    fd.append("privacy_consent", "true");
    fd.append("age_confirmed", "true");
    fd.append("document", file);

    setSubmitting(true);
    const toastId = toast.loading("Locking specifications & creating print order...");
    try {
      const res = await fetch("/api/orders", { method: "POST", body: fd });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.detail || "Could not create print order.");
      }
      toast.success(`Order ${data.order_id} created. Choose payment to begin press.`, { id: toastId });
      onOrderCreated(data.order_id, data.access_token || "");
    } catch (err) {
      const message = err instanceof Error ? err.message : "Order submission failed.";
      setFormError(message);
      toast.error(message, { id: toastId });
    } finally {
      setSubmitting(false);
    }
  }

  const SummaryContent = (
    <>
      <ul className="kl-summary-rows">
        <li>
          <span>Format</span>
          <strong>{activeProduct.name}</strong>
        </li>
        <li>
          <span>Sheets</span>
          <strong className="tabular">{sheets > 0 ? `${sheets.toLocaleString()} sheets` : "—"}</strong>
        </li>
        <li>
          <span>Ink &amp; Sides</span>
          <strong>
            {colorModeId === "color" ? "Full CMYK Color" : "B&W Laser"} ·{" "}
            {printSideId === "double" ? "Duplex" : "Single"}
          </strong>
        </li>
        <li>
          <span>Paper Stock</span>
          <strong>{estimate?.material_name || "—"}</strong>
        </li>
        <li>
          <span>Size</span>
          <strong>{estimate?.size_name || "—"}</strong>
        </li>
        <li>
          <span>Binding</span>
          <strong>{estimate?.binding_name || "—"}</strong>
        </li>
        <li>
          <span>Document</span>
          <strong>{file ? file.name : "Not uploaded yet"}</strong>
        </li>
        <li>
          <span>Destination</span>
          <strong>{[resolvedCity, resolvedState].filter(Boolean).join(", ") || "—"}</strong>
        </li>
        {estimate && (
          <>
            <li>
              <span>Printing ({estimate.sheets} × {inr(estimate.per_sheet_rate)})</span>
              <strong className="tabular">{inr(estimate.printing_cost)}</strong>
            </li>
            <li>
              <span>Binding Fee</span>
              <strong className="tabular">{inr(estimate.binding_cost)}</strong>
            </li>
            <li>
              <span>GST ({estimate.gst_rate_pct}%)</span>
              <strong className="tabular">{inr(estimate.gst_amount)}</strong>
            </li>
            <li>
              <span>Delivery</span>
              <strong className="tabular">
                {estimate.delivery_fee === 0 ? "FREE" : inr(estimate.delivery_fee)}
              </strong>
            </li>
          </>
        )}
      </ul>

      <div className="kl-total-box">
        <div>
          <div style={{ fontSize: 13, color: "var(--muted)" }}>Estimated Total (incl. GST)</div>
          <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 2 }}>
            50% advance option available on next screen
          </div>
        </div>
        <div className="kl-total-figure">
          {estimate ? (
            <NumberFlow
              value={estimate.total_cost}
              format={{ style: "currency", currency: "INR", maximumFractionDigits: 2 }}
            />
          ) : (
            "—"
          )}
        </div>
      </div>

      {formError && (
        <div className="kl-notice kl-notice-err" style={{ marginTop: 14 }}>
          {formError}
        </div>
      )}

      <button
        type="submit"
        form="kl-order-form"
        className="kl-btn kl-btn-primary"
        style={{ width: "100%", marginTop: 16 }}
        disabled={submitting}
      >
        <PackageCheck size={17} />
        <span>{submitting ? "Uploading & Locking Estimate..." : "Place Order & Choose Payment"}</span>
      </button>
    </>
  );

  return (
    <div className="kl-wrap">
      <div className="kl-page-head">
        <div>
          <h1 className="kl-h1">Configure &amp; Place Your Print Order</h1>
          <p className="kl-lead">
            Choose format, calibrated GSM paper, size, and binding. Upload your print file up to 50 MB and review
            the live INR estimate before confirming payment.
          </p>
        </div>

        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <Drawer.Root>
            <Drawer.Trigger asChild>
              <button type="button" className="kl-btn kl-btn-secondary kl-btn-sm">
                Quick Estimate:{" "}
                <strong className="tabular">{estimate ? inr(estimate.total_cost) : "—"}</strong>
              </button>
            </Drawer.Trigger>
            <Drawer.Portal>
              <Drawer.Overlay className="kl-backdrop" />
              <Drawer.Content className="kl-vaul-content">
                <div
                  style={{
                    width: 42,
                    height: 4,
                    borderRadius: 99,
                    background: "var(--line-strong)",
                    margin: "0 auto 16px",
                  }}
                />
                <Drawer.Title className="kl-card-title" style={{ marginBottom: 12 }}>
                  Order Estimate Summary
                </Drawer.Title>
                {SummaryContent}
              </Drawer.Content>
            </Drawer.Portal>
          </Drawer.Root>
        </div>
      </div>

      <form id="kl-order-form" className="kl-studio-grid" onSubmit={handleSubmit} noValidate>
        <div className="kl-stack">
          {/* Step 1 */}
          <section className="kl-card" aria-labelledby="step-format-h">
            <div className="kl-card-head">
              <h2 id="step-format-h" className="kl-card-title">
                1. Print Format, Paper &amp; Binding
              </h2>
              <span className="kl-card-meta">7 formats · 5 GSM stocks · 7 bindings</span>
            </div>

            <div className="kl-field" style={{ marginBottom: 20 }}>
              <span className="kl-label">
                Select Print Format <span className="kl-req">*</span>
              </span>
              <div className="kl-format-grid">
                {catalog.product_types.map((pt) => {
                  const selected = pt.id === productTypeId;
                  return (
                    <button
                      key={pt.id}
                      type="button"
                      className="kl-choice"
                      data-selected={selected}
                      onClick={() => selectProductFormat(pt.id)}
                    >
                      <div className="kl-choice-thumb">
                        <img src={pt.image} alt={pt.name} loading="lazy" />
                      </div>
                      <div className="kl-choice-title">{pt.name}</div>
                      <div className="kl-choice-sub">{pt.tag}</div>
                      <div className="kl-choice-rate">{pt.from_rate}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="kl-field-grid" style={{ marginBottom: 20 }}>
              <div className="kl-field kl-full">
                <label className="kl-label" htmlFor="kl-sheets">
                  {activeProduct.sheet_label || "Number of Sheets"} <span className="kl-req">*</span>
                </label>
                <input
                  id="kl-sheets"
                  type="number"
                  className="kl-input tabular"
                  min={catalog.min_sheets}
                  max={catalog.max_sheets}
                  value={sheets}
                  onChange={(e) => setSheets(Number(e.target.value || 1))}
                  required
                />
                <div className="kl-chips">
                  {SHEET_PRESETS.map((n) => (
                    <button
                      key={n}
                      type="button"
                      className="kl-chip tabular"
                      data-active={sheets === n}
                      onClick={() => setSheets(n)}
                    >
                      {n.toLocaleString()} sheets
                    </button>
                  ))}
                </div>
              </div>

              <div className="kl-field">
                <label className="kl-label" htmlFor="kl-color">
                  Print Ink
                </label>
                <select
                  id="kl-color"
                  className="kl-select"
                  value={colorModeId}
                  onChange={(e) => setColorModeId(e.target.value)}
                >
                  {catalog.color_modes.map((cm) => (
                    <option key={cm.id} value={cm.id}>
                      {cm.name} (₹{cm.base_rate.toFixed(2)} base)
                    </option>
                  ))}
                </select>
              </div>

              <div className="kl-field">
                <label className="kl-label" htmlFor="kl-sides">
                  Printing Sides
                </label>
                <select
                  id="kl-sides"
                  className="kl-select"
                  value={printSideId}
                  onChange={(e) => setPrintSideId(e.target.value)}
                >
                  {catalog.print_sides.map((ps) => (
                    <option key={ps.id} value={ps.id}>
                      {ps.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="kl-field" style={{ marginBottom: 20 }}>
              <span className="kl-label">
                Paper Material <span className="kl-req">*</span>
              </span>
              <div className="kl-opt-grid">
                {catalog.materials.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    className="kl-choice"
                    data-selected={materialId === m.id}
                    onClick={() => setMaterialId(m.id)}
                  >
                    <div className="kl-choice-title">{m.name}</div>
                    <div className="kl-choice-sub">{m.tag}</div>
                    <div className="kl-choice-rate">
                      {m.addon_per_sheet <= 0 ? "Included base stock" : `+₹${m.addon_per_sheet.toFixed(2)} / sheet`}
                    </div>
                  </button>
                ))}
              </div>
            </div>

            <div className="kl-field" style={{ marginBottom: 20 }}>
              <span className="kl-label">
                Paper Size <span className="kl-req">*</span>
              </span>
              <div className="kl-opt-grid">
                {catalog.sizes.map((sz) => (
                  <button
                    key={sz.id}
                    type="button"
                    className="kl-choice"
                    data-selected={sizeId === sz.id}
                    onClick={() => setSizeId(sz.id)}
                  >
                    <div className="kl-choice-title">{sz.name}</div>
                    <div className="kl-choice-sub">{sz.tag}</div>
                    <div className="kl-choice-rate">{sz.multiplier.toFixed(2)}× size scale</div>
                  </button>
                ))}
              </div>
            </div>

            <div className="kl-field">
              <span className="kl-label">
                Binding &amp; Finishing <span className="kl-req">*</span>
              </span>
              <div className="kl-opt-grid">
                {catalog.bindings.map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    className="kl-choice"
                    data-selected={bindingId === b.id}
                    onClick={() => setBindingId(b.id)}
                  >
                    <div className="kl-choice-title">{b.name}</div>
                    <div className="kl-choice-sub">{b.tag}</div>
                    <div className="kl-choice-rate">{b.fee <= 0 ? "Included" : `+₹${b.fee.toFixed(2)}`}</div>
                  </button>
                ))}
              </div>
            </div>
          </section>

          {/* Step 2: Document Upload */}
          <section className="kl-card" aria-labelledby="step-upload-h">
            <div className="kl-card-head">
              <h2 id="step-upload-h" className="kl-card-title">
                2. Upload Document to Print
              </h2>
              <span className="kl-card-meta">Up to 50 MB</span>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              hidden
              accept=".pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.txt,.png,.jpg,.jpeg,.webp,.tiff"
              onChange={(e) => handleChosenFile(e.target.files?.[0] || null)}
            />

            <AnimatePresence mode="popLayout">
              {!file ? (
                <motion.div
                  key="dropzone"
                  initial={{ opacity: 0, scale: 0.98 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.97 }}
                  transition={{ duration: 0.18, ease: [0.23, 1, 0.32, 1] }}
                  className="kl-dropzone"
                  data-drag={dragActive}
                  role="button"
                  tabIndex={0}
                  aria-label="Upload print document"
                  onClick={() => fileInputRef.current?.click()}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      fileInputRef.current?.click();
                    }
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragActive(true);
                  }}
                  onDragLeave={() => setDragActive(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragActive(false);
                    handleChosenFile(e.dataTransfer.files?.[0] || null);
                  }}
                >
                  <div className="kl-file-icons" aria-hidden="true">
                    <img src="/assets/icons/pdf2.svg" alt="" width={34} height={34} />
                    <img src="/assets/icons/word.svg" alt="" width={34} height={34} />
                    <img src="/assets/icons/powerpoint.svg" alt="" width={34} height={34} />
                    <img src="/assets/icons/excel.svg" alt="" width={34} height={34} />
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 600 }}>
                    <FileUp size={18} />
                    <span>Drop your press file here or click to browse</span>
                  </div>
                  <div style={{ fontSize: 13, color: "var(--muted)" }}>
                    Accepted: PDF, DOC, DOCX, PPT, PPTX, XLS, XLSX, TXT, PNG, JPG, WEBP, TIFF
                  </div>
                </motion.div>
              ) : (
                <motion.div
                  key="preview"
                  initial={{ opacity: 0, scale: 0.97 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.97 }}
                  transition={{ duration: 0.18, ease: [0.23, 1, 0.32, 1] }}
                  className="kl-file-preview"
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 12, minWidth: 0 }}>
                    <Check size={20} style={{ color: "var(--ok)", flexShrink: 0 }} />
                    <div style={{ minWidth: 0 }}>
                      <div className="kl-file-name">{file.name}</div>
                      <div style={{ fontSize: 13, color: "var(--muted)" }}>
                        {formatBytes(file.size)} · Encrypted transfer on submit
                      </div>
                    </div>
                  </div>
                  <div style={{ display: "flex", gap: 8 }}>
                    <button
                      type="button"
                      className="kl-btn kl-btn-secondary kl-btn-sm"
                      onClick={() => fileInputRef.current?.click()}
                    >
                      Replace
                    </button>
                    <button
                      type="button"
                      className="kl-icon-btn"
                      aria-label="Remove selected file"
                      onClick={() => handleChosenFile(null)}
                    >
                      <X size={16} />
                    </button>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </section>

          {/* Step 3: Custom Instructions */}
          <section className="kl-card" aria-labelledby="step-notes-h">
            <div className="kl-card-head">
              <h2 id="step-notes-h" className="kl-card-title">
                3. Custom Instructions
              </h2>
              <span className="kl-card-meta">Cover pages, lamination &amp; trim notes</span>
            </div>

            <div className="kl-field">
              <label className="kl-label" htmlFor="kl-instructions">
                Special Printing or Finishing Notes
              </label>
              <textarea
                id="kl-instructions"
                className="kl-textarea"
                value={instructions}
                onChange={(e) => setInstructions(e.target.value)}
                placeholder="Example: Print page 1 in full CMYK color as the cover, remaining pages B&W duplex. Add clear acetate front cover."
              />
              <div className="kl-chips">
                {INSTRUCTION_TAGS.map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    className="kl-chip"
                    onClick={() => appendInstruction(tag)}
                  >
                    <Sparkles size={12} style={{ marginRight: 5, verticalAlign: "-1px" }} />
                    {tag}
                  </button>
                ))}
              </div>
            </div>
          </section>

          {/* Step 4: Delivery Address & Contact Details */}
          <section className="kl-card" aria-labelledby="step-address-h">
            <div className="kl-card-head">
              <h2 id="step-address-h" className="kl-card-title">
                4. Delivery Address &amp; Contact Details
              </h2>
              <span className="kl-card-meta">Encrypted at rest · Studio tracked</span>
            </div>

            <div className="kl-field-grid">
              <div className="kl-field">
                <label className="kl-label" htmlFor="kl-name">
                  Full Name <span className="kl-req">*</span>
                </label>
                <input
                  id="kl-name"
                  type="text"
                  className="kl-input"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="Recipient full name"
                  required
                />
              </div>

              <div className="kl-field">
                <label className="kl-label" htmlFor="kl-phone">
                  Contact Phone Number <span className="kl-req">*</span>
                </label>
                <input
                  id="kl-phone"
                  type="tel"
                  className="kl-input tabular"
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  placeholder="10-digit mobile / phone number"
                  required
                />
              </div>

              <div className="kl-field kl-full">
                <label className="kl-label" htmlFor="kl-delivery">
                  Delivery Speed <span className="kl-req">*</span>
                </label>
                <select
                  id="kl-delivery"
                  className="kl-select"
                  value={deliveryModeId}
                  onChange={(e) => setDeliveryModeId(e.target.value)}
                >
                  {catalog.delivery_modes.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name} — {d.fee === 0 ? "Free" : `₹${d.fee.toFixed(0)}`}
                      {d.free_over && d.free_over > 0 ? ` (Free over ₹${d.free_over})` : ""}
                    </option>
                  ))}
                </select>
                <div className="kl-notice kl-notice-ok" style={{ display: "flex", gap: 10, alignItems: "center" }}>
                  <MessageSquare size={17} style={{ color: "var(--ok)", flexShrink: 0 }} />
                  <span>{activeDelivery.tracking_info}</span>
                </div>
              </div>

              <div className="kl-field kl-full">
                <label className="kl-label" htmlFor="kl-email">
                  Email Address (optional receipt copy)
                </label>
                <input
                  id="kl-email"
                  type="email"
                  className="kl-input"
                  value={customerEmail}
                  onChange={(e) => setCustomerEmail(e.target.value)}
                  placeholder="you@domain.com"
                />
              </div>

              <div className="kl-field kl-full">
                <label className="kl-label" htmlFor="kl-address">
                  House / Flat, Street &amp; Landmark <span className="kl-req">*</span>
                </label>
                <input
                  id="kl-address"
                  type="text"
                  className="kl-input"
                  value={addressLine}
                  onChange={(e) => setAddressLine(e.target.value)}
                  placeholder="Flat 402, Residency Road, near Metro Station"
                  required
                />
              </div>

              <div className="kl-field">
                <label className="kl-label" htmlFor="kl-state">
                  State <span className="kl-req">*</span>
                </label>
                <select
                  id="kl-state"
                  className="kl-select"
                  value={stateSelect}
                  onChange={(e) => handleStateChange(e.target.value)}
                >
                  <option value="">Select State...</option>
                  {stateNames.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                  <option value="__other__">Other (Enter State manually)</option>
                </select>
                {stateSelect === "__other__" && (
                  <input
                    type="text"
                    className="kl-input"
                    value={customState}
                    onChange={(e) => setCustomState(e.target.value)}
                    placeholder="Enter State name"
                  />
                )}
              </div>

              <div className="kl-field">
                <label className="kl-label" htmlFor="kl-city">
                  City <span className="kl-req">*</span>
                </label>
                <select
                  id="kl-city"
                  className="kl-select"
                  value={citySelect}
                  onChange={(e) => setCitySelect(e.target.value)}
                >
                  {citiesForState.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                  <option value="__other__">Other (Enter City manually)</option>
                </select>
                {citySelect === "__other__" && (
                  <input
                    type="text"
                    className="kl-input"
                    value={customCity}
                    onChange={(e) => setCustomCity(e.target.value)}
                    placeholder="Enter City / Town"
                  />
                )}
              </div>

              <div className="kl-field">
                <label className="kl-label" htmlFor="kl-pin">
                  PIN / Postal Code <span className="kl-req">*</span>
                </label>
                <input
                  id="kl-pin"
                  type="text"
                  className="kl-input tabular"
                  value={postalCode}
                  onChange={(e) => setPostalCode(e.target.value)}
                  placeholder="e.g. 560001"
                  required
                />
              </div>

              <div className="kl-field kl-full">
                <div className="kl-check-box">
                  <label className="kl-check-row" htmlFor="kl-consent-privacy">
                    <input
                      id="kl-consent-privacy"
                      type="checkbox"
                      checked={privacyConsent}
                      onChange={(e) => setPrivacyConsent(e.target.checked)}
                      required
                    />
                    <span>
                      I agree to the <a href="/privacy.html">Privacy Policy</a>,{" "}
                      <a href="/terms.html">Terms of Service</a>, and <a href="/refund.html">Refund Policy</a> for
                      processing my uploaded document and delivery address. <span className="kl-req">*</span>
                    </span>
                  </label>
                  <label className="kl-check-row" htmlFor="kl-consent-age">
                    <input
                      id="kl-consent-age"
                      type="checkbox"
                      checked={ageConfirmed}
                      onChange={(e) => setAgeConfirmed(e.target.checked)}
                      required
                    />
                    <span>
                      I confirm I am at least 18 years old or placing this print order with parent/guardian consent.{" "}
                      <span className="kl-req">*</span>
                    </span>
                  </label>
                </div>
              </div>
            </div>
          </section>
        </div>

        {/* Sticky Sidebar Review */}
        <aside className="kl-card kl-sticky" aria-label="Order review">
          <div className="kl-card-head">
            <h2 className="kl-card-title">Order Review</h2>
            <span className="kl-badge kl-badge-accent">Live Quote</span>
          </div>
          {SummaryContent}
        </aside>
      </form>
    </div>
  );
}
