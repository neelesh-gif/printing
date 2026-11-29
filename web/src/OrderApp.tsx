import { useCallback, useEffect, useState } from "react";
import { MotionConfig } from "motion/react";
import { Toaster, toast } from "sonner";
import type { CatalogResponse, CustomerProfile } from "./types/catalog";
import { applyTheme, getSavedTheme, type ThemeMode } from "./lib/format";
import { ShellHeader } from "./components/ShellHeader";
import { CommandMenu } from "./components/CommandMenu";
import { OrderStudioPage } from "./pages/OrderStudioPage";
import { CheckoutPage } from "./pages/CheckoutPage";
import { AccountPage } from "./pages/AccountPage";
import { SupportFeedbackPage } from "./pages/SupportFeedbackPage";
import { PrivacyToolsPage } from "./pages/PrivacyToolsPage";

export function OrderApp() {
  const [path, setPath] = useState(() => window.location.pathname + window.location.search);
  const [theme, setTheme] = useState<ThemeMode>(() => getSavedTheme());
  const [cmdkOpen, setCmdkOpen] = useState(false);
  const [catalog, setCatalog] = useState<CatalogResponse | null>(null);
  const [customer, setCustomer] = useState<CustomerProfile | null>(null);
  const [orderCount, setOrderCount] = useState<number | null>(null);

  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  useEffect(() => {
    const onPop = () => setPath(window.location.pathname + window.location.search);
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  useEffect(() => {
    fetch("/api/catalog", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setCatalog(d))
      .catch(() => {});

    fetch("/api/auth/me", { cache: "no-store", credentials: "same-origin" })
      .then((r) => (r.ok ? r.json() : { authenticated: false }))
      .then((d) => {
        const cust = d?.authenticated ? d.customer : null;
        setCustomer(cust);
        if (cust) {
          fetch("/api/auth/orders", { cache: "no-store", credentials: "same-origin" })
            .then((or) => (or.ok ? or.json() : { orders: [] }))
            .then((od) => setOrderCount(Array.isArray(od?.orders) ? od.orders.length : 0))
            .catch(() => {});
        } else {
          setOrderCount(null);
        }
      })
      .catch(() => {});
  }, []);

  const navigate = useCallback((next: string) => {
    if (next === "/") {
      window.location.href = "/";
      return;
    }
    window.history.pushState({}, "", next);
    setPath(next);
    window.scrollTo({ top: 0, behavior: "auto" });
  }, []);

  const handleLogout = useCallback(async () => {
    await fetch("/api/auth/logout", { method: "POST", credentials: "same-origin" });
    setCustomer(null);
    setOrderCount(null);
    toast.success("Signed out safely.");
  }, []);

  function toggleTheme() {
    setTheme((prev) => (prev === "dark" ? "light" : "dark"));
  }

  const pathname = path.split("?")[0] || "/order";
  const searchParams = new URLSearchParams(path.includes("?") ? path.split("?")[1] : "");
  const initialType = searchParams.get("type");
  const initialMaterial = searchParams.get("material");
  const initialSize = searchParams.get("size");
  const initialBinding = searchParams.get("binding");
  const accountTab = searchParams.get("tab") === "profile" ? "profile" : "history";

  const orderIdMatch = pathname.match(/^\/order\/([^/]+)$/);
  const activeOrderId = orderIdMatch ? decodeURIComponent(orderIdMatch[1]) : null;

  return (
    <MotionConfig reducedMotion="user">
      <Toaster theme={theme} richColors position="bottom-right" />
      <ShellHeader
        currentPath={pathname}
        customer={customer}
        orderCount={orderCount}
        theme={theme}
        onToggleTheme={toggleTheme}
        onOpenCmdk={() => setCmdkOpen(true)}
        onNavigate={navigate}
        onLogout={handleLogout}
      />
      <CommandMenu
        open={cmdkOpen}
        onOpenChange={setCmdkOpen}
        catalog={catalog}
        theme={theme}
        onToggleTheme={toggleTheme}
        onSelectOrderPreset={({ type, material }) => {
          const qs = new URLSearchParams();
          if (type) qs.set("type", type);
          if (material) qs.set("material", material);
          navigate(`/order${qs.toString() ? `?${qs.toString()}` : ""}`);
        }}
        onNavigate={navigate}
      />

      <main id="main-content" tabIndex={-1}>
        {!catalog ? (
          <div className="kl-wrap" style={{ padding: "48px 0" }}>
            <div className="kl-card">Loading Davalath Printers catalog...</div>
          </div>
        ) : activeOrderId ? (
          <CheckoutPage orderId={activeOrderId} onPlaceAnother={() => navigate("/order")} />
        ) : pathname.startsWith("/unsubscribe") ? (
          <PrivacyToolsPage mode="unsubscribe" customer={customer} onNavigate={navigate} />
        ) : pathname.startsWith("/privacy-request") ? (
          <PrivacyToolsPage mode="deletion" customer={customer} onNavigate={navigate} />
        ) : pathname.startsWith("/account") ? (
          <AccountPage
            catalog={catalog}
            customer={customer}
            initialTab={accountTab}
            onTabChange={(t) => navigate(`/account?tab=${t}`)}
            onOrdersLoaded={setOrderCount}
            onAuthChange={(cust) => {
              setCustomer(cust);
              if (!cust) setOrderCount(null);
            }}
            onLogout={handleLogout}
            onOpenOrder={(id) => navigate(`/order/${encodeURIComponent(id)}`)}
            onReorder={(o) => {
              const qs = new URLSearchParams();
              if (o.product_type_id) qs.set("type", o.product_type_id);
              if (o.material_id) qs.set("material", o.material_id);
              if (o.size_id) qs.set("size", o.size_id);
              if (o.binding_id) qs.set("binding", o.binding_id);
              navigate(`/order?${qs.toString()}`);
            }}
            onNewOrder={() => navigate("/order")}
          />
        ) : pathname.startsWith("/support") ? (
          <SupportFeedbackPage catalog={catalog} customer={customer} />
        ) : (
          <OrderStudioPage
            catalog={catalog}
            customer={customer}
            initialType={initialType}
            initialMaterial={initialMaterial}
            initialSize={initialSize}
            initialBinding={initialBinding}
            onOrderCreated={(orderId, accessToken) => {
              if (accessToken) {
                try {
                  sessionStorage.setItem(`kl_order_token_${orderId}`, accessToken);
                } catch {
                  // ignore storage errors
                }
              }
              setOrderCount((c) => (typeof c === "number" ? c + 1 : 1));
              navigate(`/order/${encodeURIComponent(orderId)}`);
            }}
          />
        )}
      </main>
      <footer className="kl-footer no-print">
        <div className="kl-wrap kl-footer-inner">
          <div>
            <strong>Davalath Printers</strong> &middot; Commercial Print Studio, Peenya Industrial Estate, Bengaluru,
            Karnataka, India &middot; Mon&ndash;Sat 09:00&ndash;20:30 IST (Ages 18+ or guardian consent)
          </div>
          <div className="kl-footer-links">
            <a href="/privacy.html">Privacy</a>
            <a href="/terms.html">Terms</a>
            <a href="/refund.html">Refunds</a>
            <a href="/cookies.html">Cookies</a>
            <a href="/credits.html">Licenses</a>
            <button type="button" onClick={() => navigate("/privacy-request")}>
              Delete My Data
            </button>
            <button type="button" onClick={() => navigate("/unsubscribe")}>
              Unsubscribe Emails
            </button>
            <button type="button" data-kl-cookie-open>
              Cookie Settings
            </button>
          </div>
        </div>
      </footer>
    </MotionConfig>
  );
}
