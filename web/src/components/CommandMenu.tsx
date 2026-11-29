import { Command } from "cmdk";
import { useEffect } from "react";
import type { CatalogResponse } from "../types/catalog";
import type { ThemeMode } from "../lib/format";

interface CommandMenuProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  catalog: CatalogResponse | null;
  theme: ThemeMode;
  onToggleTheme: () => void;
  onSelectOrderPreset: (params: { type?: string; material?: string }) => void;
  onNavigate: (path: string) => void;
}

export function CommandMenu({
  open,
  onOpenChange,
  catalog,
  theme,
  onToggleTheme,
  onSelectOrderPreset,
  onNavigate,
}: CommandMenuProps) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        onOpenChange(!open);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onOpenChange]);

  return (
    <Command.Dialog
      open={open}
      onOpenChange={onOpenChange}
      label="Search Davalath Printers print formats and actions"
      className="kl-cmd-dialog"
      overlayClassName="kl-backdrop"
    >
      <Command.Input
        className="kl-cmd-input"
        placeholder="Search print formats, GSM paper stocks, or jump to orders..."
      />
      <Command.List className="kl-cmd-list">
        <Command.Empty style={{ padding: "20px", textAlign: "center", color: "var(--muted)", fontSize: 14 }}>
          No matching format or paper stock found.
        </Command.Empty>

        {catalog && (
          <Command.Group heading="Print Formats" className="kl-cmd-group">
            {catalog.product_types.map((pt) => (
              <Command.Item
                key={pt.id}
                value={`${pt.name} ${pt.tag} ${pt.from_rate}`}
                className="kl-cmd-item"
                onSelect={() => {
                  onOpenChange(false);
                  onSelectOrderPreset({ type: pt.id });
                }}
              >
                <span>{pt.name}</span>
                <span style={{ color: "var(--accent)", fontSize: 13 }} className="tabular">
                  {pt.from_rate}
                </span>
              </Command.Item>
            ))}
          </Command.Group>
        )}

        {catalog && (
          <Command.Group heading="Paper Substrates" className="kl-cmd-group">
            {catalog.materials.map((m) => (
              <Command.Item
                key={m.id}
                value={`${m.name} ${m.tag}`}
                className="kl-cmd-item"
                onSelect={() => {
                  onOpenChange(false);
                  onSelectOrderPreset({ material: m.id });
                }}
              >
                <span>{m.name}</span>
                <span style={{ color: "var(--muted)", fontSize: 13 }} className="tabular">
                  {m.addon_per_sheet <= 0 ? "Base" : `+₹${m.addon_per_sheet.toFixed(2)}`}
                </span>
              </Command.Item>
            ))}
          </Command.Group>
        )}

        <Command.Group heading="Navigation & Studio" className="kl-cmd-group">
          <Command.Item
            value="Open Customer Account & My Orders"
            className="kl-cmd-item"
            onSelect={() => {
              onOpenChange(false);
              onNavigate("/account");
            }}
          >
            <span>Account &amp; Placed Orders</span>
            <span style={{ color: "var(--muted)", fontSize: 13 }}>/account</span>
          </Command.Item>
          <Command.Item
            value="Open Support Tickets & Feedback"
            className="kl-cmd-item"
            onSelect={() => {
              onOpenChange(false);
              onNavigate("/support");
            }}
          >
            <span>Press Support &amp; Feedback</span>
            <span style={{ color: "var(--muted)", fontSize: 13 }}>/support</span>
          </Command.Item>
          <Command.Item
            value="Toggle Light or Dark Theme"
            className="kl-cmd-item"
            onSelect={() => {
              onOpenChange(false);
              onToggleTheme();
            }}
          >
            <span>Switch to {theme === "dark" ? "Light Archival" : "Dark Press"} Theme</span>
            <span style={{ color: "var(--muted)", fontSize: 13 }}>Theme</span>
          </Command.Item>
        </Command.Group>
      </Command.List>
    </Command.Dialog>
  );
}
