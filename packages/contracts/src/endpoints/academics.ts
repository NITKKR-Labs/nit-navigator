import { z } from "zod";
import { endpoint, noInput } from "../define";
import {
  assessmentKindEnum,
  attendanceStatusEnum,
  clock,
  id,
  isoDate,
  isoDateTime,
  materialKindEnum,
  nonEmpty,
  qInt,
  termEnum,
  type Ok,
} from "../common";
import type {
  AssessmentView,
  AttendanceSessionView,
  AttendanceStatsView,
  CourseCard,
  CourseView,
  GradesView,
  ImportResult,
  MarkEntryView,
  MaterialView,
  MyAttendance,
  OfferingAdminView,
  OfferingDetail,
  QrToken,
  RosterEntry,
  SeatingView,
} from "../models";

/** A student may be identified by id or roll number in bulk entry. */
const studentRef = z.union([z.object({ studentId: id }), z.object({ rollNo: nonEmpty })]);

export const courses = {
  /** Student: enrolled offerings. Faculty: offerings they teach. */
  mine: endpoint<CourseCard[]>()({ method: "GET", path: "/courses/mine", input: noInput }),
  search: endpoint<CourseView[]>()({
    method: "GET",
    path: "/courses",
    input: z.object({ q: z.string().trim().max(60).optional(), departmentId: id.optional(), limit: qInt.min(1).max(100).default(50) }),
  }),
  get: endpoint<CourseView>()({ method: "GET", path: "/courses/:id", input: z.object({ id }) }),
  create: endpoint<CourseView>()({
    method: "POST",
    path: "/courses",
    input: z.object({
      departmentId: id,
      code: nonEmpty.max(20),
      name: nonEmpty.max(120),
      credits: z.number().min(0).max(30),
      ltp: z.string().max(20).nullable().optional(),
      description: z.string().max(4000).nullable().optional(),
    }),
  }),
  update: endpoint<CourseView>()({
    method: "PATCH",
    path: "/courses/:id",
    input: z.object({
      id,
      name: nonEmpty.max(120).optional(),
      credits: z.number().min(0).max(30).optional(),
      ltp: z.string().max(20).nullable().optional(),
      description: z.string().max(4000).nullable().optional(),
    }),
  }),
  materials: endpoint<MaterialView[]>()({
    method: "GET",
    path: "/courses/:id/materials",
    input: z.object({ id, kind: materialKindEnum.optional() }),
  }),
  addMaterial: endpoint<MaterialView>()({
    method: "POST",
    path: "/courses/:id/materials",
    input: z
      .object({
        id,
        offeringId: id.nullable().optional(),
        kind: materialKindEnum,
        title: nonEmpty.max(160),
        description: z.string().max(2000).nullable().optional(),
        fileId: id.nullable().optional(),
        url: z.string().url().nullable().optional(),
        year: z.number().int().min(1990).max(2100).nullable().optional(),
      })
      .refine((v) => v.fileId || v.url, { message: "Attach a file or a link" }),
  }),
  voteMaterial: endpoint<{ score: number; myVote: number }>()({
    method: "POST",
    path: "/materials/:id/vote",
    input: z.object({ id, value: z.union([z.literal(1), z.literal(0), z.literal(-1)]) }),
  }),
  deleteMaterial: endpoint<Ok>()({ method: "DELETE", path: "/materials/:id", input: z.object({ id }) }),
};

export const offerings = {
  list: endpoint<OfferingAdminView[]>()({
    method: "GET",
    path: "/offerings",
    input: z.object({ sectionId: id.optional(), courseId: id.optional(), academicYear: z.string().optional(), term: termEnum.optional() }),
  }),
  get: endpoint<OfferingDetail>()({ method: "GET", path: "/offerings/:id", input: z.object({ id }) }),
  create: endpoint<OfferingAdminView>()({
    method: "POST",
    path: "/offerings",
    input: z.object({
      courseId: id,
      sectionId: id,
      semester: z.number().int().min(1).max(12),
      academicYear: z.string().regex(/^\d{4}-\d{2}$/),
      term: termEnum,
      minAttendancePct: z.number().int().min(0).max(100).default(75),
      enrollSection: z.boolean().default(true),
      facultyIds: z.array(id).default([]),
    }),
  }),
  update: endpoint<OfferingAdminView>()({
    method: "PATCH",
    path: "/offerings/:id",
    input: z.object({ id, minAttendancePct: z.number().int().min(0).max(100).optional(), isActive: z.boolean().optional() }),
  }),
  enroll: endpoint<{ enrolled: number }>()({
    method: "POST",
    path: "/offerings/:id/enroll",
    input: z.object({ id, studentIds: z.array(id).optional(), rollNos: z.array(nonEmpty).optional(), wholeSection: z.boolean().optional() }),
  }),
  unenroll: endpoint<Ok>()({ method: "POST", path: "/offerings/:id/unenroll", input: z.object({ id, studentId: id }) }),
  setFaculty: endpoint<OfferingAdminView>()({
    method: "PUT",
    path: "/offerings/:id/faculty",
    input: z.object({ id, facultyIds: z.array(id) }),
  }),
  roster: endpoint<RosterEntry[]>()({ method: "GET", path: "/offerings/:id/roster", input: z.object({ id }) }),
  createAssessment: endpoint<AssessmentView>()({
    method: "POST",
    path: "/offerings/:id/assessments",
    input: z.object({
      id,
      name: nonEmpty.max(120),
      kind: assessmentKindEnum,
      maxMarks: z.number().positive(),
      weightPct: z.number().min(0).max(100).nullable().optional(),
      dueAt: isoDateTime.nullable().optional(),
      description: z.string().max(4000).nullable().optional(),
      attachmentFileId: id.nullable().optional(),
      published: z.boolean().default(true),
    }),
  }),
  /** Publish final grades for the offering (versioned; republishing supersedes). */
  publishGrades: endpoint<ImportResult>()({
    method: "POST",
    path: "/offerings/:id/grades",
    input: z.object({ id, entries: z.array(z.intersection(studentRef, z.object({ grade: nonEmpty.max(3) }))).min(1).max(500) }),
  }),
};

export const assessments = {
  update: endpoint<AssessmentView>()({
    method: "PATCH",
    path: "/assessments/:id",
    input: z.object({
      id,
      name: nonEmpty.max(120).optional(),
      maxMarks: z.number().positive().optional(),
      weightPct: z.number().min(0).max(100).nullable().optional(),
      dueAt: isoDateTime.nullable().optional(),
      description: z.string().max(4000).nullable().optional(),
      published: z.boolean().optional(),
    }),
  }),
  delete: endpoint<Ok>()({ method: "DELETE", path: "/assessments/:id", input: z.object({ id }) }),
  marks: endpoint<MarkEntryView[]>()({ method: "GET", path: "/assessments/:id/marks", input: z.object({ id }) }),
  /** Enter or correct marks. Each change becomes a new version; history is kept. */
  enterMarks: endpoint<ImportResult>()({
    method: "POST",
    path: "/assessments/:id/marks",
    input: z.object({
      id,
      entries: z
        .array(
          z.intersection(
            studentRef,
            z.object({ marks: z.number().min(0).nullable(), absent: z.boolean().default(false), remarks: z.string().max(300).nullable().optional() }),
          ),
        )
        .min(1)
        .max(500),
    }),
  }),
};

export const grades = {
  mine: endpoint<GradesView>()({ method: "GET", path: "/grades/mine", input: noInput }),
};

export const attendance = {
  mine: endpoint<MyAttendance>()({ method: "GET", path: "/attendance/mine", input: noInput }),
  offeringHistory: endpoint<{ stats: AttendanceStatsView; history: { date: string; startTime: string; status: string }[] }>()({
    method: "GET",
    path: "/attendance/offerings/:id/mine",
    input: z.object({ id }),
  }),
  /** Faculty: open (or fetch the existing) session for a class. */
  openSession: endpoint<AttendanceSessionView>()({
    method: "POST",
    path: "/attendance/sessions",
    input: z.object({
      offeringId: id,
      date: isoDate,
      startTime: clock,
      slotId: id.nullable().optional(),
      method: z.enum(["manual", "qr"]).default("manual"),
    }),
  }),
  session: endpoint<AttendanceSessionView>()({ method: "GET", path: "/attendance/sessions/:id", input: z.object({ id }) }),
  saveRecords: endpoint<AttendanceSessionView>()({
    method: "PUT",
    path: "/attendance/sessions/:id/records",
    input: z.object({ id, records: z.array(z.object({ studentId: id, status: attendanceStatusEnum })).max(400) }),
  }),
  /** Faculty: rotating QR token, valid ~20s. Display it; students scan with the app. */
  qr: endpoint<QrToken>()({ method: "POST", path: "/attendance/sessions/:id/qr", input: z.object({ id }) }),
  /** Student: scan the classroom QR. */
  checkin: endpoint<{ ok: true; course: string; status: "present" }>()({
    method: "POST",
    path: "/attendance/checkin",
    input: z.object({ token: nonEmpty }),
  }),
  sessions: endpoint<{ id: string; date: string; startTime: string; present: number; total: number }[]>()({
    method: "GET",
    path: "/attendance/offerings/:id/sessions",
    input: z.object({ id }),
  }),
};

export const exams = {
  mySeating: endpoint<SeatingView[]>()({ method: "GET", path: "/exams/seating/mine", input: noInput }),
  /** CSV columns: exam_name,roll_no,course_code,date,start,end,room,seat */
  importSeating: endpoint<ImportResult>()({
    method: "POST",
    path: "/exams/seating/import",
    input: z.object({ csv: nonEmpty, dryRun: z.boolean().default(false) }),
  }),
};
