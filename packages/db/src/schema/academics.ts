import {
  boolean,
  date,
  index,
  integer,
  numeric,
  pgTable,
  primaryKey,
  smallint,
  text,
  time,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import {
  assessmentKindEnum,
  attendanceMethodEnum,
  attendanceStatusEnum,
  exceptionKindEnum,
  materialKindEnum,
  slotKindEnum,
  termEnum,
} from "./enums";
import { departments, rooms, sections } from "./org";
import { users } from "./identity";
import { files } from "./files";

export const courses = pgTable("courses", {
  id: uuid().primaryKey().defaultRandom(),
  departmentId: uuid()
    .notNull()
    .references(() => departments.id),
  code: text().notNull().unique(),
  name: text().notNull(),
  credits: numeric({ precision: 3, scale: 1, mode: "number" }).notNull(),
  ltp: text(), // e.g. "3-1-0"
  description: text(),
});

export const courseOfferings = pgTable(
  "course_offerings",
  {
    id: uuid().primaryKey().defaultRandom(),
    courseId: uuid()
      .notNull()
      .references(() => courses.id),
    sectionId: uuid()
      .notNull()
      .references(() => sections.id),
    semester: smallint().notNull(),
    academicYear: text().notNull(), // "2026-27"
    term: termEnum().notNull(),
    minAttendancePct: smallint().notNull().default(75),
    isActive: boolean().notNull().default(true),
  },
  (t) => [
    uniqueIndex("offerings_unique_idx").on(t.courseId, t.sectionId, t.academicYear, t.term),
    index("offerings_section_idx").on(t.sectionId),
  ],
);

export const enrollments = pgTable(
  "enrollments",
  {
    offeringId: uuid()
      .notNull()
      .references(() => courseOfferings.id, { onDelete: "cascade" }),
    studentId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    enrolledAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.offeringId, t.studentId] }), index("enrollments_student_idx").on(t.studentId)],
);

export const teachingAssignments = pgTable(
  "teaching_assignments",
  {
    offeringId: uuid()
      .notNull()
      .references(() => courseOfferings.id, { onDelete: "cascade" }),
    facultyId: uuid()
      .notNull()
      .references(() => users.id),
    role: text().notNull().default("instructor"),
  },
  (t) => [primaryKey({ columns: [t.offeringId, t.facultyId] }), index("teaching_faculty_idx").on(t.facultyId)],
);

export const timetableSlots = pgTable(
  "timetable_slots",
  {
    id: uuid().primaryKey().defaultRandom(),
    offeringId: uuid()
      .notNull()
      .references(() => courseOfferings.id, { onDelete: "cascade" }),
    kind: slotKindEnum().notNull().default("lecture"),
    /** ISO weekday: 1 = Monday … 7 = Sunday */
    dayOfWeek: smallint().notNull(),
    startTime: time().notNull(),
    endTime: time().notNull(),
    roomId: uuid().references(() => rooms.id),
    validFrom: date().notNull(),
    validTo: date().notNull(),
  },
  (t) => [index("slots_offering_idx").on(t.offeringId), index("slots_day_idx").on(t.dayOfWeek)],
);

export const timetableExceptions = pgTable(
  "timetable_exceptions",
  {
    id: uuid().primaryKey().defaultRandom(),
    /** Null for an extra class that has no base slot. */
    slotId: uuid().references(() => timetableSlots.id, { onDelete: "cascade" }),
    offeringId: uuid()
      .notNull()
      .references(() => courseOfferings.id, { onDelete: "cascade" }),
    date: date().notNull(),
    kind: exceptionKindEnum().notNull(),
    newStartTime: time(),
    newEndTime: time(),
    newRoomId: uuid().references(() => rooms.id),
    note: text(),
    createdBy: uuid().references(() => users.id),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("exceptions_date_idx").on(t.date), index("exceptions_offering_idx").on(t.offeringId)],
);

export const attendanceSessions = pgTable(
  "attendance_sessions",
  {
    id: uuid().primaryKey().defaultRandom(),
    offeringId: uuid()
      .notNull()
      .references(() => courseOfferings.id, { onDelete: "cascade" }),
    slotId: uuid().references(() => timetableSlots.id, { onDelete: "set null" }),
    date: date().notNull(),
    startTime: time().notNull(),
    takenBy: uuid()
      .notNull()
      .references(() => users.id),
    method: attendanceMethodEnum().notNull().default("manual"),
    qrSecret: text(),
    qrExpiresAt: timestamp({ withTimezone: true }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("attendance_sessions_unique_idx").on(t.offeringId, t.date, t.startTime),
    index("attendance_sessions_offering_idx").on(t.offeringId),
  ],
);

export const attendanceRecords = pgTable(
  "attendance_records",
  {
    sessionId: uuid()
      .notNull()
      .references(() => attendanceSessions.id, { onDelete: "cascade" }),
    studentId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    status: attendanceStatusEnum().notNull(),
    markedBy: uuid().references(() => users.id),
    markedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.sessionId, t.studentId] }),
    index("attendance_records_student_idx").on(t.studentId),
  ],
);

export const assessments = pgTable(
  "assessments",
  {
    id: uuid().primaryKey().defaultRandom(),
    offeringId: uuid()
      .notNull()
      .references(() => courseOfferings.id, { onDelete: "cascade" }),
    name: text().notNull(),
    kind: assessmentKindEnum().notNull(),
    maxMarks: numeric({ precision: 6, scale: 2, mode: "number" }).notNull(),
    weightPct: numeric({ precision: 5, scale: 2, mode: "number" }),
    dueAt: timestamp({ withTimezone: true }),
    description: text(),
    attachmentFileId: uuid().references(() => files.id),
    published: boolean().notNull().default(false),
    createdBy: uuid()
      .notNull()
      .references(() => users.id),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("assessments_offering_idx").on(t.offeringId)],
);

/** Marks are append-only: a correction inserts version n+1 and stamps supersededAt on version n. */
export const marks = pgTable(
  "marks",
  {
    id: uuid().primaryKey().defaultRandom(),
    assessmentId: uuid()
      .notNull()
      .references(() => assessments.id, { onDelete: "cascade" }),
    studentId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    marks: numeric({ precision: 6, scale: 2, mode: "number" }),
    absent: boolean().notNull().default(false),
    remarks: text(),
    version: integer().notNull().default(1),
    enteredBy: uuid()
      .notNull()
      .references(() => users.id),
    enteredAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    supersededAt: timestamp({ withTimezone: true }),
  },
  (t) => [
    uniqueIndex("marks_version_idx").on(t.assessmentId, t.studentId, t.version),
    index("marks_student_idx").on(t.studentId),
  ],
);

export const gradePublications = pgTable(
  "grade_publications",
  {
    id: uuid().primaryKey().defaultRandom(),
    offeringId: uuid()
      .notNull()
      .references(() => courseOfferings.id, { onDelete: "cascade" }),
    studentId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    grade: text().notNull(),
    gradePoints: numeric({ precision: 4, scale: 2, mode: "number" }).notNull(),
    version: integer().notNull().default(1),
    publishedBy: uuid()
      .notNull()
      .references(() => users.id),
    publishedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    supersededAt: timestamp({ withTimezone: true }),
  },
  (t) => [
    uniqueIndex("grades_version_idx").on(t.offeringId, t.studentId, t.version),
    index("grades_student_idx").on(t.studentId),
  ],
);

/** CGPA and backlogs, either computed from published grades or imported from the institute ERP. */
export const academicRecords = pgTable("academic_records", {
  studentId: uuid()
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  cgpa: numeric({ precision: 4, scale: 2, mode: "number" }),
  activeBacklogs: integer().notNull().default(0),
  creditsEarned: numeric({ precision: 6, scale: 1, mode: "number" }).notNull().default(0),
  source: text().notNull().default("computed"),
  updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
});

export const courseMaterials = pgTable(
  "course_materials",
  {
    id: uuid().primaryKey().defaultRandom(),
    courseId: uuid()
      .notNull()
      .references(() => courses.id, { onDelete: "cascade" }),
    offeringId: uuid().references(() => courseOfferings.id, { onDelete: "set null" }),
    kind: materialKindEnum().notNull(),
    title: text().notNull(),
    description: text(),
    fileId: uuid().references(() => files.id),
    url: text(),
    year: smallint(),
    isOfficial: boolean().notNull().default(false),
    score: integer().notNull().default(0),
    uploadedBy: uuid()
      .notNull()
      .references(() => users.id),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("materials_course_idx").on(t.courseId, t.kind)],
);

export const materialVotes = pgTable(
  "material_votes",
  {
    materialId: uuid()
      .notNull()
      .references(() => courseMaterials.id, { onDelete: "cascade" }),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    value: smallint().notNull(),
  },
  (t) => [primaryKey({ columns: [t.materialId, t.userId] })],
);

export const examSeatings = pgTable(
  "exam_seatings",
  {
    id: uuid().primaryKey().defaultRandom(),
    examName: text().notNull(),
    offeringId: uuid().references(() => courseOfferings.id, { onDelete: "set null" }),
    studentId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    date: date().notNull(),
    startTime: time().notNull(),
    endTime: time().notNull(),
    roomId: uuid()
      .notNull()
      .references(() => rooms.id),
    seat: text().notNull(),
  },
  (t) => [index("seatings_student_idx").on(t.studentId, t.date)],
);
