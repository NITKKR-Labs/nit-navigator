import { z } from "zod";

export const id = z.string().uuid();
export const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Expected YYYY-MM-DD");
export const clock = z
  .string()
  .regex(/^\d{2}:\d{2}(:\d{2})?$/, "Expected HH:MM")
  .transform((t) => (t.length === 5 ? `${t}:00` : t));
export const isoDateTime = z.string().datetime({ offset: true });
export const nonEmpty = z.string().trim().min(1);
/** Query strings arrive as text; coerce numbers and booleans. */
export const qInt = z.coerce.number().int();
export const qBool = z.union([z.boolean(), z.enum(["true", "false"]).transform((v) => v === "true")]);

export const pageInput = z.object({
  cursor: z.string().optional(),
  limit: qInt.min(1).max(100).default(30),
});

export type Page<T> = { items: T[]; nextCursor: string | null };
export type Ok = { ok: boolean };

export const roleEnum = z.enum([
  "super_admin",
  "dept_admin",
  "faculty",
  "placement_coordinator",
  "club_coordinator",
  "class_rep",
  "hostel_warden",
  "student",
]);
export const scopeTypeEnum = z.enum([
  "institute",
  "department",
  "program",
  "batch",
  "section",
  "club",
  "placement",
  "hostel",
]);
export const audienceScopeEnum = z.enum([
  "institute",
  "department",
  "program",
  "batch",
  "section",
  "club",
  "hostel",
  "role",
]);
export const issuerTypeEnum = z.enum(["institute", "department", "office", "club", "placement", "hostel"]);
export const noticeCategoryEnum = z.enum(["academic", "exam", "placement", "club", "hostel", "general", "urgent"]);
export const eventCategoryEnum = z.enum([
  "academic",
  "cultural",
  "technical",
  "sports",
  "placement",
  "club",
  "workshop",
  "other",
]);
export const attendanceStatusEnum = z.enum(["present", "absent", "late", "excused"]);
export const assessmentKindEnum = z.enum(["quiz", "midsem", "endsem", "assignment", "lab", "project", "other"]);
export const materialKindEnum = z.enum(["note", "slides", "pyq", "lab", "reference", "syllabus"]);
export const slotKindEnum = z.enum(["lecture", "lab", "tutorial"]);
export const exceptionKindEnum = z.enum(["cancelled", "rescheduled", "room_change", "extra"]);
export const listingKindEnum = z.enum(["sell", "buy", "lost", "found", "ride"]);
export const driveKindEnum = z.enum(["internship", "fte", "intern_ppo"]);
export const driveStatusEnum = z.enum(["draft", "open", "closed", "shortlisting", "interviewing", "completed"]);
export const applicationStatusEnum = z.enum(["applied", "shortlisted", "rejected", "selected", "withdrawn"]);
export const roundKindEnum = z.enum(["oa", "interview", "gd", "hr", "other"]);
export const facultyStatusEnum = z.enum(["in_cabin", "in_class", "in_meeting", "away", "on_leave"]);
export const complaintCategoryEnum = z.enum([
  "electrical",
  "plumbing",
  "carpentry",
  "cleaning",
  "internet",
  "mess",
  "other",
]);
export const mealEnum = z.enum(["breakfast", "lunch", "snacks", "dinner"]);
export const termEnum = z.enum(["odd", "even", "summer"]);
export const degreeEnum = z.enum(["btech", "mtech", "mca", "mba", "msc", "phd"]);
export const roomKindEnum = z.enum(["classroom", "lab", "hall", "office", "library", "hostel", "other"]);
export const buildingCategoryEnum = z.enum(["academic", "admin", "hostel", "food", "sports", "library", "medical", "other"]);

export type Role = z.infer<typeof roleEnum>;
export type ScopeType = z.infer<typeof scopeTypeEnum>;

/** Error body returned by every failing endpoint. */
export type ApiErrorBody = {
  error: {
    code: "bad_request" | "unauthorized" | "forbidden" | "not_found" | "conflict" | "rate_limited" | "internal";
    message: string;
    details?: unknown;
  };
};
