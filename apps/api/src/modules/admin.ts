import { api, type AdminUserView, type BuildingView, type RoomView } from "@nav/contracts";
import { hasRole, isStaff, type Role } from "@nav/core";
import { eq, schema, sql, type DbOrTx } from "@nav/db";
import { createSigningKey, enqueue, parseCsv } from "@nav/server";
import { invalidateActor } from "../auth";
import { asAuthorized, audit, requireActor, requireStaff, type Ctx, type SessionActor } from "../context";
import { badRequest, conflict, forbidden, isUniqueViolation, must, notFound } from "../http";
import { implement } from "../route";
import { inList, likeTerm } from "../sqlh";
import { isoReq, roleGrantViews, userMinis } from "../views";

function requireSuper(ctx: Ctx) {
  const a = requireActor(ctx);
  if (!hasRole(a, "super_admin")) throw forbidden("Super admins only.");
  return a;
}

async function adminUserViews(db: DbOrTx, ids: string[]): Promise<AdminUserView[]> {
  if (!ids.length) return [];
  const rows = await db.execute<{
    id: string;
    email: string;
    name: string;
    roll_no: string | null;
    employee_id: string | null;
    phone: string | null;
    status: "active" | "disabled";
    d_id: string | null;
    d_code: string | null;
    p_id: string | null;
    p_code: string | null;
    b_id: string | null;
    b_name: string | null;
    s_id: string | null;
    s_name: string | null;
    hostel: string | null;
    last_seen_at: Date | null;
    created_at: Date;
  }>(sql`
    select u.id, u.email, u.name, u.roll_no, u.employee_id, u.phone, u.status, d.id as d_id, d.code as d_code, p.id as p_id, p.code as p_code,
           b.id as b_id, b.name as b_name, s.id as s_id, s.name as s_name, u.hostel, u.last_seen_at, u.created_at
    from users u left join departments d on d.id = u.department_id left join programs p on p.id = u.program_id
    left join batches b on b.id = u.batch_id left join sections s on s.id = u.section_id
    where u.id in ${inList(ids)}`);
  const byId = new Map(rows.map((r) => [r.id, r]));
  const out: AdminUserView[] = [];
  for (const id of ids) {
    const r = byId.get(id);
    if (!r) continue;
    out.push({
      id: r.id,
      email: r.email,
      name: r.name,
      rollNo: r.roll_no,
      employeeId: r.employee_id,
      phone: r.phone,
      status: r.status,
      department: r.d_id ? { id: r.d_id, code: r.d_code as string } : null,
      program: r.p_id ? { id: r.p_id, code: r.p_code as string } : null,
      batch: r.b_id ? { id: r.b_id, name: r.b_name as string } : null,
      section: r.s_id ? { id: r.s_id, name: r.s_name as string } : null,
      hostel: r.hostel,
      roles: await roleGrantViews(db, r.id),
      lastSeenAt: r.last_seen_at ? isoReq(r.last_seen_at) : null,
      createdAt: isoReq(r.created_at),
    });
  }
  return out;
}

/** Super admins grant anything; dept admins may grant faculty / class rep within their department. */
async function assertCanGrant(db: DbOrTx, a: SessionActor, role: Role, scopeType: string, scopeId: string | null) {
  if (hasRole(a, "super_admin")) return;
  const deptIds = a.roles.filter((g) => g.role === "dept_admin" && g.scopeId).map((g) => g.scopeId as string);
  if (!deptIds.length || !["faculty", "class_rep", "student"].includes(role)) throw forbidden("Only super admins can grant that role.");
  let dept: string | null = null;
  if (scopeType === "department") dept = scopeId;
  if (scopeType === "section" && scopeId) {
    const [r] = await db.execute<{ d: string }>(sql`select p.department_id as d from sections s join batches b on b.id = s.batch_id join programs p on p.id = b.program_id where s.id = ${scopeId}`);
    dept = r?.d ?? null;
  }
  if (!dept || !deptIds.includes(dept)) throw forbidden("You can only grant roles within your department.");
}

async function buildingViews(db: DbOrTx, where = sql`true`): Promise<BuildingView[]> {
  const rows = await db.execute<{ id: string; code: string; name: string; category: string; description: string | null; lat: number; lng: number; map_x: number | null; map_y: number | null; n: number }>(sql`
    select b.*, (select count(*) from rooms r where r.building_id = b.id)::int as n from buildings b where ${where} order by b.name`);
  return rows.map((b) => ({ id: b.id, code: b.code, name: b.name, category: b.category, description: b.description, lat: Number(b.lat), lng: Number(b.lng), mapX: b.map_x, mapY: b.map_y, roomCount: b.n }));
}

async function roomViews(db: DbOrTx, where = sql`true`, limit = 500): Promise<RoomView[]> {
  const rows = await db.execute<{ id: string; code: string; name: string | null; floor: number; kind: string; capacity: number | null; b_id: string; b_code: string; b_name: string }>(sql`
    select r.id, r.code, r.name, r.floor, r.kind, r.capacity, b.id as b_id, b.code as b_code, b.name as b_name
    from rooms r join buildings b on b.id = r.building_id where ${where} order by r.code limit ${limit}`);
  return rows.map((r) => ({ id: r.id, code: r.code, name: r.name, floor: r.floor, kind: r.kind, capacity: r.capacity, building: { id: r.b_id, code: r.b_code, name: r.b_name } }));
}

export const adminModule = [
  // ───────────── org ─────────────
  implement(api.org.tree, async (_input, ctx) => {
    requireActor(ctx);
    const [depts, progs, batches, sections] = await Promise.all([
      ctx.db.select().from(schema.departments).orderBy(schema.departments.code),
      ctx.db.select().from(schema.programs).orderBy(schema.programs.code),
      ctx.db.select().from(schema.batches).orderBy(sql`${schema.batches.admissionYear} desc`),
      ctx.db.select().from(schema.sections).orderBy(schema.sections.name),
    ]);
    return {
      departments: depts.map((d) => ({
        id: d.id,
        code: d.code,
        name: d.name,
        programs: progs
          .filter((p) => p.departmentId === d.id)
          .map((p) => ({
            id: p.id,
            code: p.code,
            name: p.name,
            degree: p.degree,
            durationYears: p.durationYears,
            batches: batches
              .filter((b) => b.programId === p.id)
              .map((b) => ({
                id: b.id,
                name: b.name,
                admissionYear: b.admissionYear,
                graduationYear: b.graduationYear,
                sections: sections.filter((s) => s.batchId === b.id).map((s) => ({ id: s.id, name: s.name })),
              })),
          })),
      })),
    };
  }),

  implement(api.org.createDepartment, async (input, ctx) => {
    const a = requireSuper(ctx);
    try {
      const [d] = await ctx.db.insert(schema.departments).values({ code: input.code.toUpperCase(), name: input.name }).returning();
      await audit(ctx.db, a, "org.department.create", "department", must(d).id, input);
      await enqueue(ctx.db, "channels.sync", {}, { dedupeKey: `channels:${Date.now()}` });
    } catch (err) {
      if (isUniqueViolation(err)) throw conflict("That department code exists.");
      throw err;
    }
    return { ok: true };
  }),

  implement(api.org.createProgram, async (input, ctx) => {
    const a = requireActor(ctx);
    if (!hasRole(a, "dept_admin", { type: "department", id: input.departmentId })) throw forbidden();
    try {
      await ctx.db.insert(schema.programs).values(input);
    } catch (err) {
      if (isUniqueViolation(err)) throw conflict("That programme code exists.");
      throw err;
    }
    await audit(ctx.db, a, "org.program.create", "program", null, input);
    return { ok: true };
  }),

  implement(api.org.createBatch, async (input, ctx) => {
    const a = requireActor(ctx);
    const [p] = await ctx.db.select().from(schema.programs).where(eq(schema.programs.id, input.programId)).limit(1);
    if (!hasRole(a, "dept_admin", { type: "department", id: must(p, "Programme").departmentId })) throw forbidden();
    try {
      await ctx.db.insert(schema.batches).values(input);
    } catch (err) {
      if (isUniqueViolation(err)) throw conflict("That batch exists.");
      throw err;
    }
    await audit(ctx.db, a, "org.batch.create", "batch", null, input);
    await enqueue(ctx.db, "channels.sync", {}, { dedupeKey: `channels:${Date.now()}` });
    return { ok: true };
  }),

  implement(api.org.createSection, async (input, ctx) => {
    const a = requireActor(ctx);
    const [r] = await ctx.db.execute<{ d: string }>(sql`select p.department_id as d from batches b join programs p on p.id = b.program_id where b.id = ${input.batchId}`);
    if (!r) throw notFound("Batch");
    if (!hasRole(a, "dept_admin", { type: "department", id: r.d })) throw forbidden();
    try {
      await ctx.db.insert(schema.sections).values({ batchId: input.batchId, name: input.name.toUpperCase() });
    } catch (err) {
      if (isUniqueViolation(err)) throw conflict("That section exists.");
      throw err;
    }
    await audit(ctx.db, a, "org.section.create", "section", null, input);
    await enqueue(ctx.db, "channels.sync", {}, { dedupeKey: `channels:${Date.now()}` });
    return { ok: true };
  }),

  // ───────────── map ─────────────
  implement(api.map.buildings, async (_input, ctx) => {
    requireActor(ctx);
    return buildingViews(ctx.db);
  }),

  implement(api.map.search, async (input, ctx) => {
    requireActor(ctx);
    const t = likeTerm(input.q);
    const [buildings, rooms] = await Promise.all([
      buildingViews(ctx.db, sql`(b.name ilike ${t} or b.code ilike ${t} or b.description ilike ${t})`),
      roomViews(ctx.db, sql`(r.code ilike ${t} or r.name ilike ${t} or similarity(r.code, ${input.q}) > 0.3)`, 30),
    ]);
    return { buildings, rooms };
  }),

  implement(api.map.rooms, async (input, ctx) => {
    requireActor(ctx);
    return roomViews(ctx.db, input.buildingId ? sql`r.building_id = ${input.buildingId}` : sql`true`);
  }),

  implement(api.map.createBuilding, async (input, ctx) => {
    const a = requireSuper(ctx);
    try {
      const [b] = await ctx.db.insert(schema.buildings).values({ ...input, description: input.description ?? null, mapX: input.mapX ?? null, mapY: input.mapY ?? null }).returning();
      await audit(ctx.db, a, "map.building.create", "building", must(b).id, input);
      return must((await buildingViews(ctx.db, sql`b.id = ${must(b).id}`))[0]);
    } catch (err) {
      if (isUniqueViolation(err)) throw conflict("That building code exists.");
      throw err;
    }
  }),

  implement(api.map.createRoom, async (input, ctx) => {
    const a = requireSuper(ctx);
    try {
      const [r] = await ctx.db.insert(schema.rooms).values({ ...input, name: input.name ?? null, capacity: input.capacity ?? null }).returning();
      await audit(ctx.db, a, "map.room.create", "room", must(r).id, input);
      return must((await roomViews(ctx.db, sql`r.id = ${must(r).id}`))[0]);
    } catch (err) {
      if (isUniqueViolation(err)) throw conflict("That room code exists.");
      throw err;
    }
  }),

  // ───────────── admin ─────────────
  implement(api.admin.stats, async (_input, ctx) => {
    requireStaff(ctx);
    return asAuthorized(ctx, async (tx) => {
      const [r] = await tx.execute<Record<string, number | string | null>>(sql`
        select
          (select count(distinct user_id) from user_roles where role = 'student')::int as students,
          (select count(distinct user_id) from user_roles where role = 'faculty')::int as faculty,
          (select count(distinct user_id) from user_roles where role not in ('student', 'faculty'))::int as staff,
          (select count(*) from users where last_seen_at > now() - interval '7 days')::int as active7,
          (select count(*) from course_offerings where is_active)::int as offerings,
          (select count(*) from attendance_sessions where date >= date_trunc('week', now())::date)::int as sessions_week,
          (select round(100.0 * count(*) filter (where status in ('present','late')) / nullif(count(*) filter (where status <> 'excused'), 0), 1) from attendance_records) as avg_att,
          (select count(*) from notices where published_at > now() - interval '30 days')::int as notices30,
          (select count(*) from events where status = 'published' and starts_at > now())::int as events_up,
          (select count(*) from drives where status = 'open')::int as open_drives,
          (select count(*) from applications where status <> 'withdrawn')::int as applications,
          (select count(*) from offers)::int as offers,
          (select count(*) from requests where status in ('submitted','in_review'))::int as pending,
          (select count(*) from requests r join request_types t on t.id = r.type_id where r.status in ('submitted','in_review') and r.created_at < now() - (t.sla_days || ' days')::interval)::int as overdue,
          (select count(*) from messages where created_at > now() - interval '7 days')::int as msgs7,
          (select count(*) from reports where status = 'open')::int as reports,
          (select count(*) from hostel_complaints where status <> 'resolved')::int as complaints,
          (select count(*) from grievances where status in ('open','in_review'))::int as grievances`);
      const n = (k: string) => Number(r?.[k] ?? 0);
      return {
        users: { students: n("students"), faculty: n("faculty"), staff: n("staff"), activeLast7d: n("active7") },
        academics: { offerings: n("offerings"), attendanceSessionsThisWeek: n("sessions_week"), avgAttendancePct: r?.avg_att == null ? null : Number(r.avg_att) },
        notices: { last30d: n("notices30") },
        events: { upcoming: n("events_up") },
        placement: { openDrives: n("open_drives"), applications: n("applications"), offers: n("offers") },
        requests: { pending: n("pending"), overdue: n("overdue") },
        community: { messagesLast7d: n("msgs7"), openReports: n("reports") },
        complaints: { open: n("complaints") },
        grievances: { open: n("grievances") },
      };
    });
  }),

  implement(api.admin.users, async (input, ctx) => {
    requireStaff(ctx);
    const offset = input.cursor ? Number(input.cursor) || 0 : 0;
    const conds = [sql`true`];
    if (input.q) conds.push(sql`(u.name ilike ${likeTerm(input.q)} or u.email ilike ${likeTerm(input.q)} or u.roll_no ilike ${likeTerm(input.q)})`);
    if (input.role) conds.push(sql`exists (select 1 from user_roles r where r.user_id = u.id and r.role = ${input.role})`);
    if (input.sectionId) conds.push(sql`u.section_id = ${input.sectionId}`);
    if (input.departmentId) conds.push(sql`u.department_id = ${input.departmentId}`);
    const where = sql.join(conds, sql` and `);
    const [total] = await ctx.db.execute<{ n: number }>(sql`select count(*)::int as n from users u where ${where}`);
    const rows = await ctx.db.execute<{ id: string }>(sql`select u.id from users u where ${where} order by u.name limit ${input.limit} offset ${offset}`);
    return {
      items: await adminUserViews(ctx.db, rows.map((r) => r.id)),
      nextCursor: offset + rows.length < (total?.n ?? 0) ? String(offset + rows.length) : null,
      total: total?.n ?? 0,
    };
  }),

  implement(api.admin.user, async (input, ctx) => {
    requireStaff(ctx);
    return must((await adminUserViews(ctx.db, [input.id]))[0], "User");
  }),

  implement(api.admin.createUser, async (input, ctx) => {
    const a = requireSuper(ctx);
    const id = await ctx.db.transaction(async (tx) => {
      let u;
      try {
        [u] = await tx
          .insert(schema.users)
          .values({
            email: input.email.toLowerCase(),
            name: input.name,
            rollNo: input.rollNo ?? null,
            employeeId: input.employeeId ?? null,
            departmentId: input.departmentId ?? null,
            programId: input.programId ?? null,
            batchId: input.batchId ?? null,
            sectionId: input.sectionId ?? null,
            hostel: input.hostel ?? null,
          })
          .returning();
      } catch (err) {
        if (isUniqueViolation(err)) throw conflict("A user with that email or roll number exists.");
        throw err;
      }
      const userId = must(u).id;
      const roles = input.roles.length ? input.roles : [{ role: "student" as const, scopeType: "institute" as const }];
      for (const r of roles) {
        await tx.insert(schema.userRoles).values({ userId, role: r.role, scopeType: r.scopeType, scopeId: r.scopeId ?? null, scopeKey: r.scopeKey ?? null, grantedBy: a.id }).onConflictDoNothing();
      }
      await enqueue(tx, "channels.sync", {}, { dedupeKey: `channels:${Date.now()}` });
      await audit(tx, a, "user.create", "user", userId, { email: input.email });
      return userId;
    });
    return must((await adminUserViews(ctx.db, [id]))[0]);
  }),

  implement(api.admin.updateUser, async (input, ctx) => {
    const a = requireSuper(ctx);
    const { id, ...patch } = input;
    try {
      const res = await ctx.db.update(schema.users).set(patch).where(eq(schema.users.id, id)).returning();
      if (!res.length) throw notFound("User");
    } catch (err) {
      if (isUniqueViolation(err)) throw conflict("That roll number or employee ID is taken.");
      throw err;
    }
    if (patch.status === "disabled") await ctx.db.delete(schema.sessions).where(eq(schema.sessions.userId, id));
    invalidateActor(id);
    await enqueue(ctx.db, "channels.sync", {}, { dedupeKey: `channels:${Date.now()}` });
    await audit(ctx.db, a, "user.update", "user", id, patch);
    return must((await adminUserViews(ctx.db, [id]))[0]);
  }),

  implement(api.admin.importUsers, async (input, ctx) => {
    const a = requireSuper(ctx);
    const rows = parseCsv(input.csv);
    const [depts, progs, batches, sections] = await Promise.all([
      ctx.db.select().from(schema.departments),
      ctx.db.select().from(schema.programs),
      ctx.db.select().from(schema.batches),
      ctx.db.select().from(schema.sections),
    ]);
    const errors: { row: number; message: string }[] = [];
    let created = 0;
    let updated = 0;
    await ctx.db.transaction(async (tx) => {
      for (const [i, r] of rows.entries()) {
        const rowNo = i + 2;
        const email = (r.email ?? "").toLowerCase();
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || !r.name) {
          errors.push({ row: rowNo, message: "Needs a valid email and name" });
          continue;
        }
        const dept = r.department ? depts.find((d) => d.code.toLowerCase() === r.department?.toLowerCase()) : undefined;
        if (r.department && !dept) {
          errors.push({ row: rowNo, message: `Unknown department "${r.department}"` });
          continue;
        }
        const prog = r.program ? progs.find((p) => p.code.toLowerCase() === r.program?.toLowerCase()) : undefined;
        if (r.program && !prog) {
          errors.push({ row: rowNo, message: `Unknown programme "${r.program}"` });
          continue;
        }
        const year = Number(r.batch_year ?? r.batch ?? "");
        const batch = prog && year ? batches.find((b) => b.programId === prog.id && (b.graduationYear === year || b.admissionYear === year)) : undefined;
        if (prog && year && !batch) {
          errors.push({ row: rowNo, message: `No ${prog.code} batch for ${year}` });
          continue;
        }
        const section = batch && r.section ? sections.find((s) => s.batchId === batch.id && s.name.toLowerCase() === r.section?.toLowerCase()) : undefined;
        if (batch && r.section && !section) {
          errors.push({ row: rowNo, message: `No section "${r.section}" in ${batch.name}` });
          continue;
        }
        const role = ((r.role ?? "student").toLowerCase() || "student") as Role;
        if (!["student", "faculty", "dept_admin", "class_rep", "hostel_warden", "placement_coordinator"].includes(role)) {
          errors.push({ row: rowNo, message: `Role "${r.role}" can't be imported` });
          continue;
        }
        if (input.dryRun) {
          created++;
          continue;
        }
        const values = {
          email,
          name: r.name,
          rollNo: r.roll_no || null,
          employeeId: r.employee_id || null,
          departmentId: dept?.id ?? prog?.departmentId ?? null,
          programId: prog?.id ?? null,
          batchId: batch?.id ?? null,
          sectionId: section?.id ?? null,
          hostel: r.hostel || null,
        };
        try {
          const [existing] = await tx.select({ id: schema.users.id }).from(schema.users).where(eq(schema.users.email, email)).limit(1);
          let userId: string;
          if (existing) {
            await tx.update(schema.users).set(values).where(eq(schema.users.id, existing.id));
            userId = existing.id;
            updated++;
          } else {
            const [u] = await tx.insert(schema.users).values(values).returning({ id: schema.users.id });
            userId = must(u).id;
            created++;
          }
          const scope =
            role === "dept_admin" || role === "faculty"
              ? { scopeType: "department" as const, scopeId: values.departmentId, scopeKey: null }
              : role === "class_rep"
                ? { scopeType: "section" as const, scopeId: values.sectionId, scopeKey: null }
                : role === "hostel_warden"
                  ? { scopeType: "hostel" as const, scopeId: null, scopeKey: values.hostel }
                  : role === "placement_coordinator"
                    ? { scopeType: "placement" as const, scopeId: null, scopeKey: null }
                    : { scopeType: "institute" as const, scopeId: null, scopeKey: null };
          await tx.insert(schema.userRoles).values({ userId, role, ...scope, grantedBy: a.id }).onConflictDoNothing();
          if (role === "class_rep") await tx.insert(schema.userRoles).values({ userId, role: "student", scopeType: "institute", grantedBy: a.id }).onConflictDoNothing();
        } catch (err) {
          errors.push({ row: rowNo, message: isUniqueViolation(err) ? "Roll number already used by another account" : "Could not save" });
        }
      }
      if (!input.dryRun) {
        await enqueue(tx, "channels.sync", {}, { dedupeKey: `channels:${Date.now()}` });
        await audit(tx, a, "users.import", "user", null, { created, updated, errors: errors.length });
      }
    });
    invalidateActor();
    return { created, updated, skipped: 0, errors };
  }),

  implement(api.admin.grantRole, async (input, ctx) => {
    const a = requireStaff(ctx);
    await assertCanGrant(ctx.db, a, input.role, input.scopeType, input.scopeId ?? null);
    if (input.scopeType === "hostel" && !input.scopeKey) throw badRequest("Pick the hostel.");
    if (!["institute", "placement", "hostel"].includes(input.scopeType) && !input.scopeId) throw badRequest("Pick the scope for this role.");
    await ctx.db
      .insert(schema.userRoles)
      .values({ userId: input.id, role: input.role, scopeType: input.scopeType, scopeId: input.scopeId ?? null, scopeKey: input.scopeKey ?? null, grantedBy: a.id })
      .onConflictDoNothing();
    if (input.role === "club_coordinator" && input.scopeId) {
      await ctx.db
        .insert(schema.clubMembers)
        .values({ clubId: input.scopeId, userId: input.id, role: "coordinator" })
        .onConflictDoUpdate({ target: [schema.clubMembers.clubId, schema.clubMembers.userId], set: { role: "coordinator" } });
    }
    invalidateActor(input.id);
    await enqueue(ctx.db, "channels.sync", {}, { dedupeKey: `channels:${Date.now()}` });
    await audit(ctx.db, a, "role.grant", "user", input.id, input);
    const grants = await roleGrantViews(ctx.db, input.id);
    return must(grants.find((g) => g.role === input.role && g.scopeType === input.scopeType && g.scopeId === (input.scopeId ?? null) && g.scopeKey === (input.scopeKey ?? null)));
  }),

  implement(api.admin.revokeRole, async (input, ctx) => {
    const a = requireStaff(ctx);
    const [g] = await ctx.db.select().from(schema.userRoles).where(eq(schema.userRoles.id, input.id)).limit(1);
    const grant = must(g, "Role grant");
    await assertCanGrant(ctx.db, a, grant.role, grant.scopeType, grant.scopeId);
    if (grant.userId === a.id && grant.role === "super_admin") throw badRequest("You can't remove your own super admin role.");
    await ctx.db.delete(schema.userRoles).where(eq(schema.userRoles.id, input.id));
    invalidateActor(grant.userId);
    await audit(ctx.db, a, "role.revoke", "user", grant.userId, { role: grant.role, scopeType: grant.scopeType, scopeId: grant.scopeId });
    return { ok: true };
  }),

  implement(api.admin.importRecords, async (input, ctx) => {
    const a = requireSuper(ctx);
    const rows = parseCsv(input.csv);
    const rolls = rows.map((r) => r.roll_no).filter((x): x is string => Boolean(x));
    const users = rolls.length ? await ctx.db.execute<{ id: string; roll_no: string }>(sql`select id, roll_no from users where roll_no in ${inList(rolls)}`) : [];
    const byRoll = new Map(users.map((u) => [u.roll_no.toLowerCase(), u.id]));
    const errors: { row: number; message: string }[] = [];
    let updated = 0;
    await asAuthorized(ctx, async (tx) => {
      for (const [i, r] of rows.entries()) {
        const sid = byRoll.get((r.roll_no ?? "").toLowerCase());
        const cgpa = Number(r.cgpa);
        const backlogs = Number(r.active_backlogs ?? 0);
        if (!sid || Number.isNaN(cgpa) || cgpa < 0 || cgpa > 10 || Number.isNaN(backlogs)) {
          errors.push({ row: i + 2, message: !sid ? `Unknown roll number "${r.roll_no}"` : "CGPA must be 0–10 and backlogs a number" });
          continue;
        }
        if (!input.dryRun) {
          const values = { cgpa, activeBacklogs: backlogs, creditsEarned: Number(r.credits_earned ?? 0) || 0, source: "imported", updatedAt: new Date() };
          await tx.insert(schema.academicRecords).values({ studentId: sid, ...values }).onConflictDoUpdate({ target: schema.academicRecords.studentId, set: values });
        }
        updated++;
      }
      if (!input.dryRun) await audit(tx, a, "records.import", "academic_record", null, { updated, errors: errors.length });
    });
    return { created: 0, updated, skipped: 0, errors };
  }),

  implement(api.admin.audit, async (input, ctx) => {
    const a = requireActor(ctx);
    if (!hasRole(a, "super_admin")) throw forbidden();
    const conds = [sql`true`];
    if (input.entity) conds.push(sql`l.entity = ${input.entity}`);
    if (input.actorId) conds.push(sql`l.actor_id = ${input.actorId}`);
    if (input.cursor) conds.push(sql`l.id < ${Number(input.cursor)}`);
    const rows = await ctx.db.execute<{ id: number; actor_id: string | null; action: string; entity: string; entity_id: string | null; data: Record<string, unknown> | null; at: Date }>(sql`
      select * from audit_log l where ${sql.join(conds, sql` and `)} order by l.id desc limit ${input.limit + 1}`);
    const page = rows.slice(0, input.limit);
    const minis = await userMinis(ctx.db, page.map((r) => r.actor_id));
    return {
      items: page.map((r) => ({ id: Number(r.id), actor: r.actor_id ? (minis.get(r.actor_id) ?? null) : null, action: r.action, entity: r.entity, entityId: r.entity_id, data: r.data, at: isoReq(r.at) })),
      nextCursor: rows.length > input.limit ? String(page[page.length - 1]?.id) : null,
    };
  }),

  implement(api.admin.signingKeys, async (_input, ctx) => {
    requireSuper(ctx);
    const rows = await ctx.db.select().from(schema.signingKeys).orderBy(sql`${schema.signingKeys.createdAt} desc`);
    return rows.map((k) => ({ id: k.id, issuerType: k.issuerType, issuerId: k.issuerId, label: k.label, publicKey: k.publicKey, createdAt: isoReq(k.createdAt), retiredAt: k.retiredAt ? isoReq(k.retiredAt) : null }));
  }),

  implement(api.admin.createSigningKey, async (input, ctx) => {
    const a = requireSuper(ctx);
    const k = await ctx.db.transaction(async (tx) => {
      // A new key for an issuer retires the old one; old signatures still verify against the retired key.
      await tx.execute(sql`
        update signing_keys set retired_at = now()
        where issuer_type = ${input.issuerType} and ${input.issuerId ? sql`issuer_id = ${input.issuerId}` : sql`issuer_id is null`} and retired_at is null`);
      const key = await createSigningKey(tx, input.issuerType, input.issuerId ?? null, input.label);
      await audit(tx, a, "signing_key.create", "signing_key", key.id, { label: input.label });
      return key;
    });
    return { id: k.id, issuerType: k.issuerType, issuerId: k.issuerId, label: k.label, publicKey: k.publicKey, createdAt: isoReq(k.createdAt), retiredAt: null };
  }),

  implement(api.admin.retireSigningKey, async (input, ctx) => {
    const a = requireSuper(ctx);
    await ctx.db.update(schema.signingKeys).set({ retiredAt: new Date() }).where(eq(schema.signingKeys.id, input.id));
    await audit(ctx.db, a, "signing_key.retire", "signing_key", input.id);
    return { ok: true };
  }),
];

export { isStaff };
