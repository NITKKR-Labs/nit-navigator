import {
  bigserial,
  index,
  jsonb,
  pgTable,
  text,
  time,
  timestamp,
  unique,
  uuid,
  boolean,
} from "drizzle-orm/pg-core";
import { facultyStatusEnum, roleEnum, scopeTypeEnum, userStatusEnum } from "./enums";
import { citext } from "./types";
import { batches, departments, programs, sections } from "./org";

export const users = pgTable(
  "users",
  {
    id: uuid().primaryKey().defaultRandom(),
    email: citext().notNull().unique(),
    name: text().notNull(),
    avatarUrl: text(),
    rollNo: text().unique(),
    employeeId: text().unique(),
    phone: text(),
    departmentId: uuid().references(() => departments.id),
    programId: uuid().references(() => programs.id),
    batchId: uuid().references(() => batches.id),
    sectionId: uuid().references(() => sections.id),
    hostel: text(),
    hostelRoom: text(),
    bio: text(),
    status: userStatusEnum().notNull().default("active"),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    lastSeenAt: timestamp({ withTimezone: true }),
  },
  (t) => [
    index("users_section_idx").on(t.sectionId),
    index("users_batch_idx").on(t.batchId),
    index("users_department_idx").on(t.departmentId),
    index("users_hostel_idx").on(t.hostel),
  ],
);

export const userRoles = pgTable(
  "user_roles",
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: roleEnum().notNull(),
    scopeType: scopeTypeEnum().notNull().default("institute"),
    /** null = whole scope type (e.g. institute). For hostel scope this holds nothing; scopeKey holds the hostel name. */
    scopeId: uuid(),
    scopeKey: text(),
    grantedBy: uuid().references(() => users.id),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("user_roles_user_idx").on(t.userId),
    unique("user_roles_unique")
      .on(t.userId, t.role, t.scopeType, t.scopeId, t.scopeKey)
      .nullsNotDistinct(),
  ],
);

export const sessions = pgTable(
  "sessions",
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tokenHash: text().notNull().unique(),
    userAgent: text(),
    client: text(), // "mobile" | "admin" | "web"
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    lastUsedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("sessions_user_idx").on(t.userId)],
);

export const auditLog = pgTable(
  "audit_log",
  {
    id: bigserial({ mode: "number" }).primaryKey(),
    actorId: uuid().references(() => users.id),
    action: text().notNull(),
    entity: text().notNull(),
    entityId: text(),
    data: jsonb().$type<Record<string, unknown>>(),
    at: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("audit_entity_idx").on(t.entity, t.entityId), index("audit_actor_idx").on(t.actorId)],
);

export const facultyStatus = pgTable("faculty_status", {
  userId: uuid()
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  status: facultyStatusEnum().notNull().default("away"),
  note: text(),
  cabin: text(),
  officeHours: text(),
  until: timestamp({ withTimezone: true }),
  updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
});

export const pushTokens = pgTable(
  "push_tokens",
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    token: text().notNull().unique(),
    platform: text().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    lastUsedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("push_tokens_user_idx").on(t.userId)],
);

export const userPrefs = pgTable("user_prefs", {
  userId: uuid()
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  quietHoursStart: time(),
  quietHoursEnd: time(),
  mutedCategories: text().array().notNull().default([]),
  language: text().notNull().default("en"),
  classReminders: boolean().notNull().default(true),
  updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
});

export const notifications = pgTable(
  "notifications",
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    kind: text().notNull(),
    title: text().notNull(),
    body: text().notNull().default(""),
    data: jsonb().$type<Record<string, unknown>>().notNull().default({}),
    readAt: timestamp({ withTimezone: true }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("notifications_user_idx").on(t.userId, t.createdAt)],
);
