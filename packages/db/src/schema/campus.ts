import {
  bigint,
  bigserial,
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import {
  audienceScopeEnum,
  channelKindEnum,
  channelMemberRoleEnum,
  clubRoleEnum,
  eventCategoryEnum,
  eventStatusEnum,
  formResponseStatusEnum,
  issuerTypeEnum,
  listingKindEnum,
  listingStatusEnum,
  noticeCategoryEnum,
  reportStatusEnum,
  reportTargetEnum,
  rsvpStatusEnum,
} from "./enums";
import { users } from "./identity";
import { buildings, departments, rooms } from "./org";
import { files } from "./files";

// ───────────────────────── Signing ─────────────────────────

export const signingKeys = pgTable("signing_keys", {
  id: uuid().primaryKey().defaultRandom(),
  issuerType: issuerTypeEnum().notNull(),
  issuerId: uuid(),
  label: text().notNull(),
  /** Base64 of the raw 32-byte Ed25519 public key. */
  publicKey: text().notNull(),
  /** AES-256-GCM encrypted PKCS8 private key, sealed with KEY_ENCRYPTION_SECRET. */
  encryptedPrivateKey: text().notNull(),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  retiredAt: timestamp({ withTimezone: true }),
});

// ───────────────────────── Notices ─────────────────────────

export type NoticeAttachment = { fileId: string; name: string };

export const notices = pgTable(
  "notices",
  {
    id: uuid().primaryKey().defaultRandom(),
    title: text().notNull(),
    body: text().notNull(),
    category: noticeCategoryEnum().notNull().default("general"),
    authorId: uuid()
      .notNull()
      .references(() => users.id),
    issuerType: issuerTypeEnum().notNull(),
    issuerId: uuid(),
    issuerLabel: text().notNull(),
    attachments: jsonb().$type<NoticeAttachment[]>().notNull().default([]),
    pinned: boolean().notNull().default(false),
    isPublic: boolean().notNull().default(false),
    supersedesId: uuid(),
    keyId: uuid().references(() => signingKeys.id),
    contentHash: text(),
    signature: text(),
    publishedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp({ withTimezone: true }),
    withdrawnAt: timestamp({ withTimezone: true }),
  },
  (t) => [index("notices_published_idx").on(t.publishedAt), index("notices_category_idx").on(t.category)],
);

export const noticeAudiences = pgTable(
  "notice_audiences",
  {
    id: uuid().primaryKey().defaultRandom(),
    noticeId: uuid()
      .notNull()
      .references(() => notices.id, { onDelete: "cascade" }),
    scopeType: audienceScopeEnum().notNull(),
    scopeId: uuid(),
    /** For scopeType "role" (e.g. "faculty") or "hostel" (hostel name). */
    scopeKey: text(),
  },
  (t) => [index("notice_audiences_notice_idx").on(t.noticeId), index("notice_audiences_scope_idx").on(t.scopeType, t.scopeId)],
);

export const noticeReads = pgTable(
  "notice_reads",
  {
    noticeId: uuid()
      .notNull()
      .references(() => notices.id, { onDelete: "cascade" }),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    readAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.noticeId, t.userId] })],
);

// ───────────────────────── Clubs ─────────────────────────

export const clubs = pgTable("clubs", {
  id: uuid().primaryKey().defaultRandom(),
  slug: text().notNull().unique(),
  name: text().notNull(),
  tagline: text(),
  description: text(),
  category: text().notNull().default("technical"),
  logoFileId: uuid().references(() => files.id),
  departmentId: uuid().references(() => departments.id),
  facultyAdvisorId: uuid().references(() => users.id),
  isRecruiting: boolean().notNull().default(false),
  links: jsonb().$type<Record<string, string>>().notNull().default({}),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
});

export const clubMembers = pgTable(
  "club_members",
  {
    clubId: uuid()
      .notNull()
      .references(() => clubs.id, { onDelete: "cascade" }),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: clubRoleEnum().notNull().default("member"),
    title: text(),
    joinedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.clubId, t.userId] }), index("club_members_user_idx").on(t.userId)],
);

export type FormQuestion = {
  id: string;
  label: string;
  type: "short" | "long" | "choice" | "multi" | "url";
  options?: string[];
  required: boolean;
};

export const recruitmentForms = pgTable("recruitment_forms", {
  id: uuid().primaryKey().defaultRandom(),
  clubId: uuid()
    .notNull()
    .references(() => clubs.id, { onDelete: "cascade" }),
  title: text().notNull(),
  description: text(),
  questions: jsonb().$type<FormQuestion[]>().notNull(),
  opensAt: timestamp({ withTimezone: true }).notNull(),
  closesAt: timestamp({ withTimezone: true }).notNull(),
  createdBy: uuid()
    .notNull()
    .references(() => users.id),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
});

export const formResponses = pgTable(
  "form_responses",
  {
    id: uuid().primaryKey().defaultRandom(),
    formId: uuid()
      .notNull()
      .references(() => recruitmentForms.id, { onDelete: "cascade" }),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    answers: jsonb().$type<Record<string, string | string[]>>().notNull(),
    status: formResponseStatusEnum().notNull().default("submitted"),
    submittedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("form_responses_unique_idx").on(t.formId, t.userId)],
);

// ───────────────────────── Events ─────────────────────────

export const events = pgTable(
  "events",
  {
    id: uuid().primaryKey().defaultRandom(),
    title: text().notNull(),
    description: text().notNull().default(""),
    category: eventCategoryEnum().notNull().default("other"),
    clubId: uuid().references(() => clubs.id, { onDelete: "set null" }),
    organizerId: uuid()
      .notNull()
      .references(() => users.id),
    startsAt: timestamp({ withTimezone: true }).notNull(),
    endsAt: timestamp({ withTimezone: true }).notNull(),
    venue: text(),
    roomId: uuid().references(() => rooms.id),
    buildingId: uuid().references(() => buildings.id),
    capacity: integer(),
    rsvpRequired: boolean().notNull().default(false),
    isPublic: boolean().notNull().default(true),
    coverFileId: uuid().references(() => files.id),
    /** Random secret embedded in the check-in QR shown at the venue. */
    checkinSecret: text().notNull(),
    status: eventStatusEnum().notNull().default("published"),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("events_starts_idx").on(t.startsAt), index("events_club_idx").on(t.clubId)],
);

export const rsvps = pgTable(
  "rsvps",
  {
    eventId: uuid()
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    status: rsvpStatusEnum().notNull(),
    ticketCode: text().notNull().unique(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.eventId, t.userId] }), index("rsvps_user_idx").on(t.userId)],
);

export const checkins = pgTable(
  "checkins",
  {
    eventId: uuid()
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    checkedInAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    checkedInBy: uuid().references(() => users.id),
  },
  (t) => [primaryKey({ columns: [t.eventId, t.userId] })],
);

// ───────────────────────── Community ─────────────────────────

export const channels = pgTable(
  "channels",
  {
    id: uuid().primaryKey().defaultRandom(),
    slug: text().notNull().unique(),
    kind: channelKindEnum().notNull(),
    name: text().notNull(),
    description: text(),
    /** The org entity this channel mirrors (section id, club id, …). Membership is derived from it. */
    scopeId: uuid(),
    scopeKey: text(),
    /** Only moderators can post (announcement channels). */
    isReadOnly: boolean().notNull().default(false),
    createdBy: uuid().references(() => users.id),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    lastMessageAt: timestamp({ withTimezone: true }),
  },
  (t) => [index("channels_scope_idx").on(t.kind, t.scopeId)],
);

export const channelMembers = pgTable(
  "channel_members",
  {
    channelId: uuid()
      .notNull()
      .references(() => channels.id, { onDelete: "cascade" }),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: channelMemberRoleEnum().notNull().default("member"),
    mutedUntil: timestamp({ withTimezone: true }),
    lastReadMessageId: bigint({ mode: "number" }),
    joinedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.channelId, t.userId] }), index("channel_members_user_idx").on(t.userId)],
);

export type MessagePoll = { question: string; options: string[]; closesAt?: string };

export const messages = pgTable(
  "messages",
  {
    id: bigserial({ mode: "number" }).primaryKey(),
    channelId: uuid()
      .notNull()
      .references(() => channels.id, { onDelete: "cascade" }),
    authorId: uuid()
      .notNull()
      .references(() => users.id),
    body: text().notNull().default(""),
    replyToId: bigint({ mode: "number" }),
    attachments: jsonb().$type<{ fileId: string; name: string; mime: string }[]>().notNull().default([]),
    poll: jsonb().$type<MessagePoll>(),
    pinned: boolean().notNull().default(false),
    editedAt: timestamp({ withTimezone: true }),
    deletedAt: timestamp({ withTimezone: true }),
    deletedBy: uuid().references(() => users.id),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("messages_channel_idx").on(t.channelId, t.id), index("messages_reply_idx").on(t.replyToId)],
);

export const reactions = pgTable(
  "reactions",
  {
    messageId: bigint({ mode: "number" })
      .notNull()
      .references(() => messages.id, { onDelete: "cascade" }),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    emoji: text().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.messageId, t.userId, t.emoji] })],
);

export const pollVotes = pgTable(
  "poll_votes",
  {
    messageId: bigint({ mode: "number" })
      .notNull()
      .references(() => messages.id, { onDelete: "cascade" }),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    optionIndex: smallint().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.messageId, t.userId] })],
);

export const reports = pgTable(
  "reports",
  {
    id: uuid().primaryKey().defaultRandom(),
    targetType: reportTargetEnum().notNull(),
    targetId: text().notNull(),
    reporterId: uuid()
      .notNull()
      .references(() => users.id),
    reason: text().notNull(),
    status: reportStatusEnum().notNull().default("open"),
    handledBy: uuid().references(() => users.id),
    handledAt: timestamp({ withTimezone: true }),
    resolution: text(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("reports_status_idx").on(t.status, t.createdAt)],
);

// ───────────────────────── Listings ─────────────────────────

export const listings = pgTable(
  "listings",
  {
    id: uuid().primaryKey().defaultRandom(),
    kind: listingKindEnum().notNull(),
    title: text().notNull(),
    description: text().notNull().default(""),
    /** Whole rupees. */
    price: integer(),
    location: text(),
    rideFrom: text(),
    rideTo: text(),
    rideAt: timestamp({ withTimezone: true }),
    seats: smallint(),
    authorId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    status: listingStatusEnum().notNull().default("open"),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("listings_kind_idx").on(t.kind, t.status, t.createdAt)],
);

export const listingPhotos = pgTable(
  "listing_photos",
  {
    listingId: uuid()
      .notNull()
      .references(() => listings.id, { onDelete: "cascade" }),
    fileId: uuid()
      .notNull()
      .references(() => files.id),
    sort: smallint().notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.listingId, t.fileId] })],
);
