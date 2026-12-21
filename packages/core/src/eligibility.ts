export type DriveRules = {
  minCgpa: number | null;
  maxActiveBacklogs: number | null;
  departmentIds: string[];
  programIds: string[];
  graduationYears: number[];
  blockIfOfferAboveLpa: number | null;
};

export type StudentProfile = {
  cgpa: number | null;
  activeBacklogs: number;
  departmentId: string | null;
  programId: string | null;
  graduationYear: number | null;
  /** Highest CTC among accepted or pending offers, if any. */
  bestOfferLpa: number | null;
};

export type EligibilityResult = { eligible: boolean; reasons: string[] };

/** Every unmet rule produces one human-readable reason; eligible means no reasons. */
export function checkEligibility(rules: DriveRules | null, s: StudentProfile): EligibilityResult {
  if (!rules) return { eligible: true, reasons: [] };
  const reasons: string[] = [];
  if (rules.minCgpa != null) {
    if (s.cgpa == null) reasons.push(`CGPA of at least ${rules.minCgpa} required; your CGPA is not on record yet`);
    else if (s.cgpa < rules.minCgpa) reasons.push(`CGPA ${s.cgpa} is below the cut-off of ${rules.minCgpa}`);
  }
  if (rules.maxActiveBacklogs != null && s.activeBacklogs > rules.maxActiveBacklogs) {
    reasons.push(
      rules.maxActiveBacklogs === 0
        ? `No active backlogs allowed; you have ${s.activeBacklogs}`
        : `At most ${rules.maxActiveBacklogs} active backlogs allowed; you have ${s.activeBacklogs}`,
    );
  }
  if (rules.departmentIds.length > 0 && (!s.departmentId || !rules.departmentIds.includes(s.departmentId))) {
    reasons.push("Your branch is not eligible for this drive");
  }
  if (rules.programIds.length > 0 && (!s.programId || !rules.programIds.includes(s.programId))) {
    reasons.push("Your programme is not eligible for this drive");
  }
  if (rules.graduationYears.length > 0 && (!s.graduationYear || !rules.graduationYears.includes(s.graduationYear))) {
    reasons.push(`Open to the ${rules.graduationYears.join(", ")} graduating batch only`);
  }
  if (rules.blockIfOfferAboveLpa != null && s.bestOfferLpa != null && s.bestOfferLpa >= rules.blockIfOfferAboveLpa) {
    reasons.push(`You already hold an offer of ${s.bestOfferLpa} LPA (limit ${rules.blockIfOfferAboveLpa} LPA)`);
  }
  return { eligible: reasons.length === 0, reasons };
}
