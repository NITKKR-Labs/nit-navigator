/**
 * Grade scale on a 10-point system. Check the current academic regulations and adjust
 * here if the institute's letters or points differ; everything else derives from this table.
 */
export const GRADE_SCALE: Record<string, number> = {
  "A+": 10,
  A: 9,
  "B+": 8,
  B: 7,
  "C+": 6,
  C: 5,
  D: 4,
  F: 0,
  // Incomplete / absent: zero points, counted as a backlog until cleared.
  I: 0,
  AB: 0,
};

export const FAILING_GRADES = new Set(["F", "I", "AB"]);

export type GradedCourse = { credits: number; gradePoints: number };

export function gradePointsFor(grade: string): number {
  const gp = GRADE_SCALE[grade.toUpperCase()];
  if (gp === undefined) throw new Error(`Unknown grade "${grade}"`);
  return gp;
}

/** Credit-weighted average, rounded to 2 decimals. Returns null when no credits. */
export function weightedGpa(courses: GradedCourse[]): number | null {
  let credits = 0;
  let points = 0;
  for (const c of courses) {
    credits += c.credits;
    points += c.credits * c.gradePoints;
  }
  if (credits === 0) return null;
  return Math.round((points / credits) * 100) / 100;
}

export const sgpa = weightedGpa;

/** CGPA from per-semester totals (credits, SGPA). */
export function cgpaFromSemesters(semesters: { credits: number; sgpa: number }[]): number | null {
  return weightedGpa(semesters.map((s) => ({ credits: s.credits, gradePoints: s.sgpa })));
}

/**
 * The SGPA needed in the next semester (with `nextCredits`) for the CGPA to reach `target`.
 * Returns null if impossible (> 10) and 0 if already reached whatever happens.
 */
export function requiredSgpa(
  current: { credits: number; cgpa: number },
  nextCredits: number,
  target: number,
): number | null {
  if (nextCredits <= 0) return null;
  const needed = (target * (current.credits + nextCredits) - current.cgpa * current.credits) / nextCredits;
  if (needed > 10 + 1e-9) return null;
  return Math.max(0, Math.round(needed * 100) / 100);
}
