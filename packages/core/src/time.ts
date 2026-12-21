/** The campus runs on IST. All "today", weekday and clock maths go through these helpers. */
export const CAMPUS_TZ = "Asia/Kolkata";
const IST_OFFSET_MIN = 330;

/** YYYY-MM-DD for the campus calendar day containing `at`. */
export function campusDate(at: Date = new Date()): string {
  const shifted = new Date(at.getTime() + IST_OFFSET_MIN * 60_000);
  return shifted.toISOString().slice(0, 10);
}

/** HH:MM:SS campus wall-clock time for `at`. */
export function campusTime(at: Date = new Date()): string {
  const shifted = new Date(at.getTime() + IST_OFFSET_MIN * 60_000);
  return shifted.toISOString().slice(11, 19);
}

/** ISO weekday (1 = Monday … 7 = Sunday) of a YYYY-MM-DD date. */
export function isoWeekday(date: string): number {
  const d = new Date(`${date}T00:00:00Z`).getUTCDay();
  return d === 0 ? 7 : d;
}

export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Combine a campus date and wall-clock time into an absolute instant. */
export function campusInstant(date: string, time: string): Date {
  const t = time.length === 5 ? `${time}:00` : time;
  return new Date(`${date}T${t}+05:30`);
}

/** Minutes since midnight for "HH:MM" or "HH:MM:SS". */
export function toMinutes(time: string): number {
  const [h, m] = time.split(":");
  return Number(h) * 60 + Number(m);
}

/** "09:00:00" → "9:00 AM" */
export function formatClock(time: string): string {
  const mins = toMinutes(time);
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  const suffix = h >= 12 ? "PM" : "AM";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, "0")} ${suffix}`;
}

/** Inclusive list of dates between two YYYY-MM-DD strings. */
export function dateRange(from: string, to: string): string[] {
  const out: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d);
  return out;
}
