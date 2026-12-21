import { pgEnum } from "drizzle-orm/pg-core";

export const roleEnum = pgEnum("role", [
  "super_admin",
  "dept_admin",
  "faculty",
  "placement_coordinator",
  "club_coordinator",
  "class_rep",
  "hostel_warden",
  "student",
]);

export const scopeTypeEnum = pgEnum("scope_type", [
  "institute",
  "department",
  "program",
  "batch",
  "section",
  "club",
  "placement",
  "hostel",
]);

export const userStatusEnum = pgEnum("user_status", ["active", "disabled"]);

export const facultyStatusEnum = pgEnum("faculty_status_kind", [
  "in_cabin",
  "in_class",
  "in_meeting",
  "away",
  "on_leave",
]);

export const degreeEnum = pgEnum("degree", ["btech", "mtech", "mca", "mba", "msc", "phd"]);
export const termEnum = pgEnum("term", ["odd", "even", "summer"]);
export const roomKindEnum = pgEnum("room_kind", [
  "classroom",
  "lab",
  "hall",
  "office",
  "library",
  "hostel",
  "other",
]);
export const buildingCategoryEnum = pgEnum("building_category", [
  "academic",
  "admin",
  "hostel",
  "food",
  "sports",
  "library",
  "medical",
  "other",
]);

export const slotKindEnum = pgEnum("slot_kind", ["lecture", "lab", "tutorial"]);
export const exceptionKindEnum = pgEnum("exception_kind", [
  "cancelled",
  "rescheduled",
  "room_change",
  "extra",
]);

export const attendanceMethodEnum = pgEnum("attendance_method", ["manual", "qr"]);
export const attendanceStatusEnum = pgEnum("attendance_status", [
  "present",
  "absent",
  "late",
  "excused",
]);

export const assessmentKindEnum = pgEnum("assessment_kind", [
  "quiz",
  "midsem",
  "endsem",
  "assignment",
  "lab",
  "project",
  "other",
]);

export const materialKindEnum = pgEnum("material_kind", [
  "note",
  "slides",
  "pyq",
  "lab",
  "reference",
  "syllabus",
]);

export const issuerTypeEnum = pgEnum("issuer_type", [
  "institute",
  "department",
  "office",
  "club",
  "placement",
  "hostel",
]);

export const noticeCategoryEnum = pgEnum("notice_category", [
  "academic",
  "exam",
  "placement",
  "club",
  "hostel",
  "general",
  "urgent",
]);

export const audienceScopeEnum = pgEnum("audience_scope", [
  "institute",
  "department",
  "program",
  "batch",
  "section",
  "club",
  "hostel",
  "role",
]);

export const eventCategoryEnum = pgEnum("event_category", [
  "academic",
  "cultural",
  "technical",
  "sports",
  "placement",
  "club",
  "workshop",
  "other",
]);
export const eventStatusEnum = pgEnum("event_status", ["draft", "published", "cancelled"]);
export const rsvpStatusEnum = pgEnum("rsvp_status", ["going", "interested", "not_going"]);

export const clubRoleEnum = pgEnum("club_role", ["member", "core", "coordinator"]);
export const formResponseStatusEnum = pgEnum("form_response_status", [
  "submitted",
  "shortlisted",
  "selected",
  "rejected",
]);

export const channelKindEnum = pgEnum("channel_kind", [
  "institute",
  "department",
  "batch",
  "section",
  "hostel",
  "club",
  "course",
  "custom",
  "dm",
]);
export const channelMemberRoleEnum = pgEnum("channel_member_role", ["member", "moderator"]);

export const reportTargetEnum = pgEnum("report_target", ["message", "listing", "user", "experience"]);
export const reportStatusEnum = pgEnum("report_status", ["open", "actioned", "dismissed"]);

export const listingKindEnum = pgEnum("listing_kind", ["sell", "buy", "lost", "found", "ride"]);
export const listingStatusEnum = pgEnum("listing_status", ["open", "closed"]);

export const driveKindEnum = pgEnum("drive_kind", ["internship", "fte", "intern_ppo"]);
export const driveStatusEnum = pgEnum("drive_status", [
  "draft",
  "open",
  "closed",
  "shortlisting",
  "interviewing",
  "completed",
]);
export const applicationStatusEnum = pgEnum("application_status", [
  "applied",
  "shortlisted",
  "rejected",
  "selected",
  "withdrawn",
]);
export const roundKindEnum = pgEnum("round_kind", ["oa", "interview", "gd", "hr", "other"]);
export const verdictEnum = pgEnum("verdict", ["selected", "rejected", "pending"]);

export const requestStatusEnum = pgEnum("request_status", [
  "submitted",
  "in_review",
  "approved",
  "rejected",
  "issued",
  "cancelled",
]);
export const decisionEnum = pgEnum("decision", ["approved", "rejected"]);

export const fileVisibilityEnum = pgEnum("file_visibility", ["private", "public"]);
export const fileStatusEnum = pgEnum("file_status", ["pending", "ready"]);

export const aiSourceKindEnum = pgEnum("ai_source_kind", [
  "notice",
  "material",
  "file",
  "policy",
  "experience",
  "drive",
  "manual",
]);
export const aiSourceStatusEnum = pgEnum("ai_source_status", ["pending", "indexed", "failed"]);
export const aiModeEnum = pgEnum("ai_mode", ["academic", "placement"]);

export const jobStatusEnum = pgEnum("job_status", ["pending", "running", "done", "failed"]);

export const mealEnum = pgEnum("meal", ["breakfast", "lunch", "snacks", "dinner"]);
export const complaintCategoryEnum = pgEnum("complaint_category", [
  "electrical",
  "plumbing",
  "carpentry",
  "cleaning",
  "internet",
  "mess",
  "other",
]);
export const complaintStatusEnum = pgEnum("complaint_status", ["open", "in_progress", "resolved"]);
export const grievanceStatusEnum = pgEnum("grievance_status", ["open", "in_review", "responded", "closed"]);
