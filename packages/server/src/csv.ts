import { parse } from "csv-parse/sync";

/** Parse CSV with a header row into lower_snake_case keyed records. */
export function parseCsv(text: string): Record<string, string>[] {
  const rows = parse(text.trim(), {
    columns: (header: string[]) => header.map((h) => h.trim().toLowerCase().replace(/[^a-z0-9]+/g, "_")),
    skip_empty_lines: true,
    trim: true,
    relax_column_count: true,
    bom: true,
  }) as Record<string, string>[];
  return rows;
}

const DAYS: Record<string, number> = { mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6, sun: 7 };

/** "Mon", "monday", "1" → 1 */
export function parseDay(v: string): number | null {
  const n = Number(v);
  if (Number.isInteger(n) && n >= 1 && n <= 7) return n;
  return DAYS[v.trim().toLowerCase().slice(0, 3)] ?? null;
}

/** "9:00", "09:00", "9:00 AM", "14:30" → "HH:MM:SS" */
export function parseClock(v: string): string | null {
  const m = v.trim().match(/^(\d{1,2})[:.](\d{2})(?::(\d{2}))?\s*(am|pm)?$/i);
  if (!m) return null;
  let h = Number(m[1]);
  const min = Number(m[2]);
  const ampm = m[4]?.toLowerCase();
  if (ampm === "pm" && h < 12) h += 12;
  if (ampm === "am" && h === 12) h = 0;
  if (h > 23 || min > 59) return null;
  return `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}:00`;
}
