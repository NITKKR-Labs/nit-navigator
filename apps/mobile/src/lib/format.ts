import { campusDate, formatClock } from "@nav/core";

export { formatClock };

const IST = "Asia/Kolkata";

function fmt(d: Date | string, opts: Intl.DateTimeFormatOptions) {
  const date = typeof d === "string" ? new Date(d) : d;
  try {
    return new Intl.DateTimeFormat("en-IN", { timeZone: IST, ...opts }).format(date);
  } catch {
    return date.toDateString();
  }
}

/** "Tue, 21 Oct" */
export function formatDay(isoOrDate: string): string {
  const d = isoOrDate.length === 10 ? new Date(`${isoOrDate}T12:00:00+05:30`) : new Date(isoOrDate);
  return fmt(d, { weekday: "short", day: "numeric", month: "short" });
}

/** "21 Oct 2026" */
export function formatDate(iso: string): string {
  const d = iso.length === 10 ? new Date(`${iso}T12:00:00+05:30`) : new Date(iso);
  return fmt(d, { day: "numeric", month: "short", year: "numeric" });
}

/** "21 Oct, 4:30 PM" */
export function formatDateTime(iso: string): string {
  return fmt(iso, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
}

/** "4:30 PM" from an ISO instant. */
export function formatTimeOf(iso: string): string {
  return fmt(iso, { hour: "numeric", minute: "2-digit" });
}

/** "just now", "5m", "3h", "2d", or a date. */
export function timeAgo(iso: string): string {
  const diff = (Date.now() - new Date(iso).getTime()) / 1000;
  if (diff < 45) return "just now";
  if (diff < 3600) return `${Math.round(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.round(diff / 3600)}h ago`;
  if (diff < 86400 * 7) return `${Math.round(diff / 86400)}d ago`;
  return formatDate(iso);
}

/** "in 3h 20m", "in 2d", "overdue" */
export function timeUntil(iso: string, now = Date.now()): string {
  const diff = Math.round((new Date(iso).getTime() - now) / 1000);
  if (diff <= 0) return "passed";
  return `in ${durationShort(diff)}`;
}

export function durationShort(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m`;
  return `${s}s`;
}

export function today(): string {
  return campusDate();
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

export function formatInr(n: number): string {
  try {
    return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(n);
  } catch {
    return `₹${n}`;
  }
}

export function pct(n: number | null | undefined): string {
  return n == null ? "–" : `${Math.round(n)}%`;
}

export function titleCase(s: string): string {
  return s.replace(/_/g, " ").replace(/\b\w/g, (m) => m.toUpperCase());
}
