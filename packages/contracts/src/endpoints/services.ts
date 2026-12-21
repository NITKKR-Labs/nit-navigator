import { z } from "zod";
import { endpoint, noInput } from "../define";
import {
  applicationStatusEnum,
  complaintCategoryEnum,
  driveKindEnum,
  driveStatusEnum,
  facultyStatusEnum,
  id,
  isoDate,
  isoDateTime,
  mealEnum,
  nonEmpty,
  qBool,
  qInt,
  roleEnum,
  roundKindEnum,
  type Ok,
} from "../common";
import type {
  AiSourceView,
  ApplicationView,
  ChatReply,
  CompanyView,
  ComplaintView,
  ConversationView,
  DocumentView,
  DriveView,
  ExperienceView,
  FacultyView,
  GrievanceView,
  MealView,
  PlacementStats,
  RequestTypeView,
  RequestView,
} from "../models";

const rulesInput = z.object({
  minCgpa: z.number().min(0).max(10).nullable(),
  maxActiveBacklogs: z.number().int().min(0).nullable(),
  departmentIds: z.array(id).default([]),
  programIds: z.array(id).default([]),
  graduationYears: z.array(z.number().int()).default([]),
  blockIfOfferAboveLpa: z.number().min(0).nullable().default(null),
});

const driveInput = z.object({
  companyId: id,
  title: nonEmpty.max(120),
  kind: driveKindEnum,
  description: z.string().max(20000).default(""),
  ctcLpa: z.number().min(0).max(500).nullable().optional(),
  stipendMonthly: z.number().int().min(0).nullable().optional(),
  location: z.string().max(120).nullable().optional(),
  status: driveStatusEnum.default("draft"),
  applyBy: isoDateTime,
  jdFileId: id.nullable().optional(),
});

export const placement = {
  drives: endpoint<DriveView[]>()({
    method: "GET",
    path: "/drives",
    input: z.object({ status: driveStatusEnum.optional(), kind: driveKindEnum.optional(), eligibleOnly: qBool.optional() }),
  }),
  drive: endpoint<DriveView>()({ method: "GET", path: "/drives/:id", input: z.object({ id }) }),
  apply: endpoint<DriveView>()({
    method: "POST",
    path: "/drives/:id/apply",
    input: z.object({ id, resumeFileId: id.nullable().optional(), note: z.string().max(1000).nullable().optional() }),
  }),
  withdraw: endpoint<DriveView>()({ method: "POST", path: "/drives/:id/withdraw", input: z.object({ id }) }),
  myApplications: endpoint<ApplicationView[]>()({ method: "GET", path: "/applications/mine", input: noInput }),
  stats: endpoint<PlacementStats>()({ method: "GET", path: "/placement/stats", input: z.object({ season: z.string().optional() }) }),

  companies: endpoint<CompanyView[]>()({ method: "GET", path: "/companies", input: z.object({ q: z.string().max(60).optional() }) }),
  createCompany: endpoint<CompanyView>()({
    method: "POST",
    path: "/companies",
    input: z.object({
      name: nonEmpty.max(120),
      website: z.string().url().nullable().optional(),
      sector: z.string().max(60).nullable().optional(),
      description: z.string().max(4000).nullable().optional(),
      logoFileId: id.nullable().optional(),
    }),
  }),
  createDrive: endpoint<DriveView>()({ method: "POST", path: "/drives", input: driveInput.extend({ rules: rulesInput.optional() }) }),
  updateDrive: endpoint<DriveView>()({ method: "PATCH", path: "/drives/:id", input: driveInput.partial().extend({ id }) }),
  setRules: endpoint<DriveView>()({ method: "PUT", path: "/drives/:id/rules", input: rulesInput.extend({ id }) }),
  addRound: endpoint<DriveView>()({
    method: "POST",
    path: "/drives/:id/rounds",
    input: z.object({
      id,
      name: nonEmpty.max(80),
      kind: roundKindEnum,
      scheduledAt: isoDateTime.nullable().optional(),
      venue: z.string().max(120).nullable().optional(),
      notes: z.string().max(2000).nullable().optional(),
    }),
  }),
  applications: endpoint<ApplicationView[]>()({
    method: "GET",
    path: "/drives/:id/applications",
    input: z.object({ id, status: applicationStatusEnum.optional() }),
  }),
  /** Bulk status change; notifies each student. "selected" also records an offer at the drive CTC. */
  setApplicationStatus: endpoint<{ updated: number }>()({
    method: "POST",
    path: "/drives/:id/applications/status",
    input: z.object({ id, applicationIds: z.array(id).min(1).max(1000), status: applicationStatusEnum }),
  }),

  experiences: endpoint<ExperienceView[]>()({
    method: "GET",
    path: "/experiences",
    input: z.object({ companyId: id.optional(), q: z.string().trim().max(80).optional(), limit: qInt.min(1).max(100).default(40) }),
  }),
  experience: endpoint<ExperienceView>()({ method: "GET", path: "/experiences/:id", input: z.object({ id }) }),
  shareExperience: endpoint<ExperienceView>()({
    method: "POST",
    path: "/experiences",
    input: z.object({
      companyId: id,
      driveId: id.nullable().optional(),
      year: z.number().int().min(2000).max(2100),
      role: nonEmpty.max(120),
      verdict: z.enum(["selected", "rejected", "pending"]),
      body: nonEmpty.max(20000),
      rounds: z.array(z.object({ name: nonEmpty.max(80), details: z.string().max(5000) })).max(10).default([]),
      isAnonymous: z.boolean().default(false),
    }),
  }),
  deleteExperience: endpoint<Ok>()({ method: "DELETE", path: "/experiences/:id", input: z.object({ id }) }),
};

export const requests = {
  types: endpoint<RequestTypeView[]>()({ method: "GET", path: "/request-types", input: noInput }),
  createType: endpoint<RequestTypeView>()({
    method: "POST",
    path: "/request-types",
    input: z.object({
      code: z.string().regex(/^[a-z0-9_]{2,40}$/),
      name: nonEmpty.max(100),
      description: z.string().max(2000).nullable().optional(),
      fields: z
        .array(
          z.object({
            id: z.string().regex(/^[a-z0-9_]{1,40}$/),
            label: nonEmpty.max(120),
            type: z.enum(["text", "long", "choice", "number", "date"]),
            options: z.array(nonEmpty).max(20).optional(),
            required: z.boolean().default(true),
          }),
        )
        .max(20)
        .default([]),
      approvalChain: z.array(z.object({ role: roleEnum, scope: z.enum(["institute", "own_department"]) })).min(1).max(5),
      template: z.enum(["bonafide", "noc", "character", "generic"]).nullable().optional(),
      slaDays: z.number().int().min(1).max(60).default(3),
    }),
  }),
  updateType: endpoint<RequestTypeView>()({
    method: "PATCH",
    path: "/request-types/:id",
    input: z.object({ id, active: z.boolean().optional(), name: nonEmpty.max(100).optional(), description: z.string().max(2000).nullable().optional(), slaDays: z.number().int().min(1).max(60).optional() }),
  }),
  create: endpoint<RequestView>()({
    method: "POST",
    path: "/requests",
    input: z.object({ typeId: id, data: z.record(z.string(), z.union([z.string().max(2000), z.number()])) }),
  }),
  mine: endpoint<RequestView[]>()({ method: "GET", path: "/requests/mine", input: noInput }),
  get: endpoint<RequestView>()({ method: "GET", path: "/requests/:id", input: z.object({ id }) }),
  cancel: endpoint<RequestView>()({ method: "POST", path: "/requests/:id/cancel", input: z.object({ id }) }),
  /** Staff: requests whose current step this user can decide. */
  queue: endpoint<RequestView[]>()({
    method: "GET",
    path: "/requests/queue",
    input: z.object({ includeDecided: qBool.optional() }),
  }),
  decide: endpoint<RequestView>()({
    method: "POST",
    path: "/requests/:id/decide",
    input: z.object({ id, decision: z.enum(["approved", "rejected"]), comment: z.string().max(1000).nullable().optional() }),
  }),
  documents: endpoint<DocumentView[]>()({ method: "GET", path: "/documents/mine", input: noInput }),
  documentUrl: endpoint<{ url: string; expiresAt: string | null }>()({ method: "GET", path: "/documents/:id/url", input: z.object({ id }) }),
};

export const hostel = {
  menu: endpoint<MealView[]>()({
    method: "GET",
    path: "/mess/menu",
    input: z.object({ hostel: z.string().max(40).optional(), date: isoDate.optional(), days: qInt.min(1).max(14).default(1) }),
  }),
  setMenu: endpoint<{ saved: number }>()({
    method: "PUT",
    path: "/mess/menu",
    input: z.object({
      hostel: nonEmpty.max(40),
      entries: z.array(z.object({ date: isoDate, meal: mealEnum, items: z.array(nonEmpty.max(60)).min(1).max(20) })).min(1).max(120),
    }),
  }),
  rate: endpoint<MealView>()({
    method: "POST",
    path: "/mess/menu/:id/rate",
    input: z.object({ id, rating: z.number().int().min(1).max(5), comment: z.string().max(300).nullable().optional() }),
  }),
  hostels: endpoint<string[]>()({ method: "GET", path: "/hostels", input: noInput }),
  myComplaints: endpoint<ComplaintView[]>()({ method: "GET", path: "/complaints/mine", input: noInput }),
  fileComplaint: endpoint<ComplaintView>()({
    method: "POST",
    path: "/complaints",
    input: z.object({ category: complaintCategoryEnum, description: nonEmpty.max(2000), room: z.string().max(20).optional(), hostel: z.string().max(40).optional() }),
  }),
  complaints: endpoint<ComplaintView[]>()({
    method: "GET",
    path: "/complaints",
    input: z.object({ hostel: z.string().max(40).optional(), status: z.enum(["open", "in_progress", "resolved"]).optional() }),
  }),
  updateComplaint: endpoint<ComplaintView>()({
    method: "PATCH",
    path: "/complaints/:id",
    input: z.object({
      id,
      status: z.enum(["open", "in_progress", "resolved"]).optional(),
      assignedTo: z.string().max(80).nullable().optional(),
      resolutionNote: z.string().max(1000).nullable().optional(),
    }),
  }),
};

export const grievances = {
  file: endpoint<{ trackingCode: string }>()({
    method: "POST",
    path: "/grievances",
    input: z.object({
      category: z.enum(["academic", "administration", "hostel", "harassment", "infrastructure", "other"]),
      departmentId: id.nullable().optional(),
      subject: nonEmpty.max(140),
      body: nonEmpty.max(5000),
      isAnonymous: z.boolean().default(true),
    }),
  }),
  track: endpoint<GrievanceView>()({ method: "GET", path: "/grievances/track/:code", input: z.object({ code: nonEmpty.max(20) }) }),
  mine: endpoint<GrievanceView[]>()({ method: "GET", path: "/grievances/mine", input: noInput }),
  list: endpoint<GrievanceView[]>()({
    method: "GET",
    path: "/grievances",
    input: z.object({ status: z.enum(["open", "in_review", "responded", "closed"]).optional() }),
  }),
  respond: endpoint<GrievanceView>()({
    method: "POST",
    path: "/grievances/:id/respond",
    input: z.object({ id, response: z.string().max(5000).optional(), status: z.enum(["open", "in_review", "responded", "closed"]) }),
  }),
};

export const faculty = {
  list: endpoint<FacultyView[]>()({
    method: "GET",
    path: "/faculty",
    input: z.object({ q: z.string().trim().max(60).optional(), departmentId: id.optional() }),
  }),
  myStatus: endpoint<FacultyView>()({ method: "GET", path: "/faculty/status", input: noInput }),
  setStatus: endpoint<FacultyView>()({
    method: "PUT",
    path: "/faculty/status",
    input: z.object({
      status: facultyStatusEnum,
      note: z.string().max(140).nullable().optional(),
      cabin: z.string().max(40).nullable().optional(),
      officeHours: z.string().max(140).nullable().optional(),
      until: isoDateTime.nullable().optional(),
    }),
  }),
};

export const ai = {
  chat: endpoint<ChatReply>()({
    method: "POST",
    path: "/ai/chat",
    input: z.object({ conversationId: id.nullable().optional(), mode: z.enum(["academic", "placement"]).default("academic"), message: nonEmpty.max(4000) }),
  }),
  conversations: endpoint<ConversationView[]>()({ method: "GET", path: "/ai/conversations", input: noInput }),
  conversation: endpoint<ConversationView>()({ method: "GET", path: "/ai/conversations/:id", input: z.object({ id }) }),
  deleteConversation: endpoint<Ok>()({ method: "DELETE", path: "/ai/conversations/:id", input: z.object({ id }) }),
  sources: endpoint<AiSourceView[]>()({ method: "GET", path: "/ai/sources", input: noInput }),
  addSource: endpoint<AiSourceView>()({
    method: "POST",
    path: "/ai/sources",
    input: z
      .object({
        title: nonEmpty.max(200),
        kind: z.enum(["policy", "manual", "file"]).default("manual"),
        text: z.string().max(200_000).optional(),
        fileId: id.optional(),
        url: z.string().url().nullable().optional(),
        audience: z
          .array(z.object({ scopeType: z.string(), scopeId: id.nullable().optional(), scopeKey: z.string().nullable().optional() }))
          .default([]),
      })
      .refine((v) => v.text || v.fileId, { message: "Provide text or a file" }),
  }),
  reindex: endpoint<Ok>()({ method: "POST", path: "/ai/sources/:id/reindex", input: z.object({ id }) }),
  deleteSource: endpoint<Ok>()({ method: "DELETE", path: "/ai/sources/:id", input: z.object({ id }) }),
  status: endpoint<{ llm: boolean; embeddings: boolean; model: string | null; remainingToday: number }>()({
    method: "GET",
    path: "/ai/status",
    input: noInput,
  }),
};
