import { useEffect, useRef, useState } from "react";
import { ChevronDown, Command, History, LogOut, Menu, Moon, PackagePlus, Sun, User } from "lucide-react";
import { Drawer } from "vaul";
import type { CustomerProfile } from "../types/catalog";
import type { ThemeMode } from "../lib/format";
import { BrandMark } from "./BrandMark";

interface ShellHeaderProps {
  currentPath: string;
  customer: CustomerProfile | null;
  orderCount?: number | null;
  theme: ThemeMode;
  onToggleTheme: () => void;
  onOpenCmdk: () => void;
  onNavigate: (to: string) => void;
  onLogout: () => void;
}

export function ShellHeader({
  currentPath,
  customer,
  orderCount,
  theme,
  onToggleTheme,
  onOpenCmdk,
  onNavigate,
  onLogout,
}: ShellHeaderProps) {
  const isOrder = currentPath.startsWith("/order");
  const isAccount = currentPath.startsWith("/account");
  const isSupport = currentPath.startsWith("/support");

  const [menuOpen, setMenuOpen] = useState(false);
  const menuWrapRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (menuWrapRef.current && !menuWrapRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMenuOpen(false);
        triggerRef.current?.focus();
      } else if ((e.key === "ArrowDown" || e.key === "ArrowUp") && popoverRef.current) {
        const items = Array.from(
          popoverRef.current.querySelectorAll<HTMLElement>('[role="menuitem"]')
        );
        if (!items.length) return;
        e.preventDefault();
        const idx = items.indexOf(document.activeElement as HTMLElement);
        const nextIdx =
          e.key === "ArrowDown"
            ? (idx + 1) % items.length
            : (idx - 1 + items.length) % items.length;
        items[nextIdx]?.focus();
      }
    };
    document.addEventListener("mousedown", onDocClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [menuOpen]);

  const firstName = customer?.name?.trim().split(/\s+/)[0] || "Account";

  return (
    <header className="kl-header no-print">
      <a className="kl-skip-link" href="#main-content">
        Skip to main content
      </a>
      <div className="kl-wrap kl-header-inner">
        <a className="kl-brand" href="/">
          <BrandMark size={20} />
          <span>Davalath Printers</span>
        </a>

        <nav className="kl-nav-group" aria-label="Studio navigation">
          <a className="kl-nav-link" href="/">
            Overview
          </a>
          <button
            type="button"
            className="kl-nav-link"
            data-active={isOrder}
            onClick={() => onNavigate("/order")}
          >
            Order Studio
          </button>
          <button
            type="button"
            className="kl-nav-link"
            data-active={isAccount}
            onClick={() => onNavigate("/account?tab=history")}
          >
            {customer ? "Order History" : "Account & Orders"}
          </button>
          <button
            type="button"
            className="kl-nav-link"
            data-active={isSupport}
            onClick={() => onNavigate("/support")}
          >
            Support &amp; Feedback
          </button>
        </nav>

        <div className="kl-header-actions">
          <button
            type="button"
            className="kl-btn kl-btn-secondary kl-btn-sm"
            onClick={onOpenCmdk}
            aria-label="Quick search formats and specifications"
          >
            <Command size={14} />
            <span>Search</span>
            <kbd
              style={{
                fontSize: 11,
                padding: "2px 6px",
                borderRadius: 4,
                background: "var(--surface)",
                color: "var(--muted)",
              }}
            >
              ⌘K
            </kbd>
          </button>

          <button
            type="button"
            className="kl-icon-btn"
            onClick={onToggleTheme}
            aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
          >
            {theme === "dark" ? <Sun size={17} /> : <Moon size={17} />}
          </button>

          {customer ? (
            <div className="kl-profile-menu-wrap" ref={menuWrapRef}>
              <button
                ref={triggerRef}
                type="button"
                className="kl-profile-trigger"
                aria-expanded={menuOpen}
                aria-haspopup="menu"
                aria-label="Open profile and order history menu"
                onClick={() => setMenuOpen((prev) => !prev)}
                onKeyDown={(e) => {
                  if (e.key === "ArrowDown" && !menuOpen) {
                    e.preventDefault();
                    setMenuOpen(true);
                  }
                }}
              >
                <img
                  src={customer.avatar_url}
                  alt={customer.name}
                  width={26}
                  height={26}
                  style={{ borderRadius: "50%", display: "block" }}
                />
                <span>{firstName}</span>
                <ChevronDown size={14} style={{ color: "var(--muted)" }} />
              </button>

              {menuOpen && (
                <div className="kl-profile-popover" role="menu" ref={popoverRef}>
                  <div className="kl-profile-pop-head">
                    <div style={{ fontWeight: 600, fontSize: 14 }}>{customer.name}</div>
                    <div style={{ fontSize: 12, color: "var(--muted)", overflowWrap: "anywhere" }}>
                      {customer.email}
                    </div>
                  </div>
                  <button
                    type="button"
                    role="menuitem"
                    className="kl-profile-pop-item"
                    onClick={() => {
                      setMenuOpen(false);
                      onNavigate("/account?tab=history");
                    }}
                  >
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                      <History size={15} />
                      <span>Order History</span>
                    </span>
                    {typeof orderCount === "number" && (
                      <span className="kl-badge kl-badge-accent tabular">{orderCount}</span>
                    )}
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="kl-profile-pop-item"
                    onClick={() => {
                      setMenuOpen(false);
                      onNavigate("/account?tab=profile");
                    }}
                  >
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                      <User size={15} />
                      <span>My Profile Details</span>
                    </span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="kl-profile-pop-item"
                    onClick={() => {
                      setMenuOpen(false);
                      onNavigate("/order");
                    }}
                  >
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                      <PackagePlus size={15} />
                      <span>New Print Order</span>
                    </span>
                  </button>
                  <div style={{ borderTop: "1px solid var(--line)", margin: "4px 0" }} />
                  <button
                    type="button"
                    role="menuitem"
                    className="kl-profile-pop-item"
                    style={{ color: "var(--danger)" }}
                    onClick={() => {
                      setMenuOpen(false);
                      onLogout();
                    }}
                  >
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                      <LogOut size={15} />
                      <span>Sign Out</span>
                    </span>
                  </button>
                </div>
              )}
            </div>
          ) : (
            <button
              type="button"
              className="kl-icon-btn"
              onClick={() => onNavigate("/account")}
              aria-label="Customer account"
              title="Sign in or register"
            >
              <User size={17} />
            </button>
          )}

          <Drawer.Root>
            <Drawer.Trigger asChild>
              <button
                type="button"
                className="kl-icon-btn"
                aria-label="Open navigation menu"
                style={{ display: "var(--mobile-only-flex, inline-flex)" }}
              >
                <Menu size={18} />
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
                    margin: "0 auto 18px",
                  }}
                />
                <Drawer.Title className="kl-card-title" style={{ marginBottom: 14 }}>
                  Davalath Printers Studio
                </Drawer.Title>
                <div className="kl-stack" style={{ gap: 10 }}>
                  <a className="kl-btn kl-btn-secondary" href="/">
                    Showcase Overview
                  </a>
                  <Drawer.Close asChild>
                    <button
                      type="button"
                      className="kl-btn kl-btn-primary"
                      onClick={() => onNavigate("/order")}
                    >
                      Configure Print Order
                    </button>
                  </Drawer.Close>
                  <Drawer.Close asChild>
                    <button
                      type="button"
                      className="kl-btn kl-btn-secondary"
                      onClick={() => onNavigate("/account?tab=history")}
                    >
                      {customer ? `Order History (${customer.name})` : "Account & Order History"}
                    </button>
                  </Drawer.Close>
                  {customer && (
                    <Drawer.Close asChild>
                      <button
                        type="button"
                        className="kl-btn kl-btn-secondary"
                        onClick={() => onNavigate("/account?tab=profile")}
                      >
                        My Profile Details
                      </button>
                    </Drawer.Close>
                  )}
                  <Drawer.Close asChild>
                    <button
                      type="button"
                      className="kl-btn kl-btn-secondary"
                      onClick={() => onNavigate("/support")}
                    >
                      Support &amp; Feedback
                    </button>
                  </Drawer.Close>
                  {customer && (
                    <Drawer.Close asChild>
                      <button
                        type="button"
                        className="kl-btn kl-btn-secondary"
                        style={{ color: "var(--danger)" }}
                        onClick={onLogout}
                      >
                        Sign Out
                      </button>
                    </Drawer.Close>
                  )}
                </div>
              </Drawer.Content>
            </Drawer.Portal>
          </Drawer.Root>
        </div>
      </div>
    </header>
  );
}
