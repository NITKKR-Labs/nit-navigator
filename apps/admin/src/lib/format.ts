import { campusDate, campusTime, formatClock } from "@nav/core";

/** All human-facing dates are shown in campus time (IST). */
const TZ = "Asia/Kolkata";

const dateFmt = new Intl.DateTimeFormat("en-IN", { timeZone: TZ, day: "numeric", month: "short", year: "numeric" });
const shortDateFmt = new Intl.DateTimeFormat("en-IN", { timeZone: TZ, day: "numeric", month: "short" });
const dateTimeFmt = new Intl.DateTimeFormat("en-IN", {
  timeZone: TZ,
  day: "numeric",
  month: "short",
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
});
const dateTimeYearFmt = new Intl.DateTimeFormat("en-IN", {
  timeZone: TZ,
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
});
const weekdayFmt = new Intl.DateTimeFormat("en-IN", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" });

function parse(v: string | Date | null | undefined): Date | null {
  if (!v) return null;
  const d = v instanceof Date ? v : new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** "21 Oct 2026" — accepts an ISO instant or a YYYY-MM-DD calendar date. */
export function fmtDate(v: string | null | undefined): string {
  if (!v) return "—";
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return dateFmt.format(new Date(`${v}T12:00:00+05:30`));
  const d = parse(v);
  return d ? dateFmt.format(d) : "—";
}

/** "Wed, 21 Oct" for a YYYY-MM-DD calendar date. */
export function fmtDay(v: string): string {
  return weekdayFmt.format(new Date(`${v}T00:00:00Z`));
}

export function fmtShortDate(v: string | null | undefined): string {
  const d = parse(v);
  return d ? shortDateFmt.format(d) : "—";
}

/** "21 Oct, 3:40 pm" (adds the year when it isn't this year). */
export function fmtDateTime(v: string | null | undefined): string {
  const d = parse(v);
  if (!d) return "—";
  const sameYear = campusDate(d).slice(0, 4) === campusDate().slice(0, 4);
  return (sameYear ? dateTimeFmt : dateTimeYearFmt).format(d);
}

/** "9:00 AM" from "09:00:00". */
export function fmtClock(t: string | null | undefined): string {
  return t ? formatClock(t) : "—";
}

/** "3 min ago", "in 2 days" … falls back to a date beyond a month. */
export function fmtRelative(v: string | null | undefined): string {
  const d = parse(v);
  if (!d) return "—";
  const diff = d.getTime() - Date.now();
  const abs = Math.abs(diff);
  const units: [number, Intl.RelativeTimeFormatUnit][] = [
    [60_000, "second"],
    [3_600_000, "minute"],
    [86_400_000, "hour"],
    [2_592_000_000, "day"],
  ];
  const rtf = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
  if (abs < 45_000) return "just now";
  if (abs < units[0]![0]) return rtf.format(Math.round(diff / 1000), "second");
  if (abs < units[1]![0]) return rtf.format(Math.round(diff / 60_000), "minute");
  if (abs < units[2]![0]) return rtf.format(Math.round(diff / 3_600_000), "hour");
  if (abs < units[3]![0]) return rtf.format(Math.round(diff / 86_400_000), "day");
  return fmtDate(d.toISOString());
}

/** ISO instant → value for <input type="datetime-local">, in IST wall-clock. */
export function toLocalInput(iso: string | null | undefined): string {
  const d = parse(iso);
  if (!d) return "";
  return `${campusDate(d)}T${campusTime(d).slice(0, 5)}`;
}

/** <input type="datetime-local"> value (IST wall-clock) → ISO instant with offset. */
export function fromLocalInput(v: string): string | null {
  if (!v) return null;
  const withSecs = v.length === 16 ? `${v}:00` : v;
  const d = new Date(`${withSecs}+05:30`);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

export function fmtNumber(n: number | null | undefined, digits = 0): string {
  if (n == null || Number.isNaN(n)) return "—";
  return n.toLocaleString("en-IN", { maximumFractionDigits: digits, minimumFractionDigits: 0 });
}

export function fmtPct(n: number | null | undefined): string {
  return n == null ? "—" : `${fmtNumber(n, 1)}%`;
}

export function fmtLpa(n: number | null | undefined): string {
  return n == null ? "—" : `₹${fmtNumber(n, 2)} LPA`;
}

export function fmtInr(n: number | null | undefined): string {
  return n == null ? "—" : `₹${fmtNumber(n)}`;
}

export function fmtBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

export const DAY_NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;

/** "odd" → "Odd" etc. */
export function titleCase(s: string | null | undefined): string {
  if (!s) return "";
  return s.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

/** Sentence case for enum values: "in_progress" → "In progress". */
export function humanize(s: string | null | undefined): string {
  if (!s) return "";
  const t = s.replace(/_/g, " ");
  return t.charAt(0).toUpperCase() + t.slice(1);
}

/** Current academic year in "2026-27" form; the year starts in July. */
export function currentAcademicYear(now = new Date()): string {
  const d = campusDate(now);
  const y = Number(d.slice(0, 4));
  const m = Number(d.slice(5, 7));
  const start = m >= 7 ? y : y - 1;
  return `${start}-${String((start + 1) % 100).padStart(2, "0")}`;
}

export function currentTerm(now = new Date()): "odd" | "even" | "summer" {
  const m = Number(campusDate(now).slice(5, 7));
  if (m >= 7 && m <= 12) return "odd";
  if (m >= 1 && m <= 5) return "even";
  return "summer";
}

const DEGREE_LABELS: Record<string, string> = { btech: "B.Tech", mtech: "M.Tech", mca: "MCA", mba: "MBA", msc: "M.Sc", phd: "PhD" };
export function degreeLabel(d: string): string {
  return DEGREE_LABELS[d.toLowerCase()] ?? d;
}
