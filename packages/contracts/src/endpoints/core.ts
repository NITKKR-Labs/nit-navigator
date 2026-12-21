import { z } from "zod";
import { endpoint, noInput } from "../define";
import {
  audienceScopeEnum,
  buildingCategoryEnum,
  clock,
  degreeEnum,
  exceptionKindEnum,
  id,
  isoDate,
  isoDateTime,
  nonEmpty,
  pageInput,
  qInt,
  roleEnum,
  roomKindEnum,
  scopeTypeEnum,
  slotKindEnum,
  termEnum,
  type Ok,
  type Page,
} from "../common";
import type {
  AdminStats,
  AdminUserView,
  AuditEntry,
  AuthResult,
  BuildingView,
  ClassView,
  Dashboard,
  FileView,
  ImportResult,
  Me,
  NotificationView,
  OrgTree,
  Prefs,
  RoleGrantView,
  RoomView,
  SigningKeyView,
  SlotView,
  UploadTicket,
  UserMini,
} from "../models";

export const auth = {
  google: endpoint<AuthResult>()({
    method: "POST",
    path: "/auth/google",
    public: true,
    input: z.object({ idToken: nonEmpty, client: z.enum(["mobile", "admin", "web"]).default("mobile") }),
  }),
  dev: endpoint<AuthResult>()({
    method: "POST",
    path: "/auth/dev",
    public: true,
    input: z.object({ email: z.string().email(), client: z.enum(["mobile", "admin", "web"]).default("mobile") }),
  }),
  /** Seeded accounts available for dev login (only when DEV_LOGIN is on). */
  devAccounts: endpoint<{ email: string; name: string; label: string }[]>()({
    method: "GET",
    path: "/auth/dev/accounts",
    public: true,
    input: noInput,
  }),
  logout: endpoint<Ok>()({ method: "POST", path: "/auth/logout", input: noInput }),
};

export const me = {
  get: endpoint<Me>()({ method: "GET", path: "/me", input: noInput }),
  update: endpoint<Me>()({
    method: "PATCH",
    path: "/me",
    input: z.object({
      phone: z.string().trim().max(20).nullable().optional(),
      bio: z.string().trim().max(500).nullable().optional(),
      hostel: z.string().trim().max(40).nullable().optional(),
      hostelRoom: z.string().trim().max(20).nullable().optional(),
      avatarFileId: id.nullable().optional(),
    }),
  }),
  prefs: endpoint<Prefs>()({ method: "GET", path: "/me/prefs", input: noInput }),
  updatePrefs: endpoint<Prefs>()({
    method: "PUT",
    path: "/me/prefs",
    input: z.object({
      quietHoursStart: clock.nullable(),
      quietHoursEnd: clock.nullable(),
      mutedCategories: z.array(z.string()).max(20),
      language: z.enum(["en", "hi"]),
      classReminders: z.boolean(),
    }),
  }),
  registerPush: endpoint<Ok>()({
    method: "POST",
    path: "/me/push-tokens",
    input: z.object({ token: nonEmpty, platform: z.enum(["ios", "android", "web"]) }),
  }),
  unregisterPush: endpoint<Ok>()({ method: "POST", path: "/me/push-tokens/remove", input: z.object({ token: nonEmpty }) }),
};

export const dashboard = {
  get: endpoint<Dashboard>()({ method: "GET", path: "/dashboard", input: noInput }),
};

export const timetable = {
  day: endpoint<{ date: string; classes: ClassView[] }>()({
    method: "GET",
    path: "/timetable/day",
    input: z.object({ date: isoDate.optional() }),
  }),
  week: endpoint<{ start: string; days: { date: string; classes: ClassView[] }[] }>()({
    method: "GET",
    path: "/timetable/week",
    input: z.object({ start: isoDate.optional() }),
  }),
  /** Staff: slots of a section or an offering. */
  slots: endpoint<SlotView[]>()({
    method: "GET",
    path: "/timetable/slots",
    input: z.object({ sectionId: id.optional(), offeringId: id.optional() }),
  }),
  createSlot: endpoint<SlotView>()({
    method: "POST",
    path: "/timetable/slots",
    input: z.object({
      offeringId: id,
      kind: slotKindEnum.default("lecture"),
      dayOfWeek: z.number().int().min(1).max(7),
      startTime: clock,
      endTime: clock,
      roomId: id.nullable().optional(),
      validFrom: isoDate,
      validTo: isoDate,
    }),
  }),
  updateSlot: endpoint<SlotView>()({
    method: "PATCH",
    path: "/timetable/slots/:id",
    input: z.object({
      id,
      kind: slotKindEnum.optional(),
      dayOfWeek: z.number().int().min(1).max(7).optional(),
      startTime: clock.optional(),
      endTime: clock.optional(),
      roomId: id.nullable().optional(),
      validFrom: isoDate.optional(),
      validTo: isoDate.optional(),
    }),
  }),
  deleteSlot: endpoint<Ok>()({ method: "DELETE", path: "/timetable/slots/:id", input: z.object({ id }) }),
  createException: endpoint<Ok>()({
    method: "POST",
    path: "/timetable/exceptions",
    input: z.object({
      offeringId: id,
      slotId: id.nullable().optional(),
      date: isoDate,
      kind: exceptionKindEnum,
      newStartTime: clock.nullable().optional(),
      newEndTime: clock.nullable().optional(),
      newRoomId: id.nullable().optional(),
      note: z.string().max(300).nullable().optional(),
    }),
  }),
  deleteException: endpoint<Ok>()({ method: "DELETE", path: "/timetable/exceptions/:id", input: z.object({ id }) }),
  /** CSV columns: course_code,section,kind,day,start,end,room,valid_from,valid_to (day = Mon..Sun or 1..7). */
  importCsv: endpoint<ImportResult>()({
    method: "POST",
    path: "/timetable/import",
    input: z.object({ csv: nonEmpty, academicYear: nonEmpty, term: termEnum, dryRun: z.boolean().default(false) }),
  }),
};

export const files = {
  createUpload: endpoint<UploadTicket>()({
    method: "POST",
    path: "/files",
    input: z.object({
      name: z.string().trim().min(1).max(200),
      mime: z.string().min(3).max(120),
      size: z.number().int().positive(),
      purpose: z.enum(["attachment", "note", "avatar", "resume", "listing", "cover", "jd", "ai_source", "logo"]).default("attachment"),
      visibility: z.enum(["private", "public"]).default("private"),
    }),
  }),
  complete: endpoint<FileView>()({ method: "POST", path: "/files/:id/complete", input: z.object({ id }) }),
  url: endpoint<{ url: string; expiresAt: string | null }>()({ method: "GET", path: "/files/:id/url", input: z.object({ id }) }),
};

export const notifications = {
  list: endpoint<Page<NotificationView> & { unread: number }>()({ method: "GET", path: "/notifications", input: pageInput }),
  markRead: endpoint<Ok>()({
    method: "POST",
    path: "/notifications/read",
    input: z.object({ ids: z.array(id).max(200).optional(), all: z.boolean().optional() }),
  }),
};

export const users = {
  search: endpoint<UserMini[]>()({
    method: "GET",
    path: "/users/search",
    input: z.object({ q: z.string().trim().min(2).max(60), limit: qInt.min(1).max(30).default(15) }),
  }),
};

export const org = {
  tree: endpoint<OrgTree>()({ method: "GET", path: "/org/tree", input: noInput }),
  createDepartment: endpoint<Ok>()({ method: "POST", path: "/org/departments", input: z.object({ code: nonEmpty.max(10), name: nonEmpty }) }),
  createProgram: endpoint<Ok>()({
    method: "POST",
    path: "/org/programs",
    input: z.object({ departmentId: id, code: nonEmpty.max(20), name: nonEmpty, degree: degreeEnum, durationYears: z.number().int().min(1).max(6) }),
  }),
  createBatch: endpoint<Ok>()({
    method: "POST",
    path: "/org/batches",
    input: z.object({ programId: id, admissionYear: z.number().int().min(2000).max(2100), graduationYear: z.number().int().min(2000).max(2110), name: nonEmpty }),
  }),
  createSection: endpoint<Ok>()({ method: "POST", path: "/org/sections", input: z.object({ batchId: id, name: nonEmpty.max(10) }) }),
};

export const map = {
  buildings: endpoint<BuildingView[]>()({ method: "GET", path: "/map/buildings", input: noInput }),
  search: endpoint<{ buildings: BuildingView[]; rooms: RoomView[] }>()({
    method: "GET",
    path: "/map/search",
    input: z.object({ q: z.string().trim().min(1).max(60) }),
  }),
  rooms: endpoint<RoomView[]>()({ method: "GET", path: "/map/rooms", input: z.object({ buildingId: id.optional() }) }),
  createBuilding: endpoint<BuildingView>()({
    method: "POST",
    path: "/map/buildings",
    input: z.object({
      code: nonEmpty.max(20),
      name: nonEmpty,
      category: buildingCategoryEnum,
      description: z.string().max(500).nullable().optional(),
      lat: z.number().min(-90).max(90),
      lng: z.number().min(-180).max(180),
      mapX: z.number().int().min(0).max(1000).nullable().optional(),
      mapY: z.number().int().min(0).max(1000).nullable().optional(),
    }),
  }),
  createRoom: endpoint<RoomView>()({
    method: "POST",
    path: "/map/rooms",
    input: z.object({
      buildingId: id,
      code: nonEmpty.max(30),
      name: z.string().max(80).nullable().optional(),
      floor: z.number().int().min(-2).max(20).default(0),
      capacity: z.number().int().positive().nullable().optional(),
      kind: roomKindEnum.default("classroom"),
    }),
  }),
};

const roleGrantInput = z.object({
  role: roleEnum,
  scopeType: scopeTypeEnum.default("institute"),
  scopeId: id.nullable().optional(),
  scopeKey: z.string().max(60).nullable().optional(),
});

export const admin = {
  stats: endpoint<AdminStats>()({ method: "GET", path: "/admin/stats", input: noInput }),
  users: endpoint<Page<AdminUserView> & { total: number }>()({
    method: "GET",
    path: "/admin/users",
    input: pageInput.extend({
      q: z.string().trim().max(60).optional(),
      role: roleEnum.optional(),
      sectionId: id.optional(),
      departmentId: id.optional(),
    }),
  }),
  user: endpoint<AdminUserView>()({ method: "GET", path: "/admin/users/:id", input: z.object({ id }) }),
  createUser: endpoint<AdminUserView>()({
    method: "POST",
    path: "/admin/users",
    input: z.object({
      email: z.string().email(),
      name: nonEmpty,
      rollNo: z.string().trim().max(20).nullable().optional(),
      employeeId: z.string().trim().max(20).nullable().optional(),
      departmentId: id.nullable().optional(),
      programId: id.nullable().optional(),
      batchId: id.nullable().optional(),
      sectionId: id.nullable().optional(),
      hostel: z.string().max(40).nullable().optional(),
      roles: z.array(roleGrantInput).default([]),
    }),
  }),
  updateUser: endpoint<AdminUserView>()({
    method: "PATCH",
    path: "/admin/users/:id",
    input: z.object({
      id,
      name: nonEmpty.optional(),
      rollNo: z.string().trim().max(20).nullable().optional(),
      employeeId: z.string().trim().max(20).nullable().optional(),
      departmentId: id.nullable().optional(),
      programId: id.nullable().optional(),
      batchId: id.nullable().optional(),
      sectionId: id.nullable().optional(),
      hostel: z.string().max(40).nullable().optional(),
      status: z.enum(["active", "disabled"]).optional(),
    }),
  }),
  /** CSV columns: email,name,roll_no,department,program,batch_year,section,hostel,role (role optional, default student). */
  importUsers: endpoint<ImportResult>()({
    method: "POST",
    path: "/admin/users/import",
    input: z.object({ csv: nonEmpty, dryRun: z.boolean().default(false) }),
  }),
  grantRole: endpoint<RoleGrantView>()({ method: "POST", path: "/admin/users/:id/roles", input: roleGrantInput.extend({ id }) }),
  revokeRole: endpoint<Ok>()({ method: "DELETE", path: "/admin/roles/:id", input: z.object({ id }) }),
  /** CSV columns: roll_no,cgpa,active_backlogs,credits_earned */
  importRecords: endpoint<ImportResult>()({
    method: "POST",
    path: "/admin/academic-records/import",
    input: z.object({ csv: nonEmpty, dryRun: z.boolean().default(false) }),
  }),
  audit: endpoint<Page<AuditEntry>>()({
    method: "GET",
    path: "/admin/audit",
    input: pageInput.extend({ entity: z.string().max(40).optional(), actorId: id.optional() }),
  }),
  signingKeys: endpoint<SigningKeyView[]>()({ method: "GET", path: "/admin/signing-keys", input: noInput }),
  createSigningKey: endpoint<SigningKeyView>()({
    method: "POST",
    path: "/admin/signing-keys",
    input: z.object({
      issuerType: z.enum(["institute", "department", "office", "club", "placement", "hostel"]),
      issuerId: id.nullable().optional(),
      label: nonEmpty.max(80),
    }),
  }),
  retireSigningKey: endpoint<Ok>()({ method: "POST", path: "/admin/signing-keys/:id/retire", input: z.object({ id }) }),
  syncChannels: endpoint<{ channels: number; memberships: number }>()({ method: "POST", path: "/admin/channels/sync", input: noInput }),
};

export const audienceInput = z.object({
  scopeType: audienceScopeEnum,
  scopeId: id.nullable().optional(),
  scopeKey: z.string().max(60).nullable().optional(),
});

export { isoDateTime };
