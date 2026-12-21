import { api, type ComplaintView, type FacultyView, type GrievanceView, type MealView, type RequestTypeView, type RequestView } from "@nav/contracts";
import { ROLE_LABELS, afterDecision, campusDate, campusTime, canDecideStep, hasRole, isoWeekday, addDays, type ApprovalStep } from "@nav/core";
import { and, eq, schema, sql, type DbOrTx, type Tx } from "@nav/db";
import { documentVerifyUrl, enqueue, notifyUsers, randomCode, storage } from "@nav/server";
import { asAuthorized, asSelf, audit, requireActor, type Ctx, type SessionActor } from "../context";
import { badRequest, conflict, forbidden, isUniqueViolation, must, notFound } from "../http";
import { implement } from "../route";
import { inList } from "../sqlh";
import { isoReq, userMini, userMinis } from "../views";

// ───────────── requests ─────────────

function typeView(t: typeof schema.requestTypes.$inferSelect): RequestTypeView {
  return {
    id: t.id,
    code: t.code,
    name: t.name,
    description: t.description,
    fields: t.fields,
    approvalChain: t.approvalChain,
    template: t.template,
    slaDays: t.slaDays,
    active: t.active,
  };
}

async function approverIds(tx: DbOrTx, step: ApprovalStep, departmentId: string | null): Promise<string[]> {
  const rows = await tx.execute<{ user_id: string }>(sql`
    select distinct user_id from user_roles
    where role = ${step.role}
      ${step.scope === "own_department" ? sql`and (scope_type = 'institute' or (scope_type = 'department' and scope_id = ${departmentId}))` : sql``}
    union select user_id from user_roles where role = 'super_admin'`);
  return rows.map((r) => r.user_id);
}

async function requestViews(tx: DbOrTx, actor: SessionActor, where: ReturnType<typeof sql>): Promise<RequestView[]> {
  const rows = await tx.execute<{
    id: string;
    type_id: string;
    code: string;
    name: string;
    chain: ApprovalStep[];
    requester_id: string;
    roll_no: string | null;
    department_id: string | null;
    data: Record<string, string | number>;
    status: RequestView["status"];
    current_step: number;
    created_at: Date;
    updated_at: Date;
  }>(sql`
    select r.id, t.id as type_id, t.code, t.name, t.approval_chain as chain, r.requester_id, u.roll_no, u.department_id,
           r.data, r.status, r.current_step, r.created_at, r.updated_at
    from requests r join request_types t on t.id = r.type_id join users u on u.id = r.requester_id
    where ${where} order by r.created_at desc limit 300`);
  if (!rows.length) return [];
  const ids = rows.map((r) => r.id);
  const steps = await tx.execute<{ request_id: string; step_index: number; decision: "approved" | "rejected"; decided_by: string; comment: string | null; decided_at: Date }>(sql`
    select request_id, step_index, decision, decided_by, comment, decided_at from request_steps where request_id in ${inList(ids)} order by decided_at`);
  const docs = await tx.execute<{ request_id: string; id: string; title: string; verify_token: string }>(sql`
    select request_id, id, title, verify_token from issued_documents where request_id in ${inList(ids)} and revoked_at is null`);
  const minis = await userMinis(tx, [...rows.map((r) => r.requester_id), ...steps.map((s) => s.decided_by)]);
  return rows.map((r) => {
    const doc = docs.find((d) => d.request_id === r.id);
    const open = r.status === "submitted" || r.status === "in_review";
    return {
      id: r.id,
      type: { id: r.type_id, code: r.code, name: r.name },
      requester: { ...(minis.get(r.requester_id) ?? { id: r.requester_id, name: "Student", avatarUrl: null, subtitle: null }), rollNo: r.roll_no },
      data: r.data,
      status: r.status,
      currentStep: r.current_step,
      steps: r.chain.map((step, index) => {
        const d = [...steps].reverse().find((s) => s.request_id === r.id && s.step_index === index);
        return {
          index,
          role: step.role,
          label: `${ROLE_LABELS[step.role]}${step.scope === "own_department" ? " (your department)" : ""}`,
          decision: d?.decision ?? null,
          decidedBy: d ? (minis.get(d.decided_by) ?? null) : null,
          comment: d?.comment ?? null,
          decidedAt: d ? isoReq(d.decided_at) : null,
        };
      }),
      document: doc ? { id: doc.id, title: doc.title, verifyUrl: documentVerifyUrl(doc.verify_token) } : null,
      createdAt: isoReq(r.created_at),
      updatedAt: isoReq(r.updated_at),
      canDecide: open && canDecideStep(actor, r.chain, r.current_step, r.department_id),
      canCancel: open && r.requester_id === actor.id,
    };
  });
}

async function loadRequest(tx: Tx, id: string) {
  const [row] = await tx
    .select({ r: schema.requests, t: schema.requestTypes, dept: schema.users.departmentId, name: schema.users.name })
    .from(schema.requests)
    .innerJoin(schema.requestTypes, eq(schema.requestTypes.id, schema.requests.typeId))
    .innerJoin(schema.users, eq(schema.users.id, schema.requests.requesterId))
    .where(eq(schema.requests.id, id))
    .limit(1);
  return must(row, "Request");
}

// ───────────── hostel ─────────────

function canWarden(a: SessionActor, hostel: string) {
  return hasRole(a, "hostel_warden", { type: "hostel", key: hostel });
}

export async function mealViews(db: DbOrTx, a: SessionActor, hostel: string, from: string, to: string): Promise<MealView[]> {
  const rows = await db.execute<{ id: string; hostel: string; date: string; meal: MealView["meal"]; items: string[]; avg: string | null; n: number; mine: number | null }>(sql`
    select m.id, m.hostel, m.date::text, m.meal, m.items,
      (select avg(rating) from mess_ratings r where r.menu_id = m.id) as avg,
      (select count(*) from mess_ratings r where r.menu_id = m.id)::int as n,
      (select rating from mess_ratings r where r.menu_id = m.id and r.user_id = ${a.id}) as mine
    from mess_menus m where m.hostel = ${hostel} and m.date between ${from} and ${to}
    order by m.date, array_position(array['breakfast','lunch','snacks','dinner']::meal[], m.meal)`);
  return rows.map((r) => ({
    id: r.id,
    hostel: r.hostel,
    date: r.date,
    meal: r.meal,
    items: r.items,
    avgRating: r.avg == null ? null : Math.round(Number(r.avg) * 10) / 10,
    ratingCount: r.n,
    myRating: r.mine,
  }));
}

async function complaintViews(db: DbOrTx, where: ReturnType<typeof sql>): Promise<ComplaintView[]> {
  const rows = await db.select().from(schema.hostelComplaints).where(where).orderBy(sql`${schema.hostelComplaints.createdAt} desc`).limit(300);
  const minis = await userMinis(db, rows.map((r) => r.reporterId));
  return rows.map((c) => ({
    id: c.id,
    hostel: c.hostel,
    room: c.room,
    category: c.category,
    description: c.description,
    status: c.status,
    reporter: minis.get(c.reporterId) ?? { id: c.reporterId, name: "Resident", avatarUrl: null, subtitle: null },
    assignedTo: c.assignedTo,
    resolutionNote: c.resolutionNote,
    createdAt: isoReq(c.createdAt),
    resolvedAt: c.resolvedAt ? isoReq(c.resolvedAt) : null,
  }));
}

// ───────────── grievances ─────────────

async function grievanceViews(db: DbOrTx, where: ReturnType<typeof sql>): Promise<GrievanceView[]> {
  const rows = await db.execute<{
    id: string;
    tracking_code: string;
    category: string;
    department_id: string | null;
    department_code: string | null;
    subject: string;
    body: string;
    is_anonymous: boolean;
    author_id: string | null;
    status: GrievanceView["status"];
    response: string | null;
    responded_at: Date | null;
    created_at: Date;
  }>(sql`
    select g.*, d.code as department_code from grievances g left join departments d on d.id = g.department_id
    where ${where} order by g.created_at desc limit 300`);
  const minis = await userMinis(db, rows.map((r) => r.author_id));
  return rows.map((g) => ({
    id: g.id,
    trackingCode: g.tracking_code,
    category: g.category,
    department: g.department_id ? { id: g.department_id, code: g.department_code as string } : null,
    subject: g.subject,
    body: g.body,
    isAnonymous: g.is_anonymous,
    author: g.author_id ? (minis.get(g.author_id) ?? null) : null,
    status: g.status,
    response: g.response,
    respondedAt: g.responded_at ? isoReq(g.responded_at) : null,
    createdAt: isoReq(g.created_at),
  }));
}

function grievanceScope(a: SessionActor) {
  if (hasRole(a, "super_admin")) return sql`true`;
  const depts = a.roles.filter((g) => g.role === "dept_admin" && g.scopeId).map((g) => g.scopeId as string);
  if (!depts.length) throw forbidden("Only the grievance cell can see grievances.");
  return sql`g.department_id in ${inList(depts)}`;
}

// ───────────── faculty ─────────────

async function facultyViews(db: DbOrTx, where: ReturnType<typeof sql>): Promise<FacultyView[]> {
  const today = campusDate();
  const now = campusTime();
  const rows = await db.execute<{
    id: string;
    email: string;
    department_id: string | null;
    department_code: string | null;
    status: FacultyView["status"] | null;
    note: string | null;
    cabin: string | null;
    office_hours: string | null;
    until: Date | null;
    updated_at: Date | null;
    now_course: string | null;
    now_room: string | null;
    now_end: string | null;
  }>(sql`
    select u.id, u.email, u.department_id, d.code as department_code,
      fs.status, fs.note, fs.cabin, fs.office_hours, fs.until, fs.updated_at,
      cls.code as now_course, cls.room as now_room, cls.end_time as now_end
    from users u
    join user_roles ur on ur.user_id = u.id and ur.role = 'faculty'
    left join departments d on d.id = u.department_id
    left join faculty_status fs on fs.user_id = u.id
    left join lateral (
      select c.code, r.code as room, t.end_time::text as end_time
      from teaching_assignments ta join timetable_slots t on t.offering_id = ta.offering_id
      join course_offerings o on o.id = t.offering_id join courses c on c.id = o.course_id left join rooms r on r.id = t.room_id
      where ta.faculty_id = u.id and o.is_active and t.day_of_week = ${isoWeekday(today)}
        and t.valid_from <= ${today} and t.valid_to >= ${today}
        and t.start_time <= ${now}::time and t.end_time > ${now}::time
        and not exists (select 1 from timetable_exceptions x where x.slot_id = t.id and x.date = ${today} and x.kind in ('cancelled', 'rescheduled'))
      limit 1) cls on true
    where u.status = 'active' and ${where}
    group by u.id, d.code, fs.user_id, cls.code, cls.room, cls.end_time
    order by u.name limit 300`);
  const minis = await userMinis(db, rows.map((r) => r.id));
  return rows.map((r) => {
    const expired = r.until && r.until < new Date();
    const derived: FacultyView["status"] = r.now_course ? "in_class" : expired || !r.status ? "away" : r.status;
    return {
      user: { ...(minis.get(r.id) ?? { id: r.id, name: "Faculty", avatarUrl: null, subtitle: null }), email: r.email },
      department: r.department_id ? { id: r.department_id, code: r.department_code as string } : null,
      status: r.status === "on_leave" && !expired ? "on_leave" : derived,
      note: expired ? null : r.note,
      cabin: r.cabin,
      officeHours: r.office_hours,
      until: r.until && !expired ? isoReq(r.until) : null,
      updatedAt: r.updated_at ? isoReq(r.updated_at) : null,
      // Someone on leave isn't teaching, whatever the timetable says.
      teachingNow: r.now_course && !(r.status === "on_leave" && !expired) ? { course: r.now_course, room: r.now_room, endTime: r.now_end as string } : null,
    };
  });
}

// ───────────── handlers ─────────────

export const servicesModule = [
  implement(api.requests.types, async (_input, ctx) => {
    const a = requireActor(ctx);
    const rows = await ctx.db
      .select()
      .from(schema.requestTypes)
      .where(hasRole(a, "super_admin") ? undefined : eq(schema.requestTypes.active, true))
      .orderBy(schema.requestTypes.name);
    return rows.map(typeView);
  }),

  implement(api.requests.createType, async (input, ctx) => {
    const a = requireActor(ctx);
    if (!hasRole(a, "super_admin")) throw forbidden();
    try {
      const [t] = await ctx.db.insert(schema.requestTypes).values({ ...input, description: input.description ?? null, template: input.template ?? null }).returning();
      await audit(ctx.db, a, "request_type.create", "request_type", must(t).id, { code: input.code });
      return typeView(must(t));
    } catch (err) {
      if (isUniqueViolation(err)) throw conflict("A request type with that code exists.");
      throw err;
    }
  }),

  implement(api.requests.updateType, async (input, ctx) => {
    const a = requireActor(ctx);
    if (!hasRole(a, "super_admin")) throw forbidden();
    const { id, ...patch } = input;
    const [t] = await ctx.db.update(schema.requestTypes).set(patch).where(eq(schema.requestTypes.id, id)).returning();
    await audit(ctx.db, a, "request_type.update", "request_type", id, patch);
    return typeView(must(t, "Request type"));
  }),

  implement(api.requests.create, async (input, ctx) => {
    const a = requireActor(ctx);
    const [t] = await ctx.db.select().from(schema.requestTypes).where(eq(schema.requestTypes.id, input.typeId)).limit(1);
    const type = must(t, "Request type");
    if (!type.active) throw badRequest("This request type is not available right now.");
    const data: Record<string, string | number> = {};
    for (const f of type.fields) {
      const v = input.data[f.id];
      const empty = v === undefined || v === "";
      if (f.required && empty) throw badRequest(`Fill in "${f.label}".`);
      if (empty) continue;
      if (f.type === "number" && Number.isNaN(Number(v))) throw badRequest(`"${f.label}" must be a number.`);
      if (f.type === "choice" && f.options && !f.options.includes(String(v))) throw badRequest(`Pick a listed option for "${f.label}".`);
      if (f.type === "date" && !/^\d{4}-\d{2}-\d{2}$/.test(String(v))) throw badRequest(`"${f.label}" must be a date.`);
      data[f.id] = f.type === "number" ? Number(v) : String(v);
    }
    const id = await asSelf(ctx, async (tx) => {
      const [r] = await tx.insert(schema.requests).values({ typeId: type.id, requesterId: a.id, data }).returning();
      const first = type.approvalChain[0];
      if (first) {
        const approvers = await approverIds(tx, first, a.departmentId);
        await notifyUsers(tx, approvers, {
          kind: "request.pending",
          title: `New ${type.name} request`,
          body: a.name,
          data: { route: `/requests`, category: "requests" },
          push: false,
        });
      }
      return must(r).id;
    });
    return must((await asSelf(ctx, (tx) => requestViews(tx, a, sql`r.id = ${id}`)))[0]);
  }),

  implement(api.requests.mine, async (_input, ctx) => {
    const a = requireActor(ctx);
    return asSelf(ctx, (tx) => requestViews(tx, a, sql`r.requester_id = ${a.id}`));
  }),

  implement(api.requests.get, async (input, ctx) => {
    const a = requireActor(ctx);
    const own = await asSelf(ctx, (tx) => requestViews(tx, a, sql`r.id = ${input.id}`));
    if (own[0]) return own[0];
    // Approvers: any staff role named in the chain may view.
    return asAuthorized(ctx, async (tx) => {
      const r = await loadRequest(tx, input.id);
      const involved = r.t.approvalChain.some((s, i) => canDecideStep(a, r.t.approvalChain, i, r.dept));
      if (!involved) throw notFound("Request");
      return must((await requestViews(tx, a, sql`r.id = ${input.id}`))[0]);
    });
  }),

  implement(api.requests.cancel, async (input, ctx) => {
    const a = requireActor(ctx);
    return asSelf(ctx, async (tx) => {
      const res = await tx
        .update(schema.requests)
        .set({ status: "cancelled", updatedAt: new Date() })
        .where(and(eq(schema.requests.id, input.id), eq(schema.requests.requesterId, a.id), sql`${schema.requests.status} in ('submitted', 'in_review')`))
        .returning();
      if (!res.length) throw badRequest("This request can't be cancelled.");
      return must((await requestViews(tx, a, sql`r.id = ${input.id}`))[0]);
    });
  }),

  implement(api.requests.queue, async (input, ctx) => {
    const a = requireActor(ctx);
    if (!a.roles.some((g) => g.role !== "student")) throw forbidden();
    return asAuthorized(ctx, async (tx) => {
      const all = await requestViews(
        tx,
        a,
        input.includeDecided
          ? sql`(r.status in ('submitted','in_review') or exists (select 1 from request_steps s where s.request_id = r.id and s.decided_by = ${a.id}))`
          : sql`r.status in ('submitted','in_review')`,
      );
      return all.filter((r) => r.canDecide || (input.includeDecided && r.steps.some((s) => s.decidedBy?.id === a.id)));
    });
  }),

  implement(api.requests.decide, async (input, ctx) => {
    const a = requireActor(ctx);
    return asAuthorized(ctx, async (tx) => {
      const r = await loadRequest(tx, input.id);
      if (r.r.status !== "submitted" && r.r.status !== "in_review") throw badRequest("This request is already closed.");
      if (!canDecideStep(a, r.t.approvalChain, r.r.currentStep, r.dept)) throw forbidden("This step isn't yours to decide.");
      if (input.decision === "rejected" && !input.comment) throw badRequest("Say why the request is rejected.");
      await tx.insert(schema.requestSteps).values({ requestId: r.r.id, stepIndex: r.r.currentStep, decision: input.decision, decidedBy: a.id, comment: input.comment ?? null });
      const next = afterDecision(r.t.approvalChain, r.r.currentStep, input.decision, Boolean(r.t.template));
      await tx.update(schema.requests).set({ status: next.status, currentStep: next.currentStep, updatedAt: new Date() }).where(eq(schema.requests.id, r.r.id));
      if (next.issueDocument) {
        await enqueue(tx, "document.issue", { requestId: r.r.id }, { dedupeKey: `doc:${r.r.id}` });
      }
      if (next.status === "in_review") {
        const step = r.t.approvalChain[next.currentStep];
        if (step) {
          const approvers = await approverIds(tx, step, r.dept);
          await notifyUsers(tx, approvers, { kind: "request.pending", title: `${r.t.name} awaiting your approval`, body: r.name, data: { route: "/requests", category: "requests" }, push: false });
        }
      }
      const msg = next.status === "rejected" ? "was rejected" : next.status === "approved" ? (next.issueDocument ? "was approved. Your document is being prepared." : "was approved") : "moved to the next approval";
      await notifyUsers(tx, [r.r.requesterId], {
        kind: "request.update",
        title: `Your ${r.t.name} request ${msg}`,
        body: input.comment ?? "",
        data: { route: `/requests/${r.r.id}`, category: "requests" },
      });
      await audit(tx, a, `request.${input.decision}`, "request", r.r.id, { step: r.r.currentStep, comment: input.comment });
      return must((await requestViews(tx, a, sql`r.id = ${r.r.id}`))[0]);
    });
  }),

  implement(api.requests.documents, async (_input, ctx) => {
    const a = requireActor(ctx);
    return asSelf(ctx, async (tx) => {
      const rows = await tx.select().from(schema.issuedDocuments).where(eq(schema.issuedDocuments.holderId, a.id)).orderBy(sql`${schema.issuedDocuments.issuedAt} desc`);
      return rows.map((d) => ({
        id: d.id,
        kind: d.kind,
        title: d.title,
        issuedAt: isoReq(d.issuedAt),
        revokedAt: d.revokedAt ? isoReq(d.revokedAt) : null,
        verifyUrl: documentVerifyUrl(d.verifyToken),
        fileId: d.fileId,
      }));
    });
  }),

  implement(api.requests.documentUrl, async (input, ctx) => {
    const a = requireActor(ctx);
    const doc = await asSelf(ctx, async (tx) => (await tx.select().from(schema.issuedDocuments).where(eq(schema.issuedDocuments.id, input.id)).limit(1))[0]);
    if (!doc || doc.holderId !== a.id || !doc.fileId) throw notFound("Document");
    const [f] = await ctx.db.select().from(schema.files).where(eq(schema.files.id, doc.fileId)).limit(1);
    const file = must(f, "Document file");
    return storage().downloadUrl({ id: file.id, key: file.key, mime: file.mime, size: file.size, visibility: file.visibility, name: file.name });
  }),

  // ───────────── hostel ─────────────
  implement(api.hostel.menu, async (input, ctx) => {
    const a = requireActor(ctx);
    const hostel = input.hostel ?? a.hostel;
    if (!hostel) return [];
    const from = input.date ?? campusDate();
    return mealViews(ctx.db, a, hostel, from, addDays(from, input.days - 1));
  }),

  implement(api.hostel.setMenu, async (input, ctx) => {
    const a = requireActor(ctx);
    if (!canWarden(a, input.hostel)) throw forbidden("Only the hostel's warden can edit its menu.");
    await ctx.db.transaction(async (tx) => {
      for (const e of input.entries) {
        await tx
          .insert(schema.messMenus)
          .values({ hostel: input.hostel, date: e.date, meal: e.meal, items: e.items })
          .onConflictDoUpdate({ target: [schema.messMenus.hostel, schema.messMenus.date, schema.messMenus.meal], set: { items: e.items } });
      }
      await audit(tx, a, "mess.menu", "mess_menu", input.hostel, { entries: input.entries.length });
    });
    return { saved: input.entries.length };
  }),

  implement(api.hostel.rate, async (input, ctx) => {
    const a = requireActor(ctx);
    const [m] = await ctx.db.select().from(schema.messMenus).where(eq(schema.messMenus.id, input.id)).limit(1);
    const menu = must(m, "Meal");
    if (menu.hostel !== a.hostel) throw forbidden("You can rate your own hostel's mess.");
    if (menu.date > campusDate()) throw badRequest("Rate a meal after it's served.");
    await ctx.db
      .insert(schema.messRatings)
      .values({ menuId: menu.id, userId: a.id, rating: input.rating, comment: input.comment ?? null })
      .onConflictDoUpdate({ target: [schema.messRatings.menuId, schema.messRatings.userId], set: { rating: input.rating, comment: input.comment ?? null } });
    return must((await mealViews(ctx.db, a, menu.hostel, menu.date, menu.date)).find((x) => x.id === menu.id));
  }),

  implement(api.hostel.hostels, async (_input, ctx) => {
    requireActor(ctx);
    const rows = await ctx.db.execute<{ hostel: string }>(sql`
      select hostel from users where hostel is not null union select hostel from mess_menus union select scope_key from user_roles where role = 'hostel_warden' and scope_key is not null
      order by 1`);
    return rows.map((r) => r.hostel);
  }),

  implement(api.hostel.myComplaints, async (_input, ctx) => {
    const a = requireActor(ctx);
    return complaintViews(ctx.db, eq(schema.hostelComplaints.reporterId, a.id));
  }),

  implement(api.hostel.fileComplaint, async (input, ctx) => {
    const a = requireActor(ctx);
    const [u] = await ctx.db.select().from(schema.users).where(eq(schema.users.id, a.id)).limit(1);
    const hostel = input.hostel ?? u?.hostel;
    const room = input.room ?? u?.hostelRoom;
    if (!hostel || !room) throw badRequest("Add your hostel and room in your profile first.");
    const id = await ctx.db.transaction(async (tx) => {
      const [c] = await tx.insert(schema.hostelComplaints).values({ hostel, room, category: input.category, description: input.description, reporterId: a.id }).returning();
      const wardens = await tx.execute<{ user_id: string }>(sql`select user_id from user_roles where role = 'hostel_warden' and scope_key = ${hostel}`);
      await notifyUsers(tx, wardens.map((w) => w.user_id), {
        kind: "complaint.new",
        title: `New ${input.category} complaint · Room ${room}`,
        body: input.description.slice(0, 120),
        data: { route: "/mess", category: "hostel" },
      });
      return must(c).id;
    });
    return must((await complaintViews(ctx.db, eq(schema.hostelComplaints.id, id)))[0]);
  }),

  implement(api.hostel.complaints, async (input, ctx) => {
    const a = requireActor(ctx);
    const conds = [];
    if (hasRole(a, "super_admin")) {
      if (input.hostel) conds.push(eq(schema.hostelComplaints.hostel, input.hostel));
    } else {
      const hostels = a.roles.filter((g) => g.role === "hostel_warden" && g.scopeKey).map((g) => g.scopeKey as string);
      if (!hostels.length) throw forbidden();
      const h = input.hostel && hostels.includes(input.hostel) ? [input.hostel] : hostels;
      conds.push(sql`${schema.hostelComplaints.hostel} in ${inList(h)}`);
    }
    if (input.status) conds.push(eq(schema.hostelComplaints.status, input.status));
    return complaintViews(ctx.db, and(...conds) ?? sql`true`);
  }),

  implement(api.hostel.updateComplaint, async (input, ctx) => {
    const a = requireActor(ctx);
    const [c] = await ctx.db.select().from(schema.hostelComplaints).where(eq(schema.hostelComplaints.id, input.id)).limit(1);
    const complaint = must(c, "Complaint");
    if (!canWarden(a, complaint.hostel)) throw forbidden();
    const { id, ...patch } = input;
    await ctx.db.transaction(async (tx) => {
      await tx
        .update(schema.hostelComplaints)
        .set({ ...patch, ...(patch.status === "resolved" ? { resolvedAt: new Date() } : {}) })
        .where(eq(schema.hostelComplaints.id, id));
      if (patch.status && patch.status !== complaint.status) {
        await notifyUsers(tx, [complaint.reporterId], {
          kind: "complaint.update",
          title: `Complaint ${patch.status === "resolved" ? "resolved" : "in progress"}: ${complaint.category}`,
          body: patch.resolutionNote ?? "",
          data: { route: "/mess", category: "hostel" },
        });
      }
      await audit(tx, a, "complaint.update", "hostel_complaint", id, patch);
    });
    return must((await complaintViews(ctx.db, eq(schema.hostelComplaints.id, id)))[0]);
  }),

  // ───────────── grievances ─────────────
  implement(api.grievances.file, async (input, ctx) => {
    const a = requireActor(ctx);
    const trackingCode = `GR-${randomCode(8)}`;
    await ctx.db.transaction(async (tx) => {
      await tx.insert(schema.grievances).values({
        category: input.category,
        departmentId: input.departmentId ?? null,
        subject: input.subject,
        body: input.body,
        isAnonymous: input.isAnonymous,
        authorId: input.isAnonymous ? null : a.id,
        trackingCode,
      });
      const handlers = await tx.execute<{ user_id: string }>(sql`
        select user_id from user_roles where role = 'super_admin'
        ${input.departmentId ? sql`union select user_id from user_roles where role = 'dept_admin' and scope_id = ${input.departmentId}` : sql``}`);
      await notifyUsers(tx, handlers.map((h) => h.user_id), {
        kind: "grievance.new",
        title: `New grievance: ${input.category}`,
        body: input.subject,
        data: { route: "/grievances", category: "grievance" },
        push: false,
      });
    });
    return { trackingCode };
  }),

  implement(api.grievances.track, async (input, ctx) => {
    requireActor(ctx);
    const [g] = await grievanceViews(ctx.db, sql`g.tracking_code = ${input.code.toUpperCase()}`);
    return must(g, "Grievance");
  }),

  implement(api.grievances.mine, async (_input, ctx) => {
    const a = requireActor(ctx);
    return grievanceViews(ctx.db, sql`g.author_id = ${a.id}`);
  }),

  implement(api.grievances.list, async (input, ctx) => {
    const a = requireActor(ctx);
    return grievanceViews(ctx.db, sql`${grievanceScope(a)} ${input.status ? sql`and g.status = ${input.status}` : sql``}`);
  }),

  implement(api.grievances.respond, async (input, ctx) => {
    const a = requireActor(ctx);
    const [g] = await grievanceViews(ctx.db, sql`${grievanceScope(a)} and g.id = ${input.id}`);
    const grievance = must(g, "Grievance");
    await ctx.db.transaction(async (tx) => {
      await tx
        .update(schema.grievances)
        .set({ status: input.status, ...(input.response ? { response: input.response, respondedBy: a.id, respondedAt: new Date() } : {}) })
        .where(eq(schema.grievances.id, input.id));
      if (grievance.author && input.response) {
        await notifyUsers(tx, [grievance.author.id], { kind: "grievance.response", title: "Response to your grievance", body: grievance.subject, data: { route: "/grievances", category: "grievance" } });
      }
      await audit(tx, a, "grievance.respond", "grievance", input.id, { status: input.status });
    });
    return must((await grievanceViews(ctx.db, sql`g.id = ${input.id}`))[0]);
  }),

  // ───────────── faculty ─────────────
  implement(api.faculty.list, async (input, ctx) => {
    requireActor(ctx);
    const conds = [sql`true`];
    if (input.q) conds.push(sql`(u.name ilike ${"%" + input.q + "%"} or d.code ilike ${input.q})`);
    if (input.departmentId) conds.push(sql`u.department_id = ${input.departmentId}`);
    return facultyViews(ctx.db, sql.join(conds, sql` and `));
  }),

  implement(api.faculty.myStatus, async (_input, ctx) => {
    const a = requireActor(ctx);
    if (!hasRole(a, "faculty")) throw forbidden("Faculty only.");
    return must((await facultyViews(ctx.db, sql`u.id = ${a.id}`))[0]);
  }),

  implement(api.faculty.setStatus, async (input, ctx) => {
    const a = requireActor(ctx);
    if (!hasRole(a, "faculty")) throw forbidden("Faculty only.");
    const values = {
      status: input.status,
      note: input.note ?? null,
      cabin: input.cabin ?? null,
      officeHours: input.officeHours ?? null,
      until: input.until ? new Date(input.until) : null,
      updatedAt: new Date(),
    };
    await ctx.db.insert(schema.facultyStatus).values({ userId: a.id, ...values }).onConflictDoUpdate({ target: schema.facultyStatus.userId, set: values });
    return must((await facultyViews(ctx.db, sql`u.id = ${a.id}`))[0]);
  }),
];

export { userMini };
