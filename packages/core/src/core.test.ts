import { describe, expect, it } from "vitest";
import {
  attendanceStats,
  audienceIncludes,
  afterDecision,
  canDecideStep,
  canonicalJson,
  checkEligibility,
  chunkText,
  classesOn,
  currentOrNext,
  campusDate,
  campusTime,
  hasRole,
  isoWeekday,
  projectAttendance,
  requiredSgpa,
  slotsClash,
  tally,
  weightedGpa,
  type RoleGrant,
} from "./index";

describe("bunk calculator", () => {
  it("counts late as present and drops excused", () => {
    expect(tally(["present", "late", "absent", "excused"])).toEqual({ held: 3, attended: 2 });
  });

  it("computes skippable classes at 75%", () => {
    // 30/36 = 83.3%. Skipping k: 30/(36+k) >= .75 → k <= 4
    const s = attendanceStats({ held: 36, attended: 30 }, 75);
    expect(s.canSkip).toBe(4);
    expect(s.mustAttend).toBe(0);
    expect(s.status).toBe("safe");
    expect(30 / (36 + s.canSkip)).toBeGreaterThanOrEqual(0.75);
    expect(30 / (36 + s.canSkip + 1)).toBeLessThan(0.75);
  });

  it("computes classes needed to recover", () => {
    // 20/30 = 66.7%. Need k: (20+k)/(30+k) >= .75 → k >= 10
    const s = attendanceStats({ held: 30, attended: 20 }, 75);
    expect(s.mustAttend).toBe(10);
    expect(s.canSkip).toBe(0);
    expect(s.status).toBe("danger");
    expect((20 + s.mustAttend) / (30 + s.mustAttend)).toBeGreaterThanOrEqual(0.75);
  });

  it("is exact at the boundary", () => {
    const s = attendanceStats({ held: 4, attended: 3 }, 75);
    expect(s.pct).toBe(75);
    expect(s.mustAttend).toBe(0);
    expect(s.canSkip).toBe(0);
    expect(s.status).toBe("borderline");
  });

  it("handles no data", () => {
    expect(attendanceStats({ held: 0, attended: 0 }).status).toBe("no_data");
  });

  it("projects end-of-term attendance", () => {
    expect(projectAttendance({ held: 20, attended: 15 }, 20, 20)).toBe(87.5);
  });
});

describe("grades", () => {
  it("weights by credits", () => {
    expect(weightedGpa([{ credits: 4, gradePoints: 10 }, { credits: 2, gradePoints: 7 }])).toBe(9);
  });
  it("finds the SGPA needed for a target CGPA", () => {
    expect(requiredSgpa({ credits: 100, cgpa: 8 }, 25, 8.2)).toBe(9);
    expect(requiredSgpa({ credits: 100, cgpa: 6 }, 20, 9)).toBeNull();
  });
});

describe("time", () => {
  it("uses IST for campus date and time", () => {
    const at = new Date("2026-10-20T20:00:00Z"); // 01:30 IST next day
    expect(campusDate(at)).toBe("2026-10-21");
    expect(campusTime(at)).toBe("01:30:00");
  });
  it("computes ISO weekday", () => {
    expect(isoWeekday("2026-10-21")).toBe(3); // Wednesday
    expect(isoWeekday("2026-10-25")).toBe(7); // Sunday
  });
});

describe("timetable", () => {
  const slots = [
    { id: "s1", offeringId: "o1", kind: "lecture" as const, dayOfWeek: 3, startTime: "09:00:00", endTime: "09:50:00", roomId: "r1", validFrom: "2026-07-20", validTo: "2026-11-30" },
    { id: "s2", offeringId: "o2", kind: "lab" as const, dayOfWeek: 3, startTime: "14:00:00", endTime: "16:00:00", roomId: "r2", validFrom: "2026-07-20", validTo: "2026-11-30" },
    { id: "s3", offeringId: "o3", kind: "lecture" as const, dayOfWeek: 4, startTime: "10:00:00", endTime: "10:50:00", roomId: "r1", validFrom: "2026-07-20", validTo: "2026-11-30" },
  ];
  it("expands a day and applies exceptions", () => {
    const out = classesOn("2026-10-21", slots, [
      { id: "e1", slotId: "s1", offeringId: "o1", date: "2026-10-21", kind: "room_change", newStartTime: null, newEndTime: null, newRoomId: "r9", note: "Projector broken" },
      { id: "e2", slotId: null, offeringId: "o3", date: "2026-10-21", kind: "extra", newStartTime: "11:00:00", newEndTime: "11:50:00", newRoomId: "r1", note: null },
    ]);
    expect(out.map((c) => [c.offeringId, c.status, c.roomId])).toEqual([
      ["o1", "room_changed", "r9"],
      ["o3", "extra", "r1"],
      ["o2", "scheduled", "r2"],
    ]);
    const { current, next } = currentOrNext(out, "11:15:00");
    expect(current?.offeringId).toBe("o3");
    expect(next?.offeringId).toBe("o2");
  });
  it("detects clashes", () => {
    expect(slotsClash({ dayOfWeek: 1, startTime: "09:00", endTime: "10:00" }, { dayOfWeek: 1, startTime: "09:30", endTime: "10:30" })).toBe(true);
    expect(slotsClash({ dayOfWeek: 1, startTime: "09:00", endTime: "10:00" }, { dayOfWeek: 1, startTime: "10:00", endTime: "11:00" })).toBe(false);
  });
});

describe("eligibility", () => {
  const rules = { minCgpa: 7, maxActiveBacklogs: 0, departmentIds: ["cse"], programIds: [], graduationYears: [2027], blockIfOfferAboveLpa: 10 };
  it("passes an eligible student", () => {
    expect(checkEligibility(rules, { cgpa: 8.1, activeBacklogs: 0, departmentId: "cse", programId: "p", graduationYear: 2027, bestOfferLpa: null }).eligible).toBe(true);
  });
  it("lists every failed rule", () => {
    const r = checkEligibility(rules, { cgpa: 6.5, activeBacklogs: 1, departmentId: "me", programId: "p", graduationYear: 2028, bestOfferLpa: 12 });
    expect(r.eligible).toBe(false);
    expect(r.reasons).toHaveLength(5);
  });
});

describe("roles and audiences", () => {
  const g = (role: RoleGrant["role"], scopeType: RoleGrant["scopeType"] = "institute", scopeId: string | null = null): RoleGrant => ({ role, scopeType, scopeId, scopeKey: null });
  it("scopes grants", () => {
    const actor = { roles: [g("dept_admin", "department", "cse")] };
    expect(hasRole(actor, "dept_admin", { type: "department", id: "cse" })).toBe(true);
    expect(hasRole(actor, "dept_admin", { type: "department", id: "ece" })).toBe(false);
    expect(hasRole({ roles: [g("super_admin")] }, "club_coordinator", { type: "club", id: "x" })).toBe(true);
  });
  it("matches notice audiences", () => {
    const m = { departmentId: "cse", programId: "p", batchId: "b", sectionId: "s", hostel: "H4", roles: [g("student")], clubIds: ["c1"] };
    expect(audienceIncludes([], m)).toBe(true);
    expect(audienceIncludes([{ scopeType: "club", scopeId: "c1", scopeKey: null }], m)).toBe(true);
    expect(audienceIncludes([{ scopeType: "department", scopeId: "ece", scopeKey: null }], m)).toBe(false);
    expect(audienceIncludes([{ scopeType: "hostel", scopeId: null, scopeKey: "H4" }], m)).toBe(true);
    expect(audienceIncludes([{ scopeType: "role", scopeId: null, scopeKey: "faculty" }], m)).toBe(false);
  });
  it("routes approval chains", () => {
    const chain = [{ role: "faculty" as const, scope: "own_department" as const }, { role: "dept_admin" as const, scope: "own_department" as const }];
    expect(canDecideStep({ roles: [g("faculty", "department", "cse")] }, chain, 0, "cse")).toBe(true);
    expect(canDecideStep({ roles: [g("faculty", "department", "ece")] }, chain, 0, "cse")).toBe(false);
    expect(afterDecision(chain, 0, "approved", true)).toEqual({ status: "in_review", currentStep: 1, issueDocument: false });
    expect(afterDecision(chain, 1, "approved", true)).toEqual({ status: "approved", currentStep: 1, issueDocument: true });
  });
});

describe("text", () => {
  it("canonicalises JSON", () => {
    expect(canonicalJson({ b: 1, a: { d: [2, { z: 1, y: 2 }], c: undefined } })).toBe('{"a":{"d":[2,{"y":2,"z":1}]},"b":1}');
  });
  it("chunks long text with overlap", () => {
    const text = Array.from({ length: 20 }, (_, i) => `Paragraph ${i} ` + "x".repeat(150)).join("\n\n");
    const chunks = chunkText(text, 600, 100);
    expect(chunks.length).toBeGreaterThan(3);
    for (const c of chunks) expect(c.length).toBeLessThanOrEqual(600);
  });
});
