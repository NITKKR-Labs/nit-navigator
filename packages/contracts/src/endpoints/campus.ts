import { z } from "zod";
import { endpoint, noInput } from "../define";
import {
  eventCategoryEnum,
  id,
  isoDateTime,
  issuerTypeEnum,
  listingKindEnum,
  noticeCategoryEnum,
  nonEmpty,
  pageInput,
  qBool,
  qInt,
  type Ok,
  type Page,
} from "../common";
import { audienceInput } from "./core";
import type {
  AttendeeView,
  ChannelView,
  ClubDetail,
  ClubMemberView,
  ClubSummary,
  DocumentVerification,
  EventView,
  FormResponseView,
  ListingView,
  MessageView,
  NoticeVerification,
  NoticeView,
  RecruitmentFormView,
  ReportView,
  SigningKeyView,
  UserMini,
} from "../models";

export const notices = {
  list: endpoint<Page<NoticeView>>()({
    method: "GET",
    path: "/notices",
    input: pageInput.extend({
      category: noticeCategoryEnum.optional(),
      q: z.string().trim().max(80).optional(),
      unreadOnly: qBool.optional(),
      /** Staff: notices they authored. */
      mine: qBool.optional(),
    }),
  }),
  get: endpoint<NoticeView>()({ method: "GET", path: "/notices/:id", input: z.object({ id }) }),
  create: endpoint<NoticeView>()({
    method: "POST",
    path: "/notices",
    input: z.object({
      title: nonEmpty.max(160),
      body: nonEmpty.max(20000),
      category: noticeCategoryEnum.default("general"),
      issuer: z.object({ type: issuerTypeEnum, id: id.nullable().optional() }),
      audiences: z.array(audienceInput).max(30).default([]),
      attachments: z.array(z.object({ fileId: id, name: nonEmpty })).max(10).default([]),
      pinned: z.boolean().default(false),
      isPublic: z.boolean().default(false),
      expiresAt: isoDateTime.nullable().optional(),
      supersedesId: id.nullable().optional(),
    }),
  }),
  withdraw: endpoint<Ok>()({ method: "POST", path: "/notices/:id/withdraw", input: z.object({ id }) }),
  markRead: endpoint<Ok>()({ method: "POST", path: "/notices/:id/read", input: z.object({ id }) }),
  /** Issuers the current user may sign notices as. */
  issuers: endpoint<{ type: string; id: string | null; label: string }[]>()({ method: "GET", path: "/notices/issuers", input: noInput }),
};

export const verify = {
  notice: endpoint<NoticeVerification>()({ method: "GET", path: "/verify/notice/:id", public: true, input: z.object({ id }) }),
  document: endpoint<DocumentVerification>()({
    method: "GET",
    path: "/verify/document/:token",
    public: true,
    input: z.object({ token: nonEmpty.max(64) }),
  }),
  /** Verify a pasted or scanned verify URL / QR payload. */
  resolve: endpoint<{ kind: "notice" | "document"; id: string } | { kind: "unknown" }>()({
    method: "POST",
    path: "/verify/resolve",
    public: true,
    input: z.object({ payload: nonEmpty.max(500) }),
  }),
  keys: endpoint<SigningKeyView[]>()({ method: "GET", path: "/verify/keys", public: true, input: noInput }),
};

const eventInput = z.object({
  title: nonEmpty.max(140),
  description: z.string().max(10000).default(""),
  category: eventCategoryEnum.default("other"),
  clubId: id.nullable().optional(),
  startsAt: isoDateTime,
  endsAt: isoDateTime,
  venue: z.string().max(140).nullable().optional(),
  roomId: id.nullable().optional(),
  buildingId: id.nullable().optional(),
  capacity: z.number().int().positive().nullable().optional(),
  rsvpRequired: z.boolean().default(false),
  isPublic: z.boolean().default(true),
  coverFileId: id.nullable().optional(),
  status: z.enum(["draft", "published"]).default("published"),
});

export const events = {
  list: endpoint<EventView[]>()({
    method: "GET",
    path: "/events",
    input: z.object({
      from: isoDateTime.optional(),
      to: isoDateTime.optional(),
      category: eventCategoryEnum.optional(),
      clubId: id.optional(),
      mine: qBool.optional(),
      limit: qInt.min(1).max(200).default(60),
    }),
  }),
  get: endpoint<EventView>()({ method: "GET", path: "/events/:id", input: z.object({ id }) }),
  create: endpoint<EventView>()({ method: "POST", path: "/events", input: eventInput }),
  update: endpoint<EventView>()({ method: "PATCH", path: "/events/:id", input: eventInput.partial().extend({ id }) }),
  cancel: endpoint<Ok>()({ method: "POST", path: "/events/:id/cancel", input: z.object({ id }) }),
  rsvp: endpoint<EventView>()({
    method: "POST",
    path: "/events/:id/rsvp",
    input: z.object({ id, status: z.enum(["going", "interested", "not_going"]) }),
  }),
  /** Student scans the QR displayed at the venue. */
  selfCheckin: endpoint<EventView>()({ method: "POST", path: "/events/:id/checkin", input: z.object({ id, secret: nonEmpty }) }),
  /** Organiser scans an attendee's ticket. */
  scanTicket: endpoint<{ user: UserMini; alreadyCheckedIn: boolean }>()({
    method: "POST",
    path: "/events/:id/scan",
    input: z.object({ id, ticketCode: nonEmpty }),
  }),
  attendees: endpoint<AttendeeView[]>()({ method: "GET", path: "/events/:id/attendees", input: z.object({ id }) }),
  /** Organiser: the venue QR payload to display. */
  checkinCode: endpoint<{ payload: string }>()({ method: "GET", path: "/events/:id/checkin-code", input: z.object({ id }) }),
  /** Issue signed participation certificates to everyone checked in. */
  issueCertificates: endpoint<{ queued: number }>()({ method: "POST", path: "/events/:id/certificates", input: z.object({ id }) }),
};

export const clubs = {
  list: endpoint<ClubSummary[]>()({ method: "GET", path: "/clubs", input: noInput }),
  get: endpoint<ClubDetail>()({ method: "GET", path: "/clubs/:slug", input: z.object({ slug: nonEmpty }) }),
  create: endpoint<ClubSummary>()({
    method: "POST",
    path: "/clubs",
    input: z.object({
      name: nonEmpty.max(80),
      slug: z.string().regex(/^[a-z0-9-]{2,40}$/).optional(),
      tagline: z.string().max(140).nullable().optional(),
      description: z.string().max(5000).nullable().optional(),
      category: z.string().max(30).default("technical"),
      departmentId: id.nullable().optional(),
      facultyAdvisorId: id.nullable().optional(),
      coordinatorIds: z.array(id).default([]),
    }),
  }),
  update: endpoint<ClubSummary>()({
    method: "PATCH",
    path: "/clubs/:id",
    input: z.object({
      id,
      name: nonEmpty.max(80).optional(),
      tagline: z.string().max(140).nullable().optional(),
      description: z.string().max(5000).nullable().optional(),
      category: z.string().max(30).optional(),
      logoFileId: id.nullable().optional(),
      isRecruiting: z.boolean().optional(),
      links: z.record(z.string(), z.string().url()).optional(),
      facultyAdvisorId: id.nullable().optional(),
    }),
  }),
  members: endpoint<ClubMemberView[]>()({ method: "GET", path: "/clubs/:id/members", input: z.object({ id }) }),
  addMember: endpoint<Ok>()({
    method: "POST",
    path: "/clubs/:id/members",
    input: z.object({ id, userId: id, role: z.enum(["member", "core", "coordinator"]).default("member"), title: z.string().max(60).nullable().optional() }),
  }),
  removeMember: endpoint<Ok>()({ method: "POST", path: "/clubs/:id/members/remove", input: z.object({ id, userId: id }) }),
  createForm: endpoint<RecruitmentFormView>()({
    method: "POST",
    path: "/clubs/:id/forms",
    input: z.object({
      id,
      title: nonEmpty.max(120),
      description: z.string().max(4000).nullable().optional(),
      questions: z
        .array(
          z.object({
            id: z.string().min(1).max(40),
            label: nonEmpty.max(300),
            type: z.enum(["short", "long", "choice", "multi", "url"]),
            options: z.array(nonEmpty.max(100)).max(20).optional(),
            required: z.boolean().default(true),
          }),
        )
        .min(1)
        .max(30),
      opensAt: isoDateTime,
      closesAt: isoDateTime,
    }),
  }),
};

export const forms = {
  get: endpoint<RecruitmentFormView>()({ method: "GET", path: "/forms/:id", input: z.object({ id }) }),
  submit: endpoint<Ok>()({
    method: "POST",
    path: "/forms/:id/responses",
    input: z.object({ id, answers: z.record(z.string(), z.union([z.string().max(5000), z.array(z.string().max(200)).max(20)])) }),
  }),
  responses: endpoint<FormResponseView[]>()({ method: "GET", path: "/forms/:id/responses", input: z.object({ id }) }),
  /** "selected" also adds the student to the club. */
  setStatus: endpoint<Ok>()({
    method: "POST",
    path: "/form-responses/:id/status",
    input: z.object({ id, status: z.enum(["submitted", "shortlisted", "selected", "rejected"]) }),
  }),
};

export const channels = {
  mine: endpoint<ChannelView[]>()({ method: "GET", path: "/channels", input: noInput }),
  get: endpoint<ChannelView>()({ method: "GET", path: "/channels/:id", input: z.object({ id }) }),
  create: endpoint<ChannelView>()({
    method: "POST",
    path: "/channels",
    input: z.object({
      name: nonEmpty.max(60),
      description: z.string().max(300).nullable().optional(),
      isReadOnly: z.boolean().default(false),
      memberIds: z.array(id).max(500).default([]),
      clubId: id.nullable().optional(),
    }),
  }),
  dm: endpoint<ChannelView>()({ method: "POST", path: "/channels/dm", input: z.object({ userId: id }) }),
  messages: endpoint<MessageView[]>()({
    method: "GET",
    path: "/channels/:id/messages",
    input: z.object({ id, before: qInt.optional(), after: qInt.optional(), limit: qInt.min(1).max(100).default(40) }),
  }),
  thread: endpoint<{ root: MessageView; replies: MessageView[] }>()({
    method: "GET",
    path: "/messages/:id/thread",
    input: z.object({ id: qInt }),
  }),
  send: endpoint<MessageView>()({
    method: "POST",
    path: "/channels/:id/messages",
    input: z
      .object({
        id,
        body: z.string().max(4000).default(""),
        replyToId: z.number().int().positive().nullable().optional(),
        attachments: z.array(z.object({ fileId: id, name: nonEmpty, mime: nonEmpty })).max(10).default([]),
        poll: z
          .object({ question: nonEmpty.max(200), options: z.array(nonEmpty.max(80)).min(2).max(10), closesAt: isoDateTime.nullable().optional() })
          .nullable()
          .optional(),
      })
      .refine((m) => m.body.trim() || m.attachments.length || m.poll, { message: "Message is empty" }),
  }),
  edit: endpoint<MessageView>()({ method: "PATCH", path: "/messages/:id", input: z.object({ id: qInt, body: nonEmpty.max(4000) }) }),
  delete: endpoint<Ok>()({ method: "DELETE", path: "/messages/:id", input: z.object({ id: qInt }) }),
  pin: endpoint<Ok>()({ method: "POST", path: "/messages/:id/pin", input: z.object({ id: qInt, pinned: z.boolean() }) }),
  react: endpoint<MessageView>()({ method: "POST", path: "/messages/:id/reactions", input: z.object({ id: qInt, emoji: z.string().min(1).max(16) }) }),
  vote: endpoint<MessageView>()({ method: "POST", path: "/messages/:id/vote", input: z.object({ id: qInt, optionIndex: z.number().int().min(0).max(9) }) }),
  markRead: endpoint<Ok>()({ method: "POST", path: "/channels/:id/read", input: z.object({ id, messageId: z.number().int().positive() }) }),
  mute: endpoint<Ok>()({ method: "POST", path: "/channels/:id/mute", input: z.object({ id, until: isoDateTime.nullable() }) }),
  members: endpoint<{ user: UserMini; role: "member" | "moderator" }[]>()({ method: "GET", path: "/channels/:id/members", input: z.object({ id }) }),
  pinned: endpoint<MessageView[]>()({ method: "GET", path: "/channels/:id/pinned", input: z.object({ id }) }),
  search: endpoint<MessageView[]>()({
    method: "GET",
    path: "/search/messages",
    input: z.object({ q: z.string().trim().min(2).max(80), channelId: id.optional() }),
  }),
};

export const reports = {
  create: endpoint<Ok>()({
    method: "POST",
    path: "/reports",
    input: z.object({ targetType: z.enum(["message", "listing", "user", "experience"]), targetId: nonEmpty.max(64), reason: nonEmpty.max(500) }),
  }),
  list: endpoint<ReportView[]>()({ method: "GET", path: "/reports", input: z.object({ status: z.enum(["open", "actioned", "dismissed"]).default("open") }) }),
  resolve: endpoint<Ok>()({
    method: "POST",
    path: "/reports/:id/resolve",
    input: z.object({ id, action: z.enum(["dismiss", "remove_content"]), resolution: z.string().max(500).nullable().optional() }),
  }),
};

export const listings = {
  list: endpoint<ListingView[]>()({
    method: "GET",
    path: "/listings",
    input: z.object({ kind: listingKindEnum.optional(), q: z.string().trim().max(80).optional(), mine: qBool.optional(), limit: qInt.min(1).max(100).default(50) }),
  }),
  get: endpoint<ListingView>()({ method: "GET", path: "/listings/:id", input: z.object({ id }) }),
  create: endpoint<ListingView>()({
    method: "POST",
    path: "/listings",
    input: z.object({
      kind: listingKindEnum,
      title: nonEmpty.max(120),
      description: z.string().max(3000).default(""),
      price: z.number().int().min(0).max(10_000_000).nullable().optional(),
      location: z.string().max(120).nullable().optional(),
      rideFrom: z.string().max(80).nullable().optional(),
      rideTo: z.string().max(80).nullable().optional(),
      rideAt: isoDateTime.nullable().optional(),
      seats: z.number().int().min(1).max(10).nullable().optional(),
      photoFileIds: z.array(id).max(6).default([]),
      expiresInDays: z.number().int().min(1).max(60).default(14),
    }),
  }),
  close: endpoint<Ok>()({ method: "POST", path: "/listings/:id/close", input: z.object({ id }) }),
};
