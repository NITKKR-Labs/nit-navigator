import { api, type ClubDetail, type ClubSummary, type EventView, type RecruitmentFormView } from "@nav/contracts";
import { hasRole, slugify } from "@nav/core";
import { and, eq, schema, sql, type DbOrTx } from "@nav/db";
import { enqueue, notifyUsers, publish, randomCode, randomToken } from "@nav/server";
import { audit, requireActor, type Ctx, type SessionActor } from "../context";
import { badRequest, conflict, forbidden, isUniqueViolation, must, notFound } from "../http";
import { implement } from "../route";
import { inList } from "../sqlh";
import { fileUrls, isoReq, userMini, userMinis } from "../views";

// ───────────── permissions ─────────────

export async function isClubCoordinator(db: DbOrTx, a: SessionActor, clubId: string): Promise<boolean> {
  if (hasRole(a, "club_coordinator", { type: "club", id: clubId })) return true;
  const [r] = await db.execute<{ ok: boolean }>(
    sql`select exists(select 1 from club_members where club_id = ${clubId} and user_id = ${a.id} and role = 'coordinator') as ok`,
  );
  return Boolean(r?.ok);
}

async function canManageEvent(db: DbOrTx, a: SessionActor, ev: { organizerId: string; clubId: string | null }) {
  if (ev.organizerId === a.id || hasRole(a, "super_admin")) return true;
  if (ev.clubId && (await isClubCoordinator(db, a, ev.clubId))) return true;
  return false;
}

/** Who may create events: club coordinators (for their club), faculty, dept admins, placement, super admins. */
async function assertCanCreateEvent(db: DbOrTx, a: SessionActor, clubId: string | null | undefined, category: string) {
  if (clubId) {
    if (!(await isClubCoordinator(db, a, clubId))) throw forbidden("Only the club's coordinators can post its events.");
    return;
  }
  if (category === "placement" && hasRole(a, "placement_coordinator")) return;
  if (hasRole(a, ["dept_admin", "faculty", "super_admin", "placement_coordinator", "hostel_warden"])) return;
  throw forbidden("Pick your club for this event.");
}

// ───────────── views ─────────────

export async function eventViews(db: DbOrTx, a: SessionActor, ids: string[]): Promise<EventView[]> {
  if (!ids.length) return [];
  const rows = await db.execute<{
    id: string;
    title: string;
    description: string;
    category: string;
    club_id: string | null;
    club_slug: string | null;
    club_name: string | null;
    organizer_id: string;
    starts_at: Date;
    ends_at: Date;
    venue: string | null;
    room_id: string | null;
    room_code: string | null;
    building_id: string | null;
    building_name: string | null;
    lat: number | null;
    lng: number | null;
    capacity: number | null;
    rsvp_required: boolean;
    is_public: boolean;
    cover_file_id: string | null;
    status: EventView["status"];
    going: number;
    interested: number;
    checked_in: number;
    my_status: string | null;
    my_ticket: string | null;
    my_checked_in: boolean;
  }>(sql`
    select e.id, e.title, e.description, e.category, e.club_id, c.slug as club_slug, c.name as club_name, e.organizer_id,
      e.starts_at, e.ends_at, e.venue, e.room_id, r.code as room_code,
      coalesce(e.building_id, r.building_id) as building_id, b.name as building_name, b.lat, b.lng,
      e.capacity, e.rsvp_required, e.is_public, e.cover_file_id, e.status,
      (select count(*) from rsvps x where x.event_id = e.id and x.status = 'going')::int as going,
      (select count(*) from rsvps x where x.event_id = e.id and x.status = 'interested')::int as interested,
      (select count(*) from checkins x where x.event_id = e.id)::int as checked_in,
      my.status::text as my_status, my.ticket_code as my_ticket,
      exists(select 1 from checkins ci where ci.event_id = e.id and ci.user_id = ${a.id}) as my_checked_in
    from events e
    left join clubs c on c.id = e.club_id
    left join rooms r on r.id = e.room_id
    left join buildings b on b.id = coalesce(e.building_id, r.building_id)
    left join rsvps my on my.event_id = e.id and my.user_id = ${a.id}
    where e.id in ${inList(ids)}`);
  const [minis, covers] = await Promise.all([userMinis(db, rows.map((r) => r.organizer_id)), fileUrls(db, rows.map((r) => r.cover_file_id))]);
  const coordClubs = new Set(
    (await db.execute<{ club_id: string }>(sql`select club_id from club_members where user_id = ${a.id} and role = 'coordinator'`)).map((r) => r.club_id),
  );
  const byId = new Map(rows.map((r) => [r.id, r]));
  return ids.flatMap((id) => {
    const r = byId.get(id);
    if (!r) return [];
    const canManage =
      r.organizer_id === a.id ||
      hasRole(a, "super_admin") ||
      Boolean(r.club_id && (coordClubs.has(r.club_id) || hasRole(a, "club_coordinator", { type: "club", id: r.club_id })));
    return [
      {
        id: r.id,
        title: r.title,
        description: r.description,
        category: r.category,
        club: r.club_id ? { id: r.club_id, slug: r.club_slug as string, name: r.club_name as string } : null,
        organizer: minis.get(r.organizer_id) ?? { id: r.organizer_id, name: "Organiser", avatarUrl: null, subtitle: null },
        startsAt: isoReq(r.starts_at),
        endsAt: isoReq(r.ends_at),
        venue: r.venue,
        room: r.room_id ? { id: r.room_id, code: r.room_code as string } : null,
        building: r.building_id ? { id: r.building_id, name: r.building_name as string, lat: Number(r.lat), lng: Number(r.lng) } : null,
        capacity: r.capacity,
        rsvpRequired: r.rsvp_required,
        isPublic: r.is_public,
        coverUrl: r.cover_file_id ? (covers.get(r.cover_file_id) ?? null) : null,
        status: r.status,
        counts: { going: r.going, interested: r.interested, checkedIn: r.checked_in },
        myRsvp: r.my_status && r.my_ticket ? { status: r.my_status as "going" | "interested" | "not_going", ticketCode: r.my_ticket } : null,
        myCheckedIn: r.my_checked_in,
        canManage,
      },
    ];
  });
}

async function eventFor(ctx: Ctx, id: string) {
  const a = requireActor(ctx);
  const [e] = await ctx.db.select().from(schema.events).where(eq(schema.events.id, id)).limit(1);
  const ev = must(e, "Event");
  if (!ev.isPublic && !(await canManageEvent(ctx.db, a, ev))) {
    const member = ev.clubId
      ? await ctx.db.execute<{ ok: boolean }>(sql`select exists(select 1 from club_members where club_id = ${ev.clubId} and user_id = ${a.id}) as ok`)
      : [];
    if (!member[0]?.ok) throw notFound("Event");
  }
  return { a, ev };
}

async function clubSummaries(db: DbOrTx, a: SessionActor, where: ReturnType<typeof sql>): Promise<ClubSummary[]> {
  const rows = await db.execute<{
    id: string;
    slug: string;
    name: string;
    tagline: string | null;
    category: string;
    logo_file_id: string | null;
    is_recruiting: boolean;
    member_count: number;
    my_role: ClubSummary["myRole"];
  }>(sql`
    select c.id, c.slug, c.name, c.tagline, c.category, c.logo_file_id, c.is_recruiting,
      (select count(*) from club_members m where m.club_id = c.id)::int as member_count,
      (select role::text from club_members m where m.club_id = c.id and m.user_id = ${a.id}) as my_role
    from clubs c where ${where} order by c.name`);
  const logos = await fileUrls(db, rows.map((r) => r.logo_file_id));
  return rows.map((r) => ({
    id: r.id,
    slug: r.slug,
    name: r.name,
    tagline: r.tagline,
    category: r.category,
    logoUrl: r.logo_file_id ? (logos.get(r.logo_file_id) ?? null) : null,
    isRecruiting: r.is_recruiting,
    memberCount: r.member_count,
    myRole: r.my_role,
  }));
}

async function formViews(db: DbOrTx, a: SessionActor, where: ReturnType<typeof sql>, includeCounts: boolean): Promise<RecruitmentFormView[]> {
  const rows = await db.execute<{
    id: string;
    club_id: string;
    club_name: string;
    title: string;
    description: string | null;
    questions: RecruitmentFormView["questions"];
    opens_at: Date;
    closes_at: Date;
    my_status: string | null;
    my_submitted: Date | null;
    responses: number;
  }>(sql`
    select f.id, f.club_id, c.name as club_name, f.title, f.description, f.questions, f.opens_at, f.closes_at,
      r.status::text as my_status, r.submitted_at as my_submitted,
      (select count(*) from form_responses x where x.form_id = f.id)::int as responses
    from recruitment_forms f join clubs c on c.id = f.club_id
    left join form_responses r on r.form_id = f.id and r.user_id = ${a.id}
    where ${where} order by f.closes_at desc`);
  const now = Date.now();
  return rows.map((r) => ({
    id: r.id,
    clubId: r.club_id,
    clubName: r.club_name,
    title: r.title,
    description: r.description,
    questions: r.questions,
    opensAt: isoReq(r.opens_at),
    closesAt: isoReq(r.closes_at),
    isOpen: new Date(r.opens_at).getTime() <= now && now < new Date(r.closes_at).getTime(),
    myResponse: r.my_status && r.my_submitted ? { status: r.my_status, submittedAt: isoReq(r.my_submitted) } : null,
    responseCount: includeCounts ? r.responses : null,
  }));
}

async function formForCoordinator(ctx: Ctx, formId: string) {
  const a = requireActor(ctx);
  const [f] = await ctx.db.select().from(schema.recruitmentForms).where(eq(schema.recruitmentForms.id, formId)).limit(1);
  const form = must(f, "Form");
  if (!(await isClubCoordinator(ctx.db, a, form.clubId))) throw forbidden();
  return { a, form };
}

// ───────────── handlers ─────────────

export const eventsModule = [
  implement(api.events.list, async (input, ctx) => {
    const a = requireActor(ctx);
    const conds = [sql`(e.status = 'published' or e.organizer_id = ${a.id})`];
    conds.push(input.from ? sql`e.ends_at >= ${input.from}` : sql`e.ends_at >= now() - interval '6 hours'`);
    if (input.to) conds.push(sql`e.starts_at <= ${input.to}`);
    if (input.category) conds.push(sql`e.category = ${input.category}`);
    if (input.clubId) conds.push(sql`e.club_id = ${input.clubId}`);
    if (input.mine) conds.push(sql`exists(select 1 from rsvps x where x.event_id = e.id and x.user_id = ${a.id} and x.status <> 'not_going')`);
    conds.push(sql`(e.is_public or e.organizer_id = ${a.id} or exists(select 1 from club_members m where m.club_id = e.club_id and m.user_id = ${a.id}))`);
    const rows = await ctx.db.execute<{ id: string }>(sql`select e.id from events e where ${sql.join(conds, sql` and `)} order by e.starts_at limit ${input.limit}`);
    return eventViews(ctx.db, a, rows.map((r) => r.id));
  }),

  implement(api.events.get, async (input, ctx) => {
    const { a } = await eventFor(ctx, input.id);
    return must((await eventViews(ctx.db, a, [input.id]))[0]);
  }),

  implement(api.events.create, async (input, ctx) => {
    const a = requireActor(ctx);
    await assertCanCreateEvent(ctx.db, a, input.clubId, input.category);
    if (new Date(input.endsAt) <= new Date(input.startsAt)) throw badRequest("The event must end after it starts.");
    const id = await ctx.db.transaction(async (tx) => {
      const [e] = await tx
        .insert(schema.events)
        .values({
          ...input,
          clubId: input.clubId ?? null,
          venue: input.venue ?? null,
          roomId: input.roomId ?? null,
          buildingId: input.buildingId ?? null,
          capacity: input.capacity ?? null,
          coverFileId: input.coverFileId ?? null,
          startsAt: new Date(input.startsAt),
          endsAt: new Date(input.endsAt),
          organizerId: a.id,
          checkinSecret: randomToken(12),
        })
        .returning();
      const ev = must(e);
      if (ev.status === "published" && ev.clubId) {
        const members = await tx.execute<{ user_id: string }>(sql`select user_id from club_members where club_id = ${ev.clubId} and user_id <> ${a.id}`);
        await notifyUsers(tx, members.map((m) => m.user_id), {
          kind: "event.created",
          title: `New event: ${ev.title}`,
          body: new Date(ev.startsAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" }),
          data: { route: `/events/${ev.id}`, category: "club" },
        });
      }
      await audit(tx, a, "event.create", "event", ev.id, { title: ev.title });
      return ev.id;
    });
    return must((await eventViews(ctx.db, a, [id]))[0]);
  }),

  implement(api.events.update, async (input, ctx) => {
    const { a, ev } = await eventFor(ctx, input.id);
    if (!(await canManageEvent(ctx.db, a, ev))) throw forbidden();
    const { id, startsAt, endsAt, ...rest } = input;
    const patch: Partial<typeof schema.events.$inferInsert> = { ...rest };
    if (startsAt) patch.startsAt = new Date(startsAt);
    if (endsAt) patch.endsAt = new Date(endsAt);
    if ((patch.endsAt ?? ev.endsAt) <= (patch.startsAt ?? ev.startsAt)) throw badRequest("The event must end after it starts.");
    await ctx.db.transaction(async (tx) => {
      await tx.update(schema.events).set(patch).where(eq(schema.events.id, id));
      if (startsAt || input.venue !== undefined || input.roomId !== undefined) {
        const going = await tx.execute<{ user_id: string }>(sql`select user_id from rsvps where event_id = ${id} and status <> 'not_going'`);
        await notifyUsers(tx, going.map((g) => g.user_id), {
          kind: "event.updated",
          title: `Update: ${input.title ?? ev.title}`,
          body: "Time or venue changed. Tap for details.",
          data: { route: `/events/${id}`, category: "club" },
        });
      }
      await audit(tx, a, "event.update", "event", id, rest);
    });
    return must((await eventViews(ctx.db, a, [id]))[0]);
  }),

  implement(api.events.cancel, async (input, ctx) => {
    const { a, ev } = await eventFor(ctx, input.id);
    if (!(await canManageEvent(ctx.db, a, ev))) throw forbidden();
    await ctx.db.transaction(async (tx) => {
      await tx.update(schema.events).set({ status: "cancelled" }).where(eq(schema.events.id, ev.id));
      const going = await tx.execute<{ user_id: string }>(sql`select user_id from rsvps where event_id = ${ev.id} and status <> 'not_going'`);
      await notifyUsers(tx, going.map((g) => g.user_id), { kind: "event.cancelled", title: `Cancelled: ${ev.title}`, data: { route: `/events/${ev.id}`, category: "club" } });
      await audit(tx, a, "event.cancel", "event", ev.id);
    });
    return { ok: true };
  }),

  implement(api.events.rsvp, async (input, ctx) => {
    const { a, ev } = await eventFor(ctx, input.id);
    if (ev.status !== "published") throw badRequest("This event isn't open for RSVPs.");
    if (ev.endsAt < new Date()) throw badRequest("This event has ended.");
    await ctx.db.transaction(async (tx) => {
      if (input.status === "going" && ev.capacity) {
        const [c] = await tx.execute<{ n: number }>(
          sql`select count(*)::int as n from rsvps where event_id = ${ev.id} and status = 'going' and user_id <> ${a.id}`,
        );
        if ((c?.n ?? 0) >= ev.capacity) throw conflict("This event is full.");
      }
      await tx
        .insert(schema.rsvps)
        .values({ eventId: ev.id, userId: a.id, status: input.status, ticketCode: randomCode(10) })
        .onConflictDoUpdate({ target: [schema.rsvps.eventId, schema.rsvps.userId], set: { status: input.status } });
    });
    return must((await eventViews(ctx.db, a, [ev.id]))[0]);
  }),

  implement(api.events.selfCheckin, async (input, ctx) => {
    const { a, ev } = await eventFor(ctx, input.id);
    const secret = input.secret.includes(":") ? (input.secret.split(":").pop() as string) : input.secret;
    if (secret !== ev.checkinSecret) throw badRequest("That check-in code isn't for this event.");
    const now = Date.now();
    if (now < ev.startsAt.getTime() - 60 * 60_000 || now > ev.endsAt.getTime() + 30 * 60_000) throw badRequest("Check-in is open from an hour before the event until it ends.");
    await ctx.db.transaction(async (tx) => {
      await tx.insert(schema.checkins).values({ eventId: ev.id, userId: a.id }).onConflictDoNothing();
      await tx
        .insert(schema.rsvps)
        .values({ eventId: ev.id, userId: a.id, status: "going", ticketCode: randomCode(10) })
        .onConflictDoNothing();
      const [c] = await tx.execute<{ n: number }>(sql`select count(*)::int as n from checkins where event_id = ${ev.id}`);
      await publish(tx, `event:${ev.id}`, "event.checkin", { eventId: ev.id, checkedIn: c?.n ?? 0 });
    });
    return must((await eventViews(ctx.db, a, [ev.id]))[0]);
  }),

  implement(api.events.scanTicket, async (input, ctx) => {
    const { a, ev } = await eventFor(ctx, input.id);
    if (!(await canManageEvent(ctx.db, a, ev))) throw forbidden("Only organisers can scan tickets.");
    const code = input.ticketCode.replace(/^nav:tkt:/, "").trim().toUpperCase();
    const [r] = await ctx.db.select().from(schema.rsvps).where(and(eq(schema.rsvps.eventId, ev.id), eq(schema.rsvps.ticketCode, code))).limit(1);
    if (!r) throw notFound("Ticket for this event");
    const inserted = await ctx.db.transaction(async (tx) => {
      const res = await tx.insert(schema.checkins).values({ eventId: ev.id, userId: r.userId, checkedInBy: a.id }).onConflictDoNothing().returning();
      const [c] = await tx.execute<{ n: number }>(sql`select count(*)::int as n from checkins where event_id = ${ev.id}`);
      await publish(tx, `event:${ev.id}`, "event.checkin", { eventId: ev.id, checkedIn: c?.n ?? 0 });
      return res.length > 0;
    });
    return { user: await userMini(ctx.db, r.userId), alreadyCheckedIn: !inserted };
  }),

  implement(api.events.attendees, async (input, ctx) => {
    const { a, ev } = await eventFor(ctx, input.id);
    if (!(await canManageEvent(ctx.db, a, ev))) throw forbidden();
    const rows = await ctx.db.execute<{ user_id: string; roll_no: string | null; status: "going" | "interested" | "not_going"; ticket_code: string; checked_in_at: Date | null }>(sql`
      select r.user_id, u.roll_no, r.status, r.ticket_code, c.checked_in_at
      from rsvps r join users u on u.id = r.user_id left join checkins c on c.event_id = r.event_id and c.user_id = r.user_id
      where r.event_id = ${ev.id} order by c.checked_in_at nulls last, u.name`);
    const minis = await userMinis(ctx.db, rows.map((r) => r.user_id));
    return rows.map((r) => ({
      user: { ...(minis.get(r.user_id) ?? { id: r.user_id, name: "Student", avatarUrl: null, subtitle: null }), rollNo: r.roll_no },
      status: r.status,
      ticketCode: r.ticket_code,
      checkedInAt: r.checked_in_at ? isoReq(r.checked_in_at) : null,
    }));
  }),

  implement(api.events.checkinCode, async (input, ctx) => {
    const { a, ev } = await eventFor(ctx, input.id);
    if (!(await canManageEvent(ctx.db, a, ev))) throw forbidden();
    return { payload: `nav:evt:${ev.id}:${ev.checkinSecret}` };
  }),

  implement(api.events.issueCertificates, async (input, ctx) => {
    const { a, ev } = await eventFor(ctx, input.id);
    if (!(await canManageEvent(ctx.db, a, ev))) throw forbidden();
    if (ev.endsAt > new Date()) throw badRequest("Issue certificates after the event ends.");
    const rows = await ctx.db.execute<{ user_id: string }>(sql`
      select c.user_id from checkins c where c.event_id = ${ev.id}
      and not exists (select 1 from issued_documents d where d.holder_id = c.user_id and d.kind = 'event_certificate' and d.title = ${`Certificate of Participation · ${ev.title}`})`);
    await ctx.db.transaction(async (tx) => {
      for (const r of rows) {
        await enqueue(tx, "document.issue", { template: "event_certificate", eventId: ev.id, holderId: r.user_id }, { dedupeKey: `cert:${ev.id}:${r.user_id}` });
      }
      await audit(tx, a, "event.certificates", "event", ev.id, { queued: rows.length });
    });
    return { queued: rows.length };
  }),

  // ───────────── clubs ─────────────
  implement(api.clubs.list, async (_input, ctx) => clubSummaries(ctx.db, requireActor(ctx), sql`true`)),

  implement(api.clubs.get, async (input, ctx) => {
    const a = requireActor(ctx);
    const [summary] = await clubSummaries(ctx.db, a, sql`c.slug = ${input.slug}`);
    const s = must(summary, "Club");
    const [c] = await ctx.db.select().from(schema.clubs).where(eq(schema.clubs.id, s.id)).limit(1);
    const club = must(c);
    const core = await ctx.db.execute<{ user_id: string; role: "core" | "coordinator"; title: string | null }>(sql`
      select user_id, role, title from club_members where club_id = ${club.id} and role in ('core', 'coordinator') order by role desc, joined_at`);
    const minis = await userMinis(ctx.db, [...core.map((m) => m.user_id), club.facultyAdvisorId]);
    const evRows = await ctx.db.execute<{ id: string }>(sql`
      select id from events where club_id = ${club.id} and status = 'published' and ends_at >= now() order by starts_at limit 10`);
    const canManage = await isClubCoordinator(ctx.db, a, club.id);
    const detail: ClubDetail = {
      ...s,
      description: club.description,
      links: club.links,
      facultyAdvisor: club.facultyAdvisorId ? (minis.get(club.facultyAdvisorId) ?? null) : null,
      core: core.flatMap((m) => {
        const u = minis.get(m.user_id);
        return u ? [{ user: u, role: m.role, title: m.title }] : [];
      }),
      upcomingEvents: await eventViews(ctx.db, a, evRows.map((r) => r.id)),
      forms: await formViews(ctx.db, a, sql`f.club_id = ${club.id} ${canManage ? sql`` : sql`and f.opens_at <= now() and f.closes_at > now() - interval '7 days'`}`, canManage),
      canManage,
    };
    return detail;
  }),

  implement(api.clubs.create, async (input, ctx) => {
    const a = requireActor(ctx);
    if (!hasRole(a, ["super_admin", "dept_admin"])) throw forbidden("Clubs are registered by the administration.");
    const slug = input.slug ?? slugify(input.name);
    try {
      const id = await ctx.db.transaction(async (tx) => {
        const [c] = await tx
          .insert(schema.clubs)
          .values({
            slug,
            name: input.name,
            tagline: input.tagline ?? null,
            description: input.description ?? null,
            category: input.category,
            departmentId: input.departmentId ?? null,
            facultyAdvisorId: input.facultyAdvisorId ?? null,
          })
          .returning();
        const club = must(c);
        for (const uid of input.coordinatorIds) {
          await tx.insert(schema.clubMembers).values({ clubId: club.id, userId: uid, role: "coordinator" }).onConflictDoNothing();
          await tx.insert(schema.userRoles).values({ userId: uid, role: "club_coordinator", scopeType: "club", scopeId: club.id, grantedBy: a.id }).onConflictDoNothing();
        }
        await enqueue(tx, "channels.sync", {}, { dedupeKey: `channels:${Date.now()}` });
        await audit(tx, a, "club.create", "club", club.id, { name: club.name });
        return club.id;
      });
      return must((await clubSummaries(ctx.db, a, sql`c.id = ${id}`))[0]);
    } catch (err) {
      if (isUniqueViolation(err)) throw conflict("A club with that name already exists.");
      throw err;
    }
  }),

  implement(api.clubs.update, async (input, ctx) => {
    const a = requireActor(ctx);
    if (!(await isClubCoordinator(ctx.db, a, input.id))) throw forbidden();
    const { id, ...patch } = input;
    await ctx.db.update(schema.clubs).set(patch).where(eq(schema.clubs.id, id));
    await audit(ctx.db, a, "club.update", "club", id, patch);
    return must((await clubSummaries(ctx.db, a, sql`c.id = ${id}`))[0], "Club");
  }),

  implement(api.clubs.members, async (input, ctx) => {
    const a = requireActor(ctx);
    if (!(await isClubCoordinator(ctx.db, a, input.id))) throw forbidden();
    const rows = await ctx.db.execute<{ user_id: string; email: string; role: "member" | "core" | "coordinator"; title: string | null; joined_at: Date }>(sql`
      select m.user_id, u.email, m.role, m.title, m.joined_at from club_members m join users u on u.id = m.user_id
      where m.club_id = ${input.id} order by m.role desc, u.name`);
    const minis = await userMinis(ctx.db, rows.map((r) => r.user_id));
    return rows.map((r) => ({
      user: { ...(minis.get(r.user_id) ?? { id: r.user_id, name: "Member", avatarUrl: null, subtitle: null }), email: r.email },
      role: r.role,
      title: r.title,
      joinedAt: isoReq(r.joined_at),
    }));
  }),

  implement(api.clubs.addMember, async (input, ctx) => {
    const a = requireActor(ctx);
    if (!(await isClubCoordinator(ctx.db, a, input.id))) throw forbidden();
    await ctx.db.transaction(async (tx) => {
      await tx
        .insert(schema.clubMembers)
        .values({ clubId: input.id, userId: input.userId, role: input.role, title: input.title ?? null })
        .onConflictDoUpdate({ target: [schema.clubMembers.clubId, schema.clubMembers.userId], set: { role: input.role, title: input.title ?? null } });
      if (input.role === "coordinator") {
        await tx.insert(schema.userRoles).values({ userId: input.userId, role: "club_coordinator", scopeType: "club", scopeId: input.id, grantedBy: a.id }).onConflictDoNothing();
      }
      await tx.execute(sql`
        insert into channel_members (channel_id, user_id, role)
        select ch.id, ${input.userId}, case when ${input.role} in ('core','coordinator') then 'moderator'::channel_member_role else 'member'::channel_member_role end
        from channels ch where ch.kind = 'club' and ch.scope_id = ${input.id}
        on conflict (channel_id, user_id) do update set role = excluded.role`);
      await audit(tx, a, "club.member.add", "club", input.id, { userId: input.userId, role: input.role });
    });
    return { ok: true };
  }),

  implement(api.clubs.removeMember, async (input, ctx) => {
    const a = requireActor(ctx);
    if (!(await isClubCoordinator(ctx.db, a, input.id))) throw forbidden();
    await ctx.db.transaction(async (tx) => {
      await tx.delete(schema.clubMembers).where(and(eq(schema.clubMembers.clubId, input.id), eq(schema.clubMembers.userId, input.userId)));
      await tx.execute(sql`delete from user_roles where user_id = ${input.userId} and role = 'club_coordinator' and scope_id = ${input.id}`);
      await tx.execute(sql`delete from channel_members where user_id = ${input.userId} and channel_id in (select id from channels where kind = 'club' and scope_id = ${input.id})`);
      await audit(tx, a, "club.member.remove", "club", input.id, { userId: input.userId });
    });
    return { ok: true };
  }),

  implement(api.clubs.createForm, async (input, ctx) => {
    const a = requireActor(ctx);
    if (!(await isClubCoordinator(ctx.db, a, input.id))) throw forbidden();
    if (new Date(input.closesAt) <= new Date(input.opensAt)) throw badRequest("The form must close after it opens.");
    const ids = new Set(input.questions.map((q) => q.id));
    if (ids.size !== input.questions.length) throw badRequest("Question ids must be unique.");
    const [f] = await ctx.db
      .insert(schema.recruitmentForms)
      .values({
        clubId: input.id,
        title: input.title,
        description: input.description ?? null,
        questions: input.questions,
        opensAt: new Date(input.opensAt),
        closesAt: new Date(input.closesAt),
        createdBy: a.id,
      })
      .returning();
    await ctx.db.update(schema.clubs).set({ isRecruiting: true }).where(eq(schema.clubs.id, input.id));
    await audit(ctx.db, a, "club.form.create", "recruitment_form", must(f).id);
    return must((await formViews(ctx.db, a, sql`f.id = ${must(f).id}`, true))[0]);
  }),

  implement(api.forms.get, async (input, ctx) => {
    const a = requireActor(ctx);
    const [f] = await ctx.db.select().from(schema.recruitmentForms).where(eq(schema.recruitmentForms.id, input.id)).limit(1);
    const form = must(f, "Form");
    const manage = await isClubCoordinator(ctx.db, a, form.clubId);
    return must((await formViews(ctx.db, a, sql`f.id = ${input.id}`, manage))[0]);
  }),

  implement(api.forms.submit, async (input, ctx) => {
    const a = requireActor(ctx);
    const [f] = await ctx.db.select().from(schema.recruitmentForms).where(eq(schema.recruitmentForms.id, input.id)).limit(1);
    const form = must(f, "Form");
    const now = new Date();
    if (now < form.opensAt || now > form.closesAt) throw badRequest("This form is not accepting responses.");
    for (const q of form.questions) {
      const v = input.answers[q.id];
      const empty = v === undefined || (Array.isArray(v) ? v.length === 0 : v.trim() === "");
      if (q.required && empty) throw badRequest(`Answer "${q.label}".`);
      if (!empty && (q.type === "choice" || q.type === "multi") && q.options) {
        const vals = Array.isArray(v) ? v : [v as string];
        if (vals.some((x) => !q.options?.includes(x))) throw badRequest(`Pick a listed option for "${q.label}".`);
      }
    }
    const answers = Object.fromEntries(Object.entries(input.answers).filter(([k]) => form.questions.some((q) => q.id === k)));
    await ctx.db
      .insert(schema.formResponses)
      .values({ formId: form.id, userId: a.id, answers })
      .onConflictDoUpdate({ target: [schema.formResponses.formId, schema.formResponses.userId], set: { answers, submittedAt: now } });
    return { ok: true };
  }),

  implement(api.forms.responses, async (input, ctx) => {
    const { form } = await formForCoordinator(ctx, input.id);
    const rows = await ctx.db.execute<{
      id: string;
      user_id: string;
      roll_no: string | null;
      email: string;
      answers: Record<string, string | string[]>;
      status: "submitted" | "shortlisted" | "selected" | "rejected";
      submitted_at: Date;
    }>(sql`
      select r.id, r.user_id, u.roll_no, u.email, r.answers, r.status, r.submitted_at
      from form_responses r join users u on u.id = r.user_id where r.form_id = ${form.id} order by r.submitted_at`);
    const minis = await userMinis(ctx.db, rows.map((r) => r.user_id));
    return rows.map((r) => ({
      id: r.id,
      user: { ...(minis.get(r.user_id) ?? { id: r.user_id, name: "Student", avatarUrl: null, subtitle: null }), rollNo: r.roll_no, email: r.email },
      answers: r.answers,
      status: r.status,
      submittedAt: isoReq(r.submitted_at),
    }));
  }),

  implement(api.forms.setStatus, async (input, ctx) => {
    const a = requireActor(ctx);
    const [r] = await ctx.db
      .select({ r: schema.formResponses, f: schema.recruitmentForms, clubName: schema.clubs.name })
      .from(schema.formResponses)
      .innerJoin(schema.recruitmentForms, eq(schema.recruitmentForms.id, schema.formResponses.formId))
      .innerJoin(schema.clubs, eq(schema.clubs.id, schema.recruitmentForms.clubId))
      .where(eq(schema.formResponses.id, input.id))
      .limit(1);
    const row = must(r, "Response");
    if (!(await isClubCoordinator(ctx.db, a, row.f.clubId))) throw forbidden();
    await ctx.db.transaction(async (tx) => {
      await tx.update(schema.formResponses).set({ status: input.status }).where(eq(schema.formResponses.id, input.id));
      if (input.status === "selected") {
        await tx.insert(schema.clubMembers).values({ clubId: row.f.clubId, userId: row.r.userId, role: "member" }).onConflictDoNothing();
        await tx.execute(sql`
          insert into channel_members (channel_id, user_id) select id, ${row.r.userId} from channels where kind = 'club' and scope_id = ${row.f.clubId}
          on conflict do nothing`);
      }
      if (input.status !== "submitted") {
        const msg = { shortlisted: "You've been shortlisted", selected: "You're in! Welcome to the club", rejected: "Your application status was updated" }[input.status];
        await notifyUsers(tx, [row.r.userId], { kind: "club.application", title: `${row.clubName}: ${msg}`, data: { route: `/clubs`, category: "club" } });
      }
      await audit(tx, a, "club.form.status", "form_response", input.id, { status: input.status });
    });
    return { ok: true };
  }),
];
