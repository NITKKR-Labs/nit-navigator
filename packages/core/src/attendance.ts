export type AttendanceStatus = "present" | "absent" | "late" | "excused";

export type AttendanceTally = {
  /** Classes that count towards the percentage (excused classes are excluded). */
  held: number;
  attended: number;
};

export type AttendanceStats = AttendanceTally & {
  pct: number | null;
  minPct: number;
  /** How many upcoming classes can be missed in a row while staying at or above minPct. */
  canSkip: number;
  /** How many upcoming classes must be attended in a row to climb back to minPct. 0 when already safe. */
  mustAttend: number;
  status: "safe" | "borderline" | "danger" | "no_data";
};

/** Late counts as present; excused classes are removed from the denominator. */
export function tally(statuses: AttendanceStatus[]): AttendanceTally {
  let held = 0;
  let attended = 0;
  for (const s of statuses) {
    if (s === "excused") continue;
    held++;
    if (s === "present" || s === "late") attended++;
  }
  return { held, attended };
}

/**
 * The bunk calculator.
 *   canSkip    = max k such that attended / (held + k) ≥ p   → floor(attended / p − held)
 *   mustAttend = min k such that (attended + k) / (held + k) ≥ p → ceil((p·held − attended) / (1 − p))
 */
export function attendanceStats({ held, attended }: AttendanceTally, minPct = 75): AttendanceStats {
  const p = minPct / 100;
  if (held === 0) {
    return { held, attended, pct: null, minPct, canSkip: 0, mustAttend: 0, status: "no_data" };
  }
  const pct = (attended / held) * 100;
  const eps = 1e-9;
  const canSkip = p === 0 ? Number.POSITIVE_INFINITY : Math.max(0, Math.floor(attended / p - held + eps));
  const mustAttend =
    pct + eps >= minPct ? 0 : p >= 1 ? Number.POSITIVE_INFINITY : Math.ceil((p * held - attended) / (1 - p) - eps);
  const status: AttendanceStats["status"] =
    pct + eps < minPct ? "danger" : canSkip <= 1 ? "borderline" : "safe";
  return { held, attended, pct: Math.round(pct * 10) / 10, minPct, canSkip, mustAttend, status };
}

/**
 * Projects the final percentage if the student attends `willAttend` of the `remaining` classes left in the term.
 */
export function projectAttendance(
  { held, attended }: AttendanceTally,
  remaining: number,
  willAttend: number,
): number | null {
  const total = held + remaining;
  if (total === 0) return null;
  const a = attended + Math.min(Math.max(willAttend, 0), remaining);
  return Math.round((a / total) * 1000) / 10;
}
