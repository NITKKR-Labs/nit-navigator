import { api, type ApplicationView, type DriveView, type ExperienceView } from "@nav/contracts";
import { checkEligibility, hasRole, type DriveRules, type StudentProfile } from "@nav/core";
import { and, eq, schema, sql, type DbOrTx, type Tx } from "@nav/db";
import { enqueue, makeFilePublic, notifyUsers } from "@nav/server";
import { asAuthorized, asSelf, audit, requireActor, type Ctx, type SessionActor } from "../context";
import { badRequest, conflict, forbidden, isUniqueViolation, must, notFound } from "../http";
import { implement } from "../route";
import { inList, likeTerm } from "../sqlh";
import { fileUrls, isoReq, userMinis } from "../views";

const isPlacementStaff = (a: SessionActor) => hasRole(a, "placement_coordinator");

function requirePlacementStaff(ctx: Ctx) {
  const a = requireActor(ctx);
  if (!isPlacementStaff(a)) throw forbidden("Only the Training & Placement cell can do that.");
  return a;
}

async function studentProfile(tx: DbOrTx, studentId: string): Promise<StudentProfile> {
  const [r] = await tx.execute<{ cgpa: string | null; backlogs: number | null; department_id: string | null; program_id: string | null; grad: number | null; best: string | null }>(sql`
    select ar.cgpa, ar.active_backlogs as backlogs, u.department_id, u.program_id, b.graduation_year as grad,
      (select max(o.ctc_lpa) from offers o where o.student_id = u.id and coalesce(o.accepted, true)) as best
    from users u left join academic_records ar on ar.student_id = u.id left join batches b on b.id = u.batch_id
    where u.id = ${studentId}`);
  return {
    cgpa: r?.cgpa == null ? null : Number(r.cgpa),
    activeBacklogs: r?.backlogs ?? 0,
    departmentId: r?.department_id ?? null,
    programId: r?.program_id ?? null,
    graduationYear: r?.grad ?? null,
    bestOfferLpa: r?.best == null ? null : Number(r.best),
  };
}

function rulesOf(r: typeof schema.driveRules.$inferSelect | undefined | null): DriveRules | null {
  if (!r) return null;
  return {
    minCgpa: r.minCgpa,
    maxActiveBacklogs: r.maxActiveBacklogs,
    departmentIds: r.departmentIds,
    programIds: r.programIds,
    graduationYears: r.graduationYears,
    blockIfOfferAboveLpa: r.blockIfOfferAboveLpa,
  };
}

async function driveViews(ctx: Ctx, a: SessionActor, ids: string[]): Promise<DriveView[]> {
  if (!ids.length) return [];
  const db = ctx.db;
  const rows = await db
    .select({ d: schema.drives, c: schema.companies, r: schema.driveRules, jdName: schema.files.name })
    .from(schema.drives)
    .innerJoin(schema.companies, eq(schema.companies.id, schema.drives.companyId))
    .leftJoin(schema.driveRules, eq(schema.driveRules.driveId, schema.drives.id))
    .leftJoin(schema.files, eq(schema.files.id, schema.drives.jdFileId))
    .where(sql`${schema.drives.id} in ${inList(ids)}`);
  const [rounds, counts, mine, depts, progs, logos] = await Promise.all([
    db.select().from(schema.rounds).where(sql`${schema.rounds.driveId} in ${inList(ids)}`).orderBy(schema.rounds.sort, schema.rounds.scheduledAt),
    db.execute<{ drive_id: string; n: number }>(sql`select drive_id, count(*)::int as n from applications where drive_id in ${inList(ids)} and status <> 'withdrawn' group by drive_id`),
    db.execute<{ id: string; drive_id: string; status: string; applied_at: Date }>(sql`select id, drive_id, status::text, applied_at from applications where student_id = ${a.id} and drive_id in ${inList(ids)}`),
    db.select({ id: schema.departments.id, code: schema.departments.code }).from(schema.departments),
    db.select({ id: schema.programs.id, code: schema.programs.code }).from(schema.programs),
    fileUrls(db, rows.map((r) => r.c.logoFileId)),
  ]);
  const staff = isPlacementStaff(a);
  const profile = a.roles.some((g) => g.role === "student") ? await asSelf(ctx, (tx) => studentProfile(tx, a.id)) : null;
  const byId = new Map(rows.map((r) => [r.d.id, r]));
  return ids.flatMap((id) => {
    const row = byId.get(id);
    if (!row) return [];
    const { d, c, r } = row;
    const rules = rulesOf(r);
    const app = mine.find((m) => m.drive_id === id);
    return [
      {
        id: d.id,
        company: { id: c.id, name: c.name, logoUrl: c.logoFileId ? (logos.get(c.logoFileId) ?? null) : null, website: c.website },
        title: d.title,
        kind: d.kind,
        description: d.description,
        ctcLpa: d.ctcLpa,
        stipendMonthly: d.stipendMonthly,
        location: d.location,
        status: d.status,
        applyBy: isoReq(d.applyBy),
        jd: d.jdFileId ? { fileId: d.jdFileId, name: row.jdName ?? "Job description" } : null,
        rules: rules
          ? {
              minCgpa: rules.minCgpa,
              maxActiveBacklogs: rules.maxActiveBacklogs,
              departments: depts.filter((x) => rules.departmentIds.includes(x.id)),
              programs: progs.filter((x) => rules.programIds.includes(x.id)),
              graduationYears: rules.graduationYears,
              blockIfOfferAboveLpa: rules.blockIfOfferAboveLpa,
            }
          : null,
        rounds: rounds
          .filter((x) => x.driveId === id)
          .map((x) => ({ id: x.id, name: x.name, kind: x.kind, scheduledAt: x.scheduledAt ? isoReq(x.scheduledAt) : null, venue: x.venue, notes: x.notes })),
        eligibility: profile ? checkEligibility(rules, profile) : null,
        myApplication: app ? { id: app.id, status: app.status, appliedAt: isoReq(app.applied_at) } : null,
        applicantCount: counts.find((x) => x.drive_id === id)?.n ?? 0,
        canManage: staff,
      },
    ];
  });
}

/** Students who pass a drive's rules (SQL mirror of checkEligibility). */
async function eligibleStudentIds(tx: Tx, driveId: string): Promise<string[]> {
  const rows = await tx.execute<{ id: string }>(sql`
    select u.id from users u
    join user_roles ur on ur.user_id = u.id and ur.role = 'student'
    left join academic_records ar on ar.student_id = u.id
    left join batches b on b.id = u.batch_id
    left join drive_rules r on r.drive_id = ${driveId}
    where u.status = 'active'
      and (r.min_cgpa is null or ar.cgpa >= r.min_cgpa)
      and (r.max_active_backlogs is null or coalesce(ar.active_backlogs, 0) <= r.max_active_backlogs)
      and (r.department_ids is null or cardinality(r.department_ids) = 0 or u.department_id = any(r.department_ids))
      and (r.program_ids is null or cardinality(r.program_ids) = 0 or u.program_id = any(r.program_ids))
      and (r.graduation_years is null or cardinality(r.graduation_years) = 0 or b.graduation_year = any(r.graduation_years))
      and (r.block_if_offer_above_lpa is null or not exists (
        select 1 from offers o where o.student_id = u.id and coalesce(o.accepted, true) and o.ctc_lpa >= r.block_if_offer_above_lpa))`);
  return rows.map((r) => r.id);
}

async function applicationViews(tx: DbOrTx, where: ReturnType<typeof sql>): Promise<ApplicationView[]> {
  const rows = await tx.execute<{
    id: string;
    drive_id: string;
    title: string;
    company: string;
    drive_status: string;
    apply_by: Date;
    student_id: string;
    roll_no: string | null;
    email: string;
    cgpa: string | null;
    backlogs: number | null;
    status: ApplicationView["status"];
    resume_file_id: string | null;
    resume_name: string | null;
    note: string | null;
    applied_at: Date;
    updated_at: Date;
  }>(sql`
    select a.id, d.id as drive_id, d.title, c.name as company, d.status::text as drive_status, d.apply_by,
      u.id as student_id, u.roll_no, u.email, ar.cgpa, ar.active_backlogs as backlogs,
      a.status, a.resume_file_id, f.name as resume_name, a.note, a.applied_at, a.updated_at
    from applications a join drives d on d.id = a.drive_id join companies c on c.id = d.company_id
    join users u on u.id = a.student_id left join academic_records ar on ar.student_id = u.id
    left join files f on f.id = a.resume_file_id
    where ${where} order by a.applied_at desc`);
  const minis = await userMinis(tx, rows.map((r) => r.student_id));
  return rows.map((r) => ({
    id: r.id,
    drive: { id: r.drive_id, title: r.title, company: r.company, status: r.drive_status, applyBy: isoReq(r.apply_by) },
    student: {
      ...(minis.get(r.student_id) ?? { id: r.student_id, name: "Student", avatarUrl: null, subtitle: null }),
      rollNo: r.roll_no,
      email: r.email,
      cgpa: r.cgpa == null ? null : Number(r.cgpa),
      activeBacklogs: r.backlogs ?? 0,
    },
    status: r.status,
    resume: r.resume_file_id ? { fileId: r.resume_file_id, name: r.resume_name ?? "Resume" } : null,
    note: r.note,
    appliedAt: isoReq(r.applied_at),
    updatedAt: isoReq(r.updated_at),
  }));
}

async function experienceViews(db: DbOrTx, a: SessionActor, where: ReturnType<typeof sql>, limit = 40): Promise<ExperienceView[]> {
  const rows = await db.execute<{
    id: string;
    company_id: string;
    company_name: string;
    drive_id: string | null;
    author_id: string;
    year: number;
    role: string;
    verdict: ExperienceView["verdict"];
    body: string;
    rounds: { name: string; details: string }[];
    is_anonymous: boolean;
    created_at: Date;
  }>(sql`
    select e.*, c.name as company_name from experiences e join companies c on c.id = e.company_id
    where ${where} order by e.year desc, e.created_at desc limit ${limit}`);
  const minis = await userMinis(db, rows.filter((r) => !r.is_anonymous).map((r) => r.author_id));
  return rows.map((r) => ({
    id: r.id,
    company: { id: r.company_id, name: r.company_name },
    driveId: r.drive_id,
    author: r.is_anonymous ? null : (minis.get(r.author_id) ?? null),
    year: r.year,
    role: r.role,
    verdict: r.verdict,
    body: r.body,
    rounds: r.rounds,
    isAnonymous: r.is_anonymous,
    createdAt: isoReq(r.created_at),
    mine: r.author_id === a.id,
  }));
}

function currentSeason(): string {
  const now = new Date();
  const y = now.getUTCMonth() >= 6 ? now.getUTCFullYear() : now.getUTCFullYear() - 1;
  return `${y}-${String((y + 1) % 100).padStart(2, "0")}`;
}

export const placementModule = [
  implement(api.placement.drives, async (input, ctx) => {
    const a = requireActor(ctx);
    const conds = [isPlacementStaff(a) ? sql`true` : sql`d.status <> 'draft'`];
    if (input.status) conds.push(sql`d.status = ${input.status}`);
    if (input.kind) conds.push(sql`d.kind = ${input.kind}`);
    const rows = await ctx.db.execute<{ id: string }>(sql`
      select d.id from drives d where ${sql.join(conds, sql` and `)}
      order by (d.status = 'open') desc, d.apply_by desc limit 200`);
    let views = await driveViews(ctx, a, rows.map((r) => r.id));
    if (input.eligibleOnly) views = views.filter((v) => v.eligibility?.eligible !== false);
    return views;
  }),

  implement(api.placement.drive, async (input, ctx) => {
    const a = requireActor(ctx);
    const [v] = await driveViews(ctx, a, [input.id]);
    if (!v || (v.status === "draft" && !isPlacementStaff(a))) throw notFound("Drive");
    return v;
  }),

  implement(api.placement.apply, async (input, ctx) => {
    const a = requireActor(ctx);
    const [v] = await driveViews(ctx, a, [input.id]);
    const drive = must(v, "Drive");
    if (drive.status !== "open") throw badRequest("Applications for this drive are closed.");
    if (new Date(drive.applyBy) < new Date()) throw badRequest("The application deadline has passed.");
    if (!drive.eligibility) throw forbidden("Only students can apply.");
    if (!drive.eligibility.eligible) throw forbidden(`You're not eligible: ${drive.eligibility.reasons.join("; ")}.`);
    if (input.resumeFileId) {
      const [f] = await ctx.db.select().from(schema.files).where(eq(schema.files.id, input.resumeFileId)).limit(1);
      if (!f || f.ownerId !== a.id || f.status !== "ready") throw badRequest("Upload your resume first.");
    }
    try {
      await ctx.db
        .insert(schema.applications)
        .values({ driveId: input.id, studentId: a.id, resumeFileId: input.resumeFileId ?? null, note: input.note ?? null })
        .onConflictDoUpdate({
          target: [schema.applications.driveId, schema.applications.studentId],
          set: { status: "applied", resumeFileId: input.resumeFileId ?? null, note: input.note ?? null, updatedAt: new Date() },
          where: sql`${schema.applications.status} = 'withdrawn'`,
        });
    } catch (err) {
      if (isUniqueViolation(err)) throw conflict("You've already applied.");
      throw err;
    }
    return must((await driveViews(ctx, a, [input.id]))[0]);
  }),

  implement(api.placement.withdraw, async (input, ctx) => {
    const a = requireActor(ctx);
    const res = await ctx.db
      .update(schema.applications)
      .set({ status: "withdrawn", updatedAt: new Date() })
      .where(and(eq(schema.applications.driveId, input.id), eq(schema.applications.studentId, a.id), sql`${schema.applications.status} in ('applied', 'shortlisted')`))
      .returning();
    if (!res.length) throw badRequest("There's no active application to withdraw.");
    return must((await driveViews(ctx, a, [input.id]))[0]);
  }),

  implement(api.placement.myApplications, async (_input, ctx) => {
    const a = requireActor(ctx);
    return asSelf(ctx, (tx) => applicationViews(tx, sql`a.student_id = ${a.id}`));
  }),

  implement(api.placement.stats, async (input, ctx) => {
    requireActor(ctx);
    const season = input.season ?? currentSeason();
    const start = `${season.slice(0, 4)}-07-01`;
    const end = `${Number(season.slice(0, 4)) + 1}-07-01`;
    const [overall] = await ctx.db.execute<{ drives: number; offers: number; placed: number; highest: string | null; median: string | null }>(sql`
      select (select count(*) from drives d where d.created_at >= ${start} and d.created_at < ${end} and d.status <> 'draft')::int as drives,
             count(o.*)::int as offers, count(distinct o.student_id)::int as placed,
             max(o.ctc_lpa) as highest, percentile_cont(0.5) within group (order by o.ctc_lpa) as median
      from offers o where o.created_at >= ${start} and o.created_at < ${end}`);
    const byDept = await ctx.db.execute<{ code: string; offers: number; median: string | null }>(sql`
      select d.code, count(o.*)::int as offers, percentile_cont(0.5) within group (order by o.ctc_lpa) as median
      from offers o join users u on u.id = o.student_id join departments d on d.id = u.department_id
      where o.created_at >= ${start} and o.created_at < ${end} group by d.code order by offers desc`);
    return {
      season,
      drives: overall?.drives ?? 0,
      offers: overall?.offers ?? 0,
      studentsPlaced: overall?.placed ?? 0,
      highestCtc: overall?.highest == null ? null : Number(overall.highest),
      medianCtc: overall?.median == null ? null : Math.round(Number(overall.median) * 100) / 100,
      byDepartment: byDept.map((d) => ({ code: d.code, offers: d.offers, medianCtc: d.median == null ? null : Math.round(Number(d.median) * 100) / 100 })),
    };
  }),

  implement(api.placement.companies, async (input, ctx) => {
    requireActor(ctx);
    const rows = await ctx.db.execute<{ id: string; name: string; website: string | null; sector: string | null; description: string | null; logo_file_id: string | null; n: number }>(sql`
      select c.*, (select count(*) from drives d where d.company_id = c.id and d.status <> 'draft')::int as n
      from companies c ${input.q ? sql`where c.name ilike ${likeTerm(input.q)}` : sql``} order by c.name limit 300`);
    const logos = await fileUrls(ctx.db, rows.map((r) => r.logo_file_id));
    return rows.map((r) => ({ id: r.id, name: r.name, website: r.website, sector: r.sector, description: r.description, logoUrl: r.logo_file_id ? (logos.get(r.logo_file_id) ?? null) : null, driveCount: r.n }));
  }),

  implement(api.placement.createCompany, async (input, ctx) => {
    const a = requirePlacementStaff(ctx);
    try {
      const [c] = await ctx.db.insert(schema.companies).values({ ...input, website: input.website ?? null, sector: input.sector ?? null, description: input.description ?? null, logoFileId: input.logoFileId ?? null }).returning();
      const co = must(c);
      if (co.logoFileId) {
        const [f] = await ctx.db.select().from(schema.files).where(eq(schema.files.id, co.logoFileId)).limit(1);
        if (f) {
          await makeFilePublic(f);
          await ctx.db.update(schema.files).set({ visibility: "public" }).where(eq(schema.files.id, f.id));
        }
      }
      await audit(ctx.db, a, "company.create", "company", co.id, { name: co.name });
      return { id: co.id, name: co.name, website: co.website, sector: co.sector, description: co.description, logoUrl: null, driveCount: 0 };
    } catch (err) {
      if (isUniqueViolation(err)) throw conflict("That company already exists.");
      throw err;
    }
  }),

  implement(api.placement.createDrive, async (input, ctx) => {
    const a = requirePlacementStaff(ctx);
    const { rules, ...drive } = input;
    const id = await asAuthorized(ctx, async (tx) => {
      const [d] = await tx
        .insert(schema.drives)
        .values({ ...drive, ctcLpa: drive.ctcLpa ?? null, stipendMonthly: drive.stipendMonthly ?? null, location: drive.location ?? null, jdFileId: drive.jdFileId ?? null, applyBy: new Date(drive.applyBy), createdBy: a.id })
        .returning();
      const driveId = must(d).id;
      if (rules) await tx.insert(schema.driveRules).values({ driveId, ...rules });
      if (drive.status === "open") await announceDrive(tx, driveId);
      await audit(tx, a, "drive.create", "drive", driveId, { title: drive.title });
      return driveId;
    });
    return must((await driveViews(ctx, a, [id]))[0]);
  }),

  implement(api.placement.updateDrive, async (input, ctx) => {
    const a = requirePlacementStaff(ctx);
    const [d] = await ctx.db.select().from(schema.drives).where(eq(schema.drives.id, input.id)).limit(1);
    const drive = must(d, "Drive");
    const { id, applyBy, ...rest } = input;
    await asAuthorized(ctx, async (tx) => {
      await tx.update(schema.drives).set({ ...rest, ...(applyBy ? { applyBy: new Date(applyBy) } : {}) }).where(eq(schema.drives.id, id));
      if (rest.status === "open" && drive.status !== "open") await announceDrive(tx, id);
      await audit(tx, a, "drive.update", "drive", id, input);
    });
    return must((await driveViews(ctx, a, [id]))[0]);
  }),

  implement(api.placement.setRules, async (input, ctx) => {
    const a = requirePlacementStaff(ctx);
    const { id, ...rules } = input;
    await ctx.db.insert(schema.driveRules).values({ driveId: id, ...rules }).onConflictDoUpdate({ target: schema.driveRules.driveId, set: rules });
    await audit(ctx.db, a, "drive.rules", "drive", id, rules);
    return must((await driveViews(ctx, a, [id]))[0], "Drive");
  }),

  implement(api.placement.addRound, async (input, ctx) => {
    const a = requirePlacementStaff(ctx);
    const { id, ...round } = input;
    await ctx.db.transaction(async (tx) => {
      const [n] = await tx.execute<{ n: number }>(sql`select count(*)::int as n from rounds where drive_id = ${id}`);
      await tx.insert(schema.rounds).values({ driveId: id, ...round, scheduledAt: round.scheduledAt ? new Date(round.scheduledAt) : null, venue: round.venue ?? null, notes: round.notes ?? null, sort: n?.n ?? 0 });
      const [d] = await tx.select({ title: schema.drives.title, company: schema.companies.name }).from(schema.drives).innerJoin(schema.companies, eq(schema.companies.id, schema.drives.companyId)).where(eq(schema.drives.id, id));
      const applicants = await withBypass(tx, () => tx.execute<{ student_id: string }>(sql`select student_id from applications where drive_id = ${id} and status in ('applied','shortlisted')`));
      await notifyUsers(tx, applicants.map((x) => x.student_id), {
        kind: "drive.round",
        title: `${d?.company ?? "Drive"}: ${round.name} scheduled`,
        body: round.scheduledAt ? new Date(round.scheduledAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" }) : "Check the drive for details",
        data: { route: `/placement/${id}`, category: "placement" },
      });
      await audit(tx, a, "drive.round", "drive", id, round);
    });
    return must((await driveViews(ctx, a, [id]))[0]);
  }),

  implement(api.placement.applications, async (input, ctx) => {
    requirePlacementStaff(ctx);
    return asAuthorized(ctx, (tx) => applicationViews(tx, sql`a.drive_id = ${input.id} ${input.status ? sql`and a.status = ${input.status}` : sql``}`));
  }),

  implement(api.placement.setApplicationStatus, async (input, ctx) => {
    const a = requirePlacementStaff(ctx);
    return asAuthorized(ctx, async (tx) => {
      const [d] = await tx
        .select({ d: schema.drives, company: schema.companies.name })
        .from(schema.drives)
        .innerJoin(schema.companies, eq(schema.companies.id, schema.drives.companyId))
        .where(eq(schema.drives.id, input.id));
      const drive = must(d, "Drive");
      const updated = await tx
        .update(schema.applications)
        .set({ status: input.status, updatedAt: new Date() })
        .where(and(eq(schema.applications.driveId, input.id), sql`${schema.applications.id} in ${inList(input.applicationIds)}`))
        .returning();
      const students = updated.map((u) => u.studentId);
      if (input.status === "selected") {
        for (const sid of students) {
          await tx.insert(schema.offers).values({ driveId: input.id, studentId: sid, ctcLpa: drive.d.ctcLpa }).onConflictDoNothing();
        }
      }
      const msg = { applied: "Application reopened", shortlisted: "You're shortlisted", rejected: "Application update", selected: "Congratulations, you're selected!", withdrawn: "Application withdrawn" }[input.status];
      await notifyUsers(tx, students, {
        kind: "drive.status",
        title: `${drive.company}: ${msg}`,
        body: drive.d.title,
        data: { route: `/placement/${input.id}`, category: "placement" },
      });
      await audit(tx, a, "applications.status", "drive", input.id, { status: input.status, count: updated.length });
      return { updated: updated.length };
    });
  }),

  implement(api.placement.experiences, async (input, ctx) => {
    const a = requireActor(ctx);
    const conds = [sql`true`];
    if (input.companyId) conds.push(sql`e.company_id = ${input.companyId}`);
    if (input.q) conds.push(sql`(c.name ilike ${likeTerm(input.q)} or e.role ilike ${likeTerm(input.q)} or e.body ilike ${likeTerm(input.q)})`);
    return experienceViews(ctx.db, a, sql.join(conds, sql` and `), input.limit);
  }),

  implement(api.placement.experience, async (input, ctx) => {
    const a = requireActor(ctx);
    return must((await experienceViews(ctx.db, a, sql`e.id = ${input.id}`))[0], "Experience");
  }),

  implement(api.placement.shareExperience, async (input, ctx) => {
    const a = requireActor(ctx);
    const [e] = await ctx.db
      .insert(schema.experiences)
      .values({ ...input, driveId: input.driveId ?? null, authorId: a.id })
      .returning();
    await enqueue(ctx.db, "ai.index", { kind: "experience", refId: must(e).id });
    return must((await experienceViews(ctx.db, a, sql`e.id = ${must(e).id}`))[0]);
  }),

  implement(api.placement.deleteExperience, async (input, ctx) => {
    const a = requireActor(ctx);
    const [e] = await ctx.db.select().from(schema.experiences).where(eq(schema.experiences.id, input.id)).limit(1);
    const exp = must(e, "Experience");
    if (exp.authorId !== a.id && !isPlacementStaff(a)) throw forbidden();
    await ctx.db.delete(schema.experiences).where(eq(schema.experiences.id, exp.id));
    return { ok: true };
  }),
];

/** RLS bypass for the rest of the current transaction (placement staff already authorised). */
async function withBypass<T>(tx: Tx, fn: () => Promise<T>): Promise<T> {
  await tx.execute(sql`select set_config('app.bypass_rls', 'on', true)`);
  return fn();
}

/** When a drive opens, tell every eligible student. */
async function announceDrive(tx: Tx, driveId: string) {
  await tx.execute(sql`select set_config('app.bypass_rls', 'on', true)`);
  const [d] = await tx
    .select({ title: schema.drives.title, company: schema.companies.name, applyBy: schema.drives.applyBy })
    .from(schema.drives)
    .innerJoin(schema.companies, eq(schema.companies.id, schema.drives.companyId))
    .where(eq(schema.drives.id, driveId));
  if (!d) return;
  const ids = await eligibleStudentIds(tx, driveId);
  await notifyUsers(tx, ids, {
    kind: "drive.open",
    title: `${d.company} is hiring: ${d.title}`,
    body: `You're eligible. Apply by ${d.applyBy.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" })}`,
    data: { route: `/placement/${driveId}`, category: "placement" },
  });
  await enqueue(tx, "ai.index", { kind: "drive", refId: driveId });
}
