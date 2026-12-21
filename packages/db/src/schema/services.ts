import { sql } from "drizzle-orm";
import {
  bigserial,
  boolean,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  vector,
} from "drizzle-orm/pg-core";
import {
  aiModeEnum,
  aiSourceKindEnum,
  aiSourceStatusEnum,
  applicationStatusEnum,
  complaintCategoryEnum,
  complaintStatusEnum,
  decisionEnum,
  driveKindEnum,
  driveStatusEnum,
  grievanceStatusEnum,
  jobStatusEnum,
  mealEnum,
  requestStatusEnum,
  roleEnum,
  roundKindEnum,
  verdictEnum,
} from "./enums";
import { users } from "./identity";
import { departments } from "./org";
import { files } from "./files";
import { signingKeys } from "./campus";
import { EMBEDDING_DIM, tsvector } from "./types";

// ───────────────────────── Placement ─────────────────────────

export const companies = pgTable("companies", {
  id: uuid().primaryKey().defaultRandom(),
  name: text().notNull().unique(),
  website: text(),
  sector: text(),
  description: text(),
  logoFileId: uuid().references(() => files.id),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
});

export const drives = pgTable(
  "drives",
  {
    id: uuid().primaryKey().defaultRandom(),
    companyId: uuid()
      .notNull()
      .references(() => companies.id),
    title: text().notNull(),
    kind: driveKindEnum().notNull(),
    description: text().notNull().default(""),
    ctcLpa: numeric({ precision: 6, scale: 2, mode: "number" }),
    stipendMonthly: integer(),
    location: text(),
    status: driveStatusEnum().notNull().default("draft"),
    applyBy: timestamp({ withTimezone: true }).notNull(),
    jdFileId: uuid().references(() => files.id),
    createdBy: uuid()
      .notNull()
      .references(() => users.id),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("drives_status_idx").on(t.status, t.applyBy)],
);

export const driveRules = pgTable("drive_rules", {
  driveId: uuid()
    .primaryKey()
    .references(() => drives.id, { onDelete: "cascade" }),
  minCgpa: numeric({ precision: 4, scale: 2, mode: "number" }),
  maxActiveBacklogs: integer(),
  departmentIds: uuid().array().notNull().default(sql`'{}'::uuid[]`),
  programIds: uuid().array().notNull().default(sql`'{}'::uuid[]`),
  graduationYears: integer().array().notNull().default(sql`'{}'::int[]`),
  /** Students who already hold an offer at or above this CTC are blocked (one-student-one-job policies). */
  blockIfOfferAboveLpa: numeric({ precision: 6, scale: 2, mode: "number" }),
});

export const applications = pgTable(
  "applications",
  {
    id: uuid().primaryKey().defaultRandom(),
    driveId: uuid()
      .notNull()
      .references(() => drives.id, { onDelete: "cascade" }),
    studentId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    status: applicationStatusEnum().notNull().default("applied"),
    resumeFileId: uuid().references(() => files.id),
    note: text(),
    appliedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("applications_unique_idx").on(t.driveId, t.studentId),
    index("applications_student_idx").on(t.studentId),
  ],
);

export const rounds = pgTable(
  "rounds",
  {
    id: uuid().primaryKey().defaultRandom(),
    driveId: uuid()
      .notNull()
      .references(() => drives.id, { onDelete: "cascade" }),
    name: text().notNull(),
    kind: roundKindEnum().notNull(),
    scheduledAt: timestamp({ withTimezone: true }),
    venue: text(),
    notes: text(),
    sort: smallint().notNull().default(0),
  },
  (t) => [index("rounds_drive_idx").on(t.driveId)],
);

export const offers = pgTable(
  "offers",
  {
    id: uuid().primaryKey().defaultRandom(),
    driveId: uuid()
      .notNull()
      .references(() => drives.id, { onDelete: "cascade" }),
    studentId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    ctcLpa: numeric({ precision: 6, scale: 2, mode: "number" }),
    accepted: boolean(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("offers_unique_idx").on(t.driveId, t.studentId)],
);

export const experiences = pgTable(
  "experiences",
  {
    id: uuid().primaryKey().defaultRandom(),
    companyId: uuid()
      .notNull()
      .references(() => companies.id),
    driveId: uuid().references(() => drives.id, { onDelete: "set null" }),
    authorId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    year: smallint().notNull(),
    role: text().notNull(),
    verdict: verdictEnum().notNull(),
    body: text().notNull(),
    rounds: jsonb().$type<{ name: string; details: string }[]>().notNull().default([]),
    isAnonymous: boolean().notNull().default(false),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("experiences_company_idx").on(t.companyId)],
);

// ───────────────────────── Requests & documents ─────────────────────────

export type RequestField = {
  id: string;
  label: string;
  type: "text" | "long" | "choice" | "number" | "date";
  options?: string[];
  required: boolean;
};

/** One approval step: who may decide it. scope "own_department" means the requester's department. */
export type ApprovalStep = { role: (typeof roleEnum.enumValues)[number]; scope: "institute" | "own_department" };

export const requestTypes = pgTable("request_types", {
  id: uuid().primaryKey().defaultRandom(),
  code: text().notNull().unique(),
  name: text().notNull(),
  description: text(),
  fields: jsonb().$type<RequestField[]>().notNull().default([]),
  approvalChain: jsonb().$type<ApprovalStep[]>().notNull(),
  /** Which document template the worker renders once approved; null = no document. */
  template: text(),
  slaDays: smallint().notNull().default(3),
  active: boolean().notNull().default(true),
});

export const requests = pgTable(
  "requests",
  {
    id: uuid().primaryKey().defaultRandom(),
    typeId: uuid()
      .notNull()
      .references(() => requestTypes.id),
    requesterId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    data: jsonb().$type<Record<string, string | number>>().notNull().default({}),
    status: requestStatusEnum().notNull().default("submitted"),
    currentStep: smallint().notNull().default(0),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("requests_requester_idx").on(t.requesterId), index("requests_status_idx").on(t.status)],
);

export const requestSteps = pgTable(
  "request_steps",
  {
    id: uuid().primaryKey().defaultRandom(),
    requestId: uuid()
      .notNull()
      .references(() => requests.id, { onDelete: "cascade" }),
    stepIndex: smallint().notNull(),
    decision: decisionEnum().notNull(),
    decidedBy: uuid()
      .notNull()
      .references(() => users.id),
    comment: text(),
    decidedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("request_steps_request_idx").on(t.requestId)],
);

export const issuedDocuments = pgTable(
  "issued_documents",
  {
    id: uuid().primaryKey().defaultRandom(),
    requestId: uuid().references(() => requests.id, { onDelete: "set null" }),
    holderId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    kind: text().notNull(),
    title: text().notNull(),
    fileId: uuid().references(() => files.id),
    /** Exactly what was signed (canonical JSON source), so later profile edits never break verification. */
    payload: jsonb().$type<Record<string, unknown>>().notNull(),
    contentHash: text().notNull(),
    signature: text().notNull(),
    keyId: uuid()
      .notNull()
      .references(() => signingKeys.id),
    verifyToken: text().notNull().unique(),
    issuedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    revokedAt: timestamp({ withTimezone: true }),
  },
  (t) => [index("issued_documents_holder_idx").on(t.holderId)],
);

// ───────────────────────── Hostel & grievances ─────────────────────────

export const messMenus = pgTable(
  "mess_menus",
  {
    id: uuid().primaryKey().defaultRandom(),
    hostel: text().notNull(),
    date: date().notNull(),
    meal: mealEnum().notNull(),
    items: text().array().notNull(),
  },
  (t) => [uniqueIndex("mess_menus_unique_idx").on(t.hostel, t.date, t.meal)],
);

export const messRatings = pgTable(
  "mess_ratings",
  {
    menuId: uuid()
      .notNull()
      .references(() => messMenus.id, { onDelete: "cascade" }),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    rating: smallint().notNull(),
    comment: text(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.menuId, t.userId] })],
);

export const hostelComplaints = pgTable(
  "hostel_complaints",
  {
    id: uuid().primaryKey().defaultRandom(),
    hostel: text().notNull(),
    room: text().notNull(),
    category: complaintCategoryEnum().notNull(),
    description: text().notNull(),
    status: complaintStatusEnum().notNull().default("open"),
    reporterId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    assignedTo: text(),
    resolutionNote: text(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    resolvedAt: timestamp({ withTimezone: true }),
  },
  (t) => [index("complaints_hostel_idx").on(t.hostel, t.status)],
);

export const grievances = pgTable(
  "grievances",
  {
    id: uuid().primaryKey().defaultRandom(),
    category: text().notNull(),
    departmentId: uuid().references(() => departments.id),
    subject: text().notNull(),
    body: text().notNull(),
    isAnonymous: boolean().notNull().default(true),
    /** Null when anonymous; the student follows up with the tracking code instead. */
    authorId: uuid().references(() => users.id, { onDelete: "set null" }),
    trackingCode: text().notNull().unique(),
    status: grievanceStatusEnum().notNull().default("open"),
    response: text(),
    respondedBy: uuid().references(() => users.id),
    respondedAt: timestamp({ withTimezone: true }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("grievances_status_idx").on(t.status)],
);

// ───────────────────────── AI ─────────────────────────

export type AudienceTag = { scopeType: string; scopeId?: string | null; scopeKey?: string | null };

export const aiSources = pgTable(
  "ai_sources",
  {
    id: uuid().primaryKey().defaultRandom(),
    kind: aiSourceKindEnum().notNull(),
    refId: text(),
    title: text().notNull(),
    url: text(),
    /** Raw text for sources typed or pasted in by staff (policy pages, FAQs). */
    content: text(),
    /** Empty array = visible to every signed-in user. */
    audience: jsonb().$type<AudienceTag[]>().notNull().default([]),
    status: aiSourceStatusEnum().notNull().default("pending"),
    error: text(),
    indexedAt: timestamp({ withTimezone: true }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("ai_sources_ref_idx").on(t.kind, t.refId)],
);

export const aiChunks = pgTable(
  "ai_chunks",
  {
    id: bigserial({ mode: "number" }).primaryKey(),
    sourceId: uuid()
      .notNull()
      .references(() => aiSources.id, { onDelete: "cascade" }),
    idx: integer().notNull(),
    content: text().notNull(),
    tsv: tsvector().generatedAlwaysAs(sql`to_tsvector('english', content)`),
    embedding: vector({ dimensions: EMBEDDING_DIM }),
  },
  (t) => [
    index("ai_chunks_source_idx").on(t.sourceId),
    index("ai_chunks_tsv_idx").using("gin", t.tsv),
    index("ai_chunks_embedding_idx").using("hnsw", t.embedding.op("vector_cosine_ops")),
  ],
);

export type ChatTurn = {
  role: "user" | "assistant";
  content: string;
  citations?: { sourceId: string; title: string; url: string | null; snippet: string }[];
  at: string;
};

export const aiConversations = pgTable(
  "ai_conversations",
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    mode: aiModeEnum().notNull().default("academic"),
    title: text(),
    turns: jsonb().$type<ChatTurn[]>().notNull().default([]),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("ai_conversations_user_idx").on(t.userId, t.updatedAt)],
);

// ───────────────────────── Jobs (transactional outbox) ─────────────────────────

/**
 * Background work is enqueued in the same transaction as the domain write that causes it,
 * so a job exists if and only if its cause committed. The worker claims rows with
 * FOR UPDATE SKIP LOCKED and retries with exponential backoff.
 */
export const jobs = pgTable(
  "jobs",
  {
    id: bigserial({ mode: "number" }).primaryKey(),
    kind: text().notNull(),
    payload: jsonb().$type<Record<string, unknown>>().notNull().default({}),
    status: jobStatusEnum().notNull().default("pending"),
    attempts: integer().notNull().default(0),
    maxAttempts: integer().notNull().default(5),
    runAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    lockedAt: timestamp({ withTimezone: true }),
    lastError: text(),
    dedupeKey: text(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    finishedAt: timestamp({ withTimezone: true }),
  },
  (t) => [
    index("jobs_claim_idx").on(t.status, t.runAt),
    uniqueIndex("jobs_dedupe_idx").on(t.dedupeKey),
  ],
);
