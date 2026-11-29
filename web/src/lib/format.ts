export function inr(val: number | undefined | null): string {
  const num = Number(val || 0);
  return `₹${num.toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export type ThemeMode = "light" | "dark";

const THEME_KEY = "kl_theme";

export function getSavedTheme(): ThemeMode {
  try {
    return localStorage.getItem(THEME_KEY) === "dark" ? "dark" : "light";
  } catch {
    return "light";
  }
}

export function applyTheme(mode: ThemeMode): void {
  document.documentElement.setAttribute("data-theme", mode);
  try {
    localStorage.setItem(THEME_KEY, mode);
  } catch {
    // ignore storage quota errors
  }
}

export function statusTone(status: string): "ok" | "accent" | "default" {
  if (status === "Completed" || status === "Confirmed" || status === "Resolved") return "ok";
  if (status === "In Printing" || status === "Binding & Finishing" || status === "Out for Delivery" || status === "In Progress") {
    return "accent";
  }
  return "default";
}
