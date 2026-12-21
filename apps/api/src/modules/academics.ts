import { api, type AssessmentView, type CourseCard, type CourseView, type MaterialView, type OfferingAdminView } from "@nav/contracts";
import { FAILING_GRADES, GRADE_SCALE, hasRole, weightedGpa } from "@nav/core";
import { and, eq, isNull, schema, sql, type DbOrTx } from "@nav/db";
import { enqueue, notifyUsers, parseClock, parseCsv } from "@nav/server";
import { asAuthorized, asSelf, audit, requireActor, requireStaff, type Ctx, type SessionActor } from "../context";
import { badRequest, forbidden, isUniqueViolation, conflict, must, notFound } from "../http";
import { implement } from "../route";
import { facultyByOffering, myOfferingIds, offeringAccess, offeringMeta, statsView, studentTallies } from "../services/academic";
import { inList, likeTerm, pgArr } from "../sqlh";
import { iso, isoReq, userMinis } from "../views";
import { slotViewsFor } from "./timetable-views";

// ───────────── helpers ─────────────

async function studentCounts(db: DbOrTx, ids: string[]) {
  const map = new Map<string, number>();
  if (!ids.length) return map;
  const rows = await db.execute<{ offering_id: string; n: number }>(
    sql`select offering_id, count(*)::int as n from enrollments where offering_id in ${inList(ids)} group by offering_id`,
  );
  for (const r of rows) map.set(r.offering_id, r.n);
  return map;
}

async function courseCards(ctx: Ctx, actor: SessionActor, ids: string[], withAttendance: boolean): Promise<CourseCard[]> {
  if (!ids.length) return [];
  const [meta, faculty, counts] = await Promise.all([offeringMeta(ctx.db, ids), facultyByOffering(ctx.db, ids), studentCounts(ctx.db, ids)]);
  const tallies = withAttendance ? await asSelf(ctx, (tx) => studentTallies(tx, actor.id, ids)) : new Map();
  return ids
    .map((id) => meta.get(id))
    .filter((m) => m !== undefined)
    .sort((a, b) => a.code.localeCompare(b.code))
    .map((m) => ({
      offeringId: m.id,
      course: { id: m.courseId, code: m.code, name: m.name, credits: m.credits },
      semester: m.semester,
      academicYear: m.academicYear,
      term: m.term,
      section: { id: m.sectionId, label: m.sectionLabel },
      faculty: faculty.get(m.id) ?? [],
      attendance: withAttendance ? statsView(tallies.get(m.id), m.minAttendancePct) : null,
      studentCount: counts.get(m.id) ?? 0,
    }));
}

async function courseViews(db: DbOrTx, where: ReturnType<typeof sql>, limit = 50): Promise<CourseView[]> {
  const rows = await db.execute<{
    id: string;
    code: string;
    name: string;
    credits: string;
    ltp: string | null;
    description: string | null;
    department_id: string;
    department_code: string;
    material_count: number;
  }>(sql`
    select c.id, c.code, c.name, c.credits, c.ltp, c.description, d.id as department_id, d.code as department_code,
           (select count(*)::int from course_materials m where m.course_id = c.id) as material_count
    from courses c join departments d on d.id = c.department_id
    where ${where} order by c.code limit ${limit}`);
  return rows.map((r) => ({
    id: r.id,
    code: r.code,
    name: r.name,
    credits: Number(r.credits),
    ltp: r.ltp,
    description: r.description,
    department: { id: r.department_id, code: r.department_code },
    materialCount: r.material_count,
  }));
}

async function materialViews(db: DbOrTx, actorId: string, where: ReturnType<typeof sql>): Promise<MaterialView[]> {
  const rows = await db.execute<{
    id: string;
    course_id: string;
    kind: string;
    title: string;
    description: string | null;
    file_id: string | null;
    file_name: string | null;
    file_mime: string | null;
    file_size: string | null;
    url: string | null;
    year: number | null;
    is_official: boolean;
    score: number;
    my_vote: number | null;
    uploaded_by: string;
    created_at: Date;
  }>(sql`
    select m.id, m.course_id, m.kind, m.title, m.description, m.file_id, f.name as file_name, f.mime as file_mime, f.size as file_size,
           m.url, m.year, m.is_official, m.score, v.value as my_vote, m.uploaded_by, m.created_at
    from course_materials m
    left join files f on f.id = m.file_id
    left join material_votes v on v.material_id = m.id and v.user_id = ${actorId}
    where ${where}
    order by m.is_official desc, m.score desc, m.created_at desc
    limit 200`);
  const minis = await userMinis(db, rows.map((r) => r.uploaded_by));
  return rows.map((r) => ({
    id: r.id,
    courseId: r.course_id,
    kind: r.kind,
    title: r.title,
    description: r.description,
    file: r.file_id ? { id: r.file_id, name: r.file_name as string, mime: r.file_mime as string, size: Number(r.file_size) } : null,
    url: r.url,
    year: r.year,
    isOfficial: r.is_official,
    score: r.score,
    myVote: r.my_vote ?? 0,
    uploadedBy: minis.get(r.uploaded_by) ?? { id: r.uploaded_by, name: "Former member", avatarUrl: null, subtitle: null },
    createdAt: isoReq(r.created_at),
  }));
}

/** Assessment views. Students see published ones with their own marks; managers see all with class stats. */
async function assessmentViews(ctx: Ctx, actor: SessionActor, offeringId: string, manage: boolean): Promise<AssessmentView[]> {
  const rows = await ctx.db
    .select({ a: schema.assessments, fileName: schema.files.name })
    .from(schema.assessments)
    .leftJoin(schema.files, eq(schema.files.id, schema.assessments.attachmentFileId))
    .where(and(eq(schema.assessments.offeringId, offeringId), manage ? undefined : eq(schema.assessments.published, true)))
    .orderBy(sql`coalesce(${schema.assessments.dueAt}, ${schema.assessments.createdAt})`);
  const ids = rows.map((r) => r.a.id);
  const mine = new Map<string, { marks: number | null; absent: boolean; remarks: string | null }>();
  const stats = new Map<string, { count: number; avg: number | null; max: number | null }>();
  if (ids.length && !manage) {
    await asSelf(ctx, async (tx) => {
      const ms = await tx.execute<{ assessment_id: string; marks: string | null; absent: boolean; remarks: string | null }>(sql`
        select assessment_id, marks, absent, remarks from marks
        where student_id = ${actor.id} and superseded_at is null and assessment_id in ${inList(ids)}`);
      for (const m of ms) mine.set(m.assessment_id, { marks: m.marks === null ? null : Number(m.marks), absent: m.absent, remarks: m.remarks });
    });
  }
  if (ids.length && manage) {
    await asAuthorized(ctx, async (tx) => {
      const ss = await tx.execute<{ assessment_id: string; n: number; avg: string | null; max: string | null }>(sql`
        select assessment_id, count(*)::int as n, avg(marks) as avg, max(marks) as max from marks
        where superseded_at is null and assessment_id in ${inList(ids)} group by assessment_id`);
      for (const s of ss) stats.set(s.assessment_id, { count: s.n, avg: s.avg === null ? null : Math.round(Number(s.avg) * 100) / 100, max: s.max === null ? null : Number(s.max) });
    });
  }
  return rows.map(({ a, fileName }) => ({
    id: a.id,
    name: a.name,
    kind: a.kind,
    maxMarks: a.maxMarks,
    weightPct: a.weightPct,
    dueAt: iso(a.dueAt),
    description: a.description,
    attachment: a.attachmentFileId ? { fileId: a.attachmentFileId, name: fileName ?? "Attachment" } : null,
    published: a.published,
    myMarks: manage ? null : (mine.get(a.id) ?? null),
    stats: manage ? (stats.get(a.id) ?? { count: 0, avg: null, max: null }) : null,
  }));
}

async function offeringAdminViews(db: DbOrTx, where: ReturnType<typeof sql>): Promise<OfferingAdminView[]> {
  const rows = await db.execute<{ id: string; is_active: boolean }>(sql`
    select o.id, o.is_active from course_offerings o join courses c on c.id = o.course_id where ${where} order by c.code limit 500`);
  const ids = rows.map((r) => r.id);
  const [meta, faculty, counts] = await Promise.all([offeringMeta(db, ids), facultyByOffering(db, ids), studentCounts(db, ids)]);
  return rows.flatMap((r) => {
    const m = meta.get(r.id);
    if (!m) return [];
    return [
      {
        id: m.id,
        course: { id: m.courseId, code: m.code, name: m.name },
        section: { id: m.sectionId, label: m.sectionLabel },
        semester: m.semester,
        academicYear: m.academicYear,
        term: m.term,
        minAttendancePct: m.minAttendancePct,
        isActive: r.is_active,
        faculty: faculty.get(m.id) ?? [],
        studentCount: counts.get(m.id) ?? 0,
      },
    ];
  });
}

async function manageAccess(ctx: Ctx, offeringId: string) {
  const a = requireActor(ctx);
  const access = await offeringAccess(ctx.db, a, offeringId);
  if (!access) throw notFound("Course offering");
  if (!access.canManage) throw forbidden("Only this course's faculty or department admins can do that.");
  return { actor: a, access };
}

/** Map roll numbers / ids to student ids among an offering's enrolled students. */
async function resolveStudents(db: DbOrTx, offeringId: string, refs: ({ studentId: string } | { rollNo: string })[]) {
  const rows = await db.execute<{ id: string; roll_no: string | null }>(sql`
    select u.id, u.roll_no from enrollments e join users u on u.id = e.student_id where e.offering_id = ${offeringId}`);
  const byId = new Set(rows.map((r) => r.id));
  const byRoll = new Map(rows.filter((r) => r.roll_no).map((r) => [(r.roll_no as string).toLowerCase(), r.id]));
  return refs.map((ref) => ("studentId" in ref ? (byId.has(ref.studentId) ? ref.studentId : null) : (byRoll.get(ref.rollNo.toLowerCase()) ?? null)));
}

async function assertCanManageCourse(ctx: Ctx, departmentId: string) {
  const a = requireActor(ctx);
  if (!hasRole(a, "dept_admin", { type: "department", id: departmentId })) throw forbidden("Only department admins can manage courses.");
  return a;
}

// ───────────── handlers ─────────────

export const academicsModule = [
  implement(api.courses.mine, async (_input, ctx) => {
    const a = requireActor(ctx);
    const { enrolled, teaching } = await myOfferingIds(ctx.db, a.id);
    const [mine, taught] = await Promise.all([courseCards(ctx, a, enrolled, true), courseCards(ctx, a, teaching, false)]);
    return [...mine, ...taught];
  }),

  implement(api.courses.search, async (input, ctx) => {
    requireActor(ctx);
    const conds = [sql`true`];
    if (input.q) conds.push(sql`(c.code ilike ${likeTerm(input.q)} or c.name ilike ${likeTerm(input.q)})`);
    if (input.departmentId) conds.push(sql`c.department_id = ${input.departmentId}`);
    return courseViews(ctx.db, sql.join(conds, sql` and `), input.limit);
  }),

  implement(api.courses.get, async (input, ctx) => {
    requireActor(ctx);
    return must((await courseViews(ctx.db, sql`c.id = ${input.id}`))[0], "Course");
  }),

  implement(api.courses.create, async (input, ctx) => {
    const a = await assertCanManageCourse(ctx, input.departmentId);
    try {
      const [c] = await ctx.db.insert(schema.courses).values({ ...input, ltp: input.ltp ?? null, description: input.description ?? null }).returning();
      await audit(ctx.db, a, "course.create", "course", must(c).id, input);
      return must((await courseViews(ctx.db, sql`c.id = ${must(c).id}`))[0]);
    } catch (err) {
      if (isUniqueViolation(err)) throw conflict(`A course with code ${input.code} already exists.`);
      throw err;
    }
  }),

  implement(api.courses.update, async (input, ctx) => {
    const [c] = await ctx.db.select().from(schema.courses).where(eq(schema.courses.id, input.id)).limit(1);
    const course = must(c, "Course");
    const a = await assertCanManageCourse(ctx, course.departmentId);
    const { id, ...patch } = input;
    await ctx.db.update(schema.courses).set(patch).where(eq(schema.courses.id, id));
    await audit(ctx.db, a, "course.update", "course", id, patch);
    return must((await courseViews(ctx.db, sql`c.id = ${id}`))[0]);
  }),

  implement(api.courses.materials, async (input, ctx) => {
    const a = requireActor(ctx);
    return materialViews(ctx.db, a.id, sql`m.course_id = ${input.id} ${input.kind ? sql`and m.kind = ${input.kind}` : sql``}`);
  }),

  implement(api.courses.addMaterial, async (input, ctx) => {
    const a = requireActor(ctx);
    const [c] = await ctx.db.select().from(schema.courses).where(eq(schema.courses.id, input.id)).limit(1);
    const course = must(c, "Course");
    if (input.fileId) {
      const [f] = await ctx.db.select().from(schema.files).where(eq(schema.files.id, input.fileId)).limit(1);
      if (!f || f.ownerId !== a.id || f.status !== "ready") throw badRequest("Upload the file first.");
    }
    const teaches = await ctx.db.execute<{ ok: boolean }>(sql`
      select exists(select 1 from teaching_assignments t join course_offerings o on o.id = t.offering_id
                    where o.course_id = ${course.id} and t.faculty_id = ${a.id}) as ok`);
    const isOfficial = Boolean(teaches[0]?.ok) || hasRole(a, "dept_admin", { type: "department", id: course.departmentId });
    const [m] = await ctx.db
      .insert(schema.courseMaterials)
      .values({
        courseId: course.id,
        offeringId: input.offeringId ?? null,
        kind: input.kind,
        title: input.title,
        description: input.description ?? null,
        fileId: input.fileId ?? null,
        url: input.url ?? null,
        year: input.year ?? null,
        isOfficial,
        uploadedBy: a.id,
      })
      .returning();
    const mat = must(m);
    await enqueue(ctx.db, "ai.index", { kind: "material", refId: mat.id });
    return must((await materialViews(ctx.db, a.id, sql`m.id = ${mat.id}`))[0]);
  }),

  implement(api.courses.voteMaterial, async (input, ctx) => {
    const a = requireActor(ctx);
    return ctx.db.transaction(async (tx) => {
      if (input.value === 0) {
        await tx.delete(schema.materialVotes).where(and(eq(schema.materialVotes.materialId, input.id), eq(schema.materialVotes.userId, a.id)));
      } else {
        await tx
          .insert(schema.materialVotes)
          .values({ materialId: input.id, userId: a.id, value: input.value })
          .onConflictDoUpdate({ target: [schema.materialVotes.materialId, schema.materialVotes.userId], set: { value: input.value } });
      }
      const [r] = await tx.execute<{ score: number }>(sql`
        update course_materials set score = coalesce((select sum(value)::int from material_votes where material_id = ${input.id}), 0)
        where id = ${input.id} returning score`);
      if (!r) throw notFound("Material");
      return { score: r.score, myVote: input.value };
    });
  }),

  implement(api.courses.deleteMaterial, async (input, ctx) => {
    const a = requireActor(ctx);
    const [m] = await ctx.db
      .select({ m: schema.courseMaterials, dept: schema.courses.departmentId })
      .from(schema.courseMaterials)
      .innerJoin(schema.courses, eq(schema.courses.id, schema.courseMaterials.courseId))
      .where(eq(schema.courseMaterials.id, input.id))
      .limit(1);
    const row = must(m, "Material");
    if (row.m.uploadedBy !== a.id && !hasRole(a, ["dept_admin", "faculty"], { type: "department", id: row.dept })) throw forbidden();
    await ctx.db.delete(schema.courseMaterials).where(eq(schema.courseMaterials.id, input.id));
    await audit(ctx.db, a, "material.delete", "course_material", input.id);
    return { ok: true };
  }),

  // ───────────── offerings ─────────────
  implement(api.offerings.list, async (input, ctx) => {
    requireStaff(ctx);
    const conds = [sql`true`];
    if (input.sectionId) conds.push(sql`o.section_id = ${input.sectionId}`);
    if (input.courseId) conds.push(sql`o.course_id = ${input.courseId}`);
    if (input.academicYear) conds.push(sql`o.academic_year = ${input.academicYear}`);
    if (input.term) conds.push(sql`o.term = ${input.term}`);
    return offeringAdminViews(ctx.db, sql.join(conds, sql` and `));
  }),

  implement(api.offerings.get, async (input, ctx) => {
    const a = requireActor(ctx);
    const access = await offeringAccess(ctx.db, a, input.id);
    if (!access) throw notFound("Course offering");
    const staffViewer = access.canManage || hasRole(a, ["dept_admin", "class_rep", "faculty", "super_admin"]);
    if (!access.isStudent && !staffViewer) throw forbidden("You're not enrolled in this course.");
    const m = access.meta;
    const [cards, course, slots, assessments, materials] = await Promise.all([
      courseCards(ctx, a, [m.id], access.isStudent),
      ctx.db.select().from(schema.courses).where(eq(schema.courses.id, m.courseId)).limit(1),
      slotViewsFor(ctx.db, sql`t.offering_id = ${m.id}`),
      assessmentViews(ctx, a, m.id, access.canManage),
      materialViews(ctx.db, a.id, sql`m.course_id = ${m.courseId} and m.is_official`),
    ]);
    const card = must(cards[0]);
    const c = must(course[0]);
    const myGrade = access.isStudent
      ? await asSelf(ctx, async (tx) => {
          const [g] = await tx.execute<{ grade: string; grade_points: string }>(sql`
            select grade, grade_points from grade_publications where offering_id = ${m.id} and student_id = ${a.id} and superseded_at is null`);
          return g ? { grade: g.grade, gradePoints: Number(g.grade_points) } : null;
        })
      : null;
    return {
      ...card,
      course: { ...card.course, description: c.description, ltp: c.ltp, departmentId: c.departmentId },
      slots,
      assessments,
      materials,
      myGrade,
      canManage: access.canManage,
    };
  }),

  implement(api.offerings.create, async (input, ctx) => {
    const [c] = await ctx.db.select().from(schema.courses).where(eq(schema.courses.id, input.courseId)).limit(1);
    const course = must(c, "Course");
    const a = await assertCanManageCourse(ctx, course.departmentId);
    const id = await ctx.db.transaction(async (tx) => {
      let off;
      try {
        [off] = await tx
          .insert(schema.courseOfferings)
          .values({
            courseId: input.courseId,
            sectionId: input.sectionId,
            semester: input.semester,
            academicYear: input.academicYear,
            term: input.term,
            minAttendancePct: input.minAttendancePct,
          })
          .returning();
      } catch (err) {
        if (isUniqueViolation(err)) throw conflict("This course is already offered to that section this term.");
        throw err;
      }
      const offeringId = must(off).id;
      if (input.enrollSection) {
        await tx.execute(sql`
          insert into enrollments (offering_id, student_id)
          select ${offeringId}, u.id from users u join user_roles r on r.user_id = u.id and r.role = 'student'
          where u.section_id = ${input.sectionId} and u.status = 'active'
          on conflict do nothing`);
      }
      for (const fid of input.facultyIds) {
        await tx.insert(schema.teachingAssignments).values({ offeringId, facultyId: fid }).onConflictDoNothing();
      }
      await audit(tx, a, "offering.create", "course_offering", offeringId, input);
      return offeringId;
    });
    return must((await offeringAdminViews(ctx.db, sql`o.id = ${id}`))[0]);
  }),

  implement(api.offerings.update, async (input, ctx) => {
    const { actor } = await manageAccess(ctx, input.id);
    const { id, ...patch } = input;
    await ctx.db.update(schema.courseOfferings).set(patch).where(eq(schema.courseOfferings.id, id));
    await audit(ctx.db, actor, "offering.update", "course_offering", id, patch);
    return must((await offeringAdminViews(ctx.db, sql`o.id = ${id}`))[0]);
  }),

  implement(api.offerings.enroll, async (input, ctx) => {
    const { actor, access } = await manageAccess(ctx, input.id);
    let enrolled = 0;
    await ctx.db.transaction(async (tx) => {
      if (input.wholeSection) {
        const r = await tx.execute(sql`
          insert into enrollments (offering_id, student_id)
          select ${input.id}, u.id from users u join user_roles r on r.user_id = u.id and r.role = 'student'
          where u.section_id = ${access.meta.sectionId} and u.status = 'active' on conflict do nothing`);
        enrolled += r.count;
      }
      const ids = [...(input.studentIds ?? [])];
      if (input.rollNos?.length) {
        const rows = await tx.execute<{ id: string }>(sql`select id from users where roll_no = any(${pgArr(input.rollNos)}::text[])`);
        ids.push(...rows.map((r) => r.id));
      }
      for (const sid of ids) {
        const r = await tx.insert(schema.enrollments).values({ offeringId: input.id, studentId: sid }).onConflictDoNothing().returning();
        enrolled += r.length;
      }
      await audit(tx, actor, "offering.enroll", "course_offering", input.id, { enrolled });
    });
    return { enrolled };
  }),

  implement(api.offerings.unenroll, async (input, ctx) => {
    const { actor } = await manageAccess(ctx, input.id);
    await ctx.db.delete(schema.enrollments).where(and(eq(schema.enrollments.offeringId, input.id), eq(schema.enrollments.studentId, input.studentId)));
    await audit(ctx.db, actor, "offering.unenroll", "course_offering", input.id, { studentId: input.studentId });
    return { ok: true };
  }),

  implement(api.offerings.setFaculty, async (input, ctx) => {
    const { actor, access } = await manageAccess(ctx, input.id);
    if (!hasRole(actor, "dept_admin", { type: "department", id: access.meta.departmentId })) throw forbidden("Only department admins can change who teaches a course.");
    await ctx.db.transaction(async (tx) => {
      await tx.delete(schema.teachingAssignments).where(eq(schema.teachingAssignments.offeringId, input.id));
      for (const fid of input.facultyIds) await tx.insert(schema.teachingAssignments).values({ offeringId: input.id, facultyId: fid });
      await audit(tx, actor, "offering.faculty", "course_offering", input.id, { facultyIds: input.facultyIds });
    });
    return must((await offeringAdminViews(ctx.db, sql`o.id = ${input.id}`))[0]);
  }),

  implement(api.offerings.roster, async (input, ctx) => {
    const a = requireActor(ctx);
    const access = await offeringAccess(ctx.db, a, input.id);
    if (!access) throw notFound("Course offering");
    if (!access.canManage && !hasRole(a, "class_rep", { type: "section", id: access.meta.sectionId })) throw forbidden();
    return asAuthorized(ctx, async (tx) => {
      const rows = await tx.execute<{ id: string; roll_no: string | null; email: string; held: number; attended: number }>(sql`
        select u.id, u.roll_no, u.email,
          coalesce((select count(*) filter (where r.status <> 'excused') from attendance_records r join attendance_sessions s on s.id = r.session_id
                    where s.offering_id = ${input.id} and r.student_id = u.id), 0)::int as held,
          coalesce((select count(*) filter (where r.status in ('present','late')) from attendance_records r join attendance_sessions s on s.id = r.session_id
                    where s.offering_id = ${input.id} and r.student_id = u.id), 0)::int as attended
        from enrollments e join users u on u.id = e.student_id
        where e.offering_id = ${input.id}
        order by u.roll_no nulls last, u.name`);
      const minis = await userMinis(tx, rows.map((r) => r.id));
      return rows.map((r) => ({
        student: { ...(minis.get(r.id) ?? { id: r.id, name: "Student", avatarUrl: null, subtitle: null }), rollNo: r.roll_no, email: r.email },
        attendance: statsView({ held: r.held, attended: r.attended }, access.meta.minAttendancePct),
      }));
    });
  }),

  implement(api.offerings.createAssessment, async (input, ctx) => {
    const { actor, access } = await manageAccess(ctx, input.id);
    const [row] = await ctx.db.transaction(async (tx) => {
      const r = await tx
        .insert(schema.assessments)
        .values({
          offeringId: input.id,
          name: input.name,
          kind: input.kind,
          maxMarks: input.maxMarks,
          weightPct: input.weightPct ?? null,
          dueAt: input.dueAt ? new Date(input.dueAt) : null,
          description: input.description ?? null,
          attachmentFileId: input.attachmentFileId ?? null,
          published: input.published,
          createdBy: actor.id,
        })
        .returning();
      if (input.published && (input.kind === "assignment" || input.dueAt)) {
        const students = await tx.execute<{ student_id: string }>(sql`select student_id from enrollments where offering_id = ${input.id}`);
        await notifyUsers(tx, students.map((s) => s.student_id), {
          kind: "assessment.created",
          title: `${access.meta.code}: ${input.name}`,
          body: input.dueAt ? `Due ${new Date(input.dueAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" })}` : "New assessment posted",
          data: { route: `/courses/${input.id}`, category: "academic" },
        });
      }
      await audit(tx, actor, "assessment.create", "assessment", must(r[0]).id, input);
      return r;
    });
    const views = await assessmentViews(ctx, actor, input.id, true);
    return must(views.find((v) => v.id === must(row).id));
  }),

  implement(api.offerings.publishGrades, async (input, ctx) => {
    const { actor, access } = await manageAccess(ctx, input.id);
    const ids = await resolveStudents(ctx.db, input.id, input.entries);
    const errors: { row: number; message: string }[] = [];
    let created = 0;
    let updated = 0;
    let skipped = 0;
    const affected: string[] = [];
    await asAuthorized(ctx, async (tx) => {
      for (const [i, e] of input.entries.entries()) {
        const sid = ids[i];
        const grade = e.grade.toUpperCase();
        if (!sid) {
          errors.push({ row: i + 1, message: "Student is not enrolled in this offering" });
          continue;
        }
        const gp = GRADE_SCALE[grade];
        if (gp === undefined) {
          errors.push({ row: i + 1, message: `Unknown grade "${e.grade}". Use one of ${Object.keys(GRADE_SCALE).join(", ")}` });
          continue;
        }
        const [cur] = await tx
          .select()
          .from(schema.gradePublications)
          .where(and(eq(schema.gradePublications.offeringId, input.id), eq(schema.gradePublications.studentId, sid), isNull(schema.gradePublications.supersededAt)))
          .limit(1);
        if (cur && cur.grade === grade) {
          skipped++;
          continue;
        }
        if (cur) await tx.update(schema.gradePublications).set({ supersededAt: new Date() }).where(eq(schema.gradePublications.id, cur.id));
        await tx.insert(schema.gradePublications).values({ offeringId: input.id, studentId: sid, grade, gradePoints: gp, version: (cur?.version ?? 0) + 1, publishedBy: actor.id });
        if (cur) updated++;
        else created++;
        affected.push(sid);
      }
      for (const sid of affected) await enqueue(tx, "records.recompute", { studentId: sid }, { dedupeKey: `records:${sid}:${Date.now()}` });
      await notifyUsers(tx, affected, {
        kind: "grade.published",
        title: `Grade published: ${access.meta.code}`,
        body: access.meta.name,
        data: { route: "/grades", category: "academic" },
      });
      await audit(tx, actor, "grades.publish", "course_offering", input.id, { created, updated, skipped, errors: errors.length });
    });
    return { created, updated, skipped, errors };
  }),

  // ───────────── assessments ─────────────
  implement(api.assessments.update, async (input, ctx) => {
    const [row] = await ctx.db.select().from(schema.assessments).where(eq(schema.assessments.id, input.id)).limit(1);
    const asmt = must(row, "Assessment");
    const { actor } = await manageAccess(ctx, asmt.offeringId);
    const { id, dueAt, ...rest } = input;
    await ctx.db
      .update(schema.assessments)
      .set({ ...rest, ...(dueAt !== undefined ? { dueAt: dueAt ? new Date(dueAt) : null } : {}) })
      .where(eq(schema.assessments.id, id));
    await audit(ctx.db, actor, "assessment.update", "assessment", id, input);
    return must((await assessmentViews(ctx, actor, asmt.offeringId, true)).find((v) => v.id === id));
  }),

  implement(api.assessments.delete, async (input, ctx) => {
    const [row] = await ctx.db.select().from(schema.assessments).where(eq(schema.assessments.id, input.id)).limit(1);
    const asmt = must(row, "Assessment");
    const { actor } = await manageAccess(ctx, asmt.offeringId);
    await asAuthorized(ctx, async (tx) => {
      await tx.delete(schema.assessments).where(eq(schema.assessments.id, asmt.id));
      await audit(tx, actor, "assessment.delete", "assessment", asmt.id, { name: asmt.name });
    });
    return { ok: true };
  }),

  implement(api.assessments.marks, async (input, ctx) => {
    const [row] = await ctx.db.select().from(schema.assessments).where(eq(schema.assessments.id, input.id)).limit(1);
    const asmt = must(row, "Assessment");
    await manageAccess(ctx, asmt.offeringId);
    return asAuthorized(ctx, async (tx) => {
      const rows = await tx.execute<{ id: string; roll_no: string | null; marks: string | null; absent: boolean | null; remarks: string | null; version: number | null; entered_at: Date | null }>(sql`
        select u.id, u.roll_no, m.marks, m.absent, m.remarks, m.version, m.entered_at
        from enrollments e join users u on u.id = e.student_id
        left join marks m on m.assessment_id = ${asmt.id} and m.student_id = u.id and m.superseded_at is null
        where e.offering_id = ${asmt.offeringId}
        order by u.roll_no nulls last, u.name`);
      const minis = await userMinis(tx, rows.map((r) => r.id));
      return rows.map((r) => ({
        student: { ...(minis.get(r.id) ?? { id: r.id, name: "Student", avatarUrl: null, subtitle: null }), rollNo: r.roll_no },
        marks: r.marks === null ? null : Number(r.marks),
        absent: r.absent ?? false,
        remarks: r.remarks,
        version: r.version ?? 0,
        enteredAt: iso(r.entered_at),
      }));
    });
  }),

  implement(api.assessments.enterMarks, async (input, ctx) => {
    const [row] = await ctx.db.select().from(schema.assessments).where(eq(schema.assessments.id, input.id)).limit(1);
    const asmt = must(row, "Assessment");
    const { actor, access } = await manageAccess(ctx, asmt.offeringId);
    const ids = await resolveStudents(ctx.db, asmt.offeringId, input.entries);
    const errors: { row: number; message: string }[] = [];
    let created = 0;
    let updated = 0;
    let skipped = 0;
    const changed: string[] = [];
    await asAuthorized(ctx, async (tx) => {
      for (const [i, e] of input.entries.entries()) {
        const sid = ids[i];
        if (!sid) {
          errors.push({ row: i + 1, message: "Student is not enrolled in this offering" });
          continue;
        }
        if (e.marks !== null && e.marks > asmt.maxMarks) {
          errors.push({ row: i + 1, message: `Marks exceed the maximum of ${asmt.maxMarks}` });
          continue;
        }
        const marks = e.absent ? null : e.marks;
        const [cur] = await tx
          .select()
          .from(schema.marks)
          .where(and(eq(schema.marks.assessmentId, asmt.id), eq(schema.marks.studentId, sid), isNull(schema.marks.supersededAt)))
          .limit(1);
        if (cur && cur.marks === marks && cur.absent === e.absent && (cur.remarks ?? null) === (e.remarks ?? null)) {
          skipped++;
          continue;
        }
        if (cur) await tx.update(schema.marks).set({ supersededAt: new Date() }).where(eq(schema.marks.id, cur.id));
        await tx.insert(schema.marks).values({
          assessmentId: asmt.id,
          studentId: sid,
          marks,
          absent: e.absent,
          remarks: e.remarks ?? null,
          version: (cur?.version ?? 0) + 1,
          enteredBy: actor.id,
        });
        if (cur) updated++;
        else created++;
        changed.push(sid);
      }
      if (asmt.published && changed.length) {
        await notifyUsers(tx, changed, {
          kind: "marks.updated",
          title: `Marks out: ${access.meta.code} ${asmt.name}`,
          body: "Tap to see your marks",
          data: { route: `/courses/${asmt.offeringId}`, category: "academic" },
        });
      }
      await audit(tx, actor, "marks.enter", "assessment", asmt.id, { created, updated, skipped, errors: errors.length });
    });
    return { created, updated, skipped, errors };
  }),

  implement(api.grades.mine, async (_input, ctx) => {
    const a = requireActor(ctx);
    return asSelf(ctx, async (tx) => {
      const rows = await tx.execute<{
        offering_id: string;
        code: string;
        name: string;
        credits: string;
        grade: string;
        grade_points: string;
        semester: number;
        academic_year: string;
        term: string;
      }>(sql`
        select g.offering_id, c.code, c.name, c.credits, g.grade, g.grade_points, o.semester, o.academic_year, o.term
        from grade_publications g join course_offerings o on o.id = g.offering_id join courses c on c.id = o.course_id
        where g.student_id = ${a.id} and g.superseded_at is null
        order by o.semester, c.code`);
      type GradeRow = (typeof rows)[number];
      const bySem = new Map<number, GradeRow[]>();
      for (const r of rows) bySem.set(r.semester, [...(bySem.get(r.semester) ?? []), r]);
      const semesters = [...bySem.entries()].map(([semester, rs]) => {
        const courses = rs.map((r) => ({ offeringId: r.offering_id, code: r.code, name: r.name, credits: Number(r.credits), grade: r.grade, gradePoints: Number(r.grade_points) }));
        return {
          semester,
          academicYear: rs[0]?.academic_year ?? "",
          term: rs[0]?.term ?? "",
          credits: courses.reduce((s, c) => s + c.credits, 0),
          sgpa: weightedGpa(courses),
          courses,
        };
      });
      const all = semesters.flatMap((s) => s.courses);
      const [rec] = await tx.select().from(schema.academicRecords).where(eq(schema.academicRecords.studentId, a.id)).limit(1);
      const computedCgpa = weightedGpa(all);
      const imported = rec?.source === "imported";
      return {
        cgpa: imported ? (rec?.cgpa ?? computedCgpa) : (computedCgpa ?? rec?.cgpa ?? null),
        activeBacklogs: imported ? (rec?.activeBacklogs ?? 0) : all.filter((c) => FAILING_GRADES.has(c.grade)).length,
        creditsEarned: imported ? Number(rec?.creditsEarned ?? 0) : all.filter((c) => !FAILING_GRADES.has(c.grade)).reduce((s, c) => s + c.credits, 0),
        semesters,
        gradeScale: GRADE_SCALE,
      };
    });
  }),

  // ───────────── exams ─────────────
  implement(api.exams.mySeating, async (_input, ctx) => {
    const a = requireActor(ctx);
    const rows = await ctx.db.execute<{
      id: string;
      exam_name: string;
      code: string | null;
      name: string | null;
      date: string;
      start_time: string;
      end_time: string;
      room_code: string;
      building: string;
      seat: string;
    }>(sql`
      select e.id, e.exam_name, c.code, c.name, e.date::text, e.start_time::text, e.end_time::text, r.code as room_code, b.name as building, e.seat
      from exam_seatings e
      join rooms r on r.id = e.room_id join buildings b on b.id = r.building_id
      left join course_offerings o on o.id = e.offering_id left join courses c on c.id = o.course_id
      where e.student_id = ${a.id} and e.date >= (now() at time zone 'Asia/Kolkata')::date - 1
      order by e.date, e.start_time`);
    return rows.map((r) => ({
      id: r.id,
      examName: r.exam_name,
      course: r.code ? { code: r.code, name: r.name as string } : null,
      date: r.date,
      startTime: r.start_time,
      endTime: r.end_time,
      room: { code: r.room_code, building: r.building },
      seat: r.seat,
    }));
  }),

  implement(api.exams.importSeating, async (input, ctx) => {
    const a = requireActor(ctx);
    if (!hasRole(a, "dept_admin")) throw forbidden("Only department admins can import seating plans.");
    const rows = parseCsv(input.csv);
    const errors: { row: number; message: string }[] = [];
    let created = 0;
    const rolls = [...new Set(rows.map((r) => r.roll_no).filter(Boolean))] as string[];
    const users = rolls.length ? await ctx.db.execute<{ id: string; roll_no: string }>(sql`select id, roll_no from users where roll_no = any(${pgArr(rolls)}::text[])`) : [];
    const byRoll = new Map(users.map((u) => [u.roll_no.toLowerCase(), u.id]));
    const roomRows = await ctx.db.execute<{ id: string; code: string }>(sql`select id, code from rooms`);
    const byRoom = new Map(roomRows.map((r) => [r.code.toLowerCase(), r.id]));
    await ctx.db.transaction(async (tx) => {
      for (const [i, r] of rows.entries()) {
        const sid = byRoll.get((r.roll_no ?? "").toLowerCase());
        const roomId = byRoom.get((r.room ?? "").toLowerCase());
        const start = parseClock(r.start ?? "");
        const end = parseClock(r.end ?? "");
        if (!sid || !roomId || !start || !end || !/^\d{4}-\d{2}-\d{2}$/.test(r.date ?? "") || !r.exam_name || !r.seat) {
          errors.push({ row: i + 2, message: !sid ? `Unknown roll number "${r.roll_no}"` : !roomId ? `Unknown room "${r.room}"` : "Check date (YYYY-MM-DD), times, exam_name and seat" });
          continue;
        }
        let offeringId: string | null = null;
        if (r.course_code) {
          const [o] = await tx.execute<{ id: string }>(sql`
            select o.id from enrollments e join course_offerings o on o.id = e.offering_id join courses c on c.id = o.course_id
            where e.student_id = ${sid} and c.code = ${r.course_code} limit 1`);
          offeringId = o?.id ?? null;
        }
        if (!input.dryRun) {
          await tx.insert(schema.examSeatings).values({ examName: r.exam_name, offeringId, studentId: sid, date: r.date as string, startTime: start, endTime: end, roomId, seat: r.seat });
        }
        created++;
      }
      if (!input.dryRun) await audit(tx, a, "exams.seating.import", "exam_seating", null, { created });
    });
    return { created, updated: 0, skipped: 0, errors };
  }),
];
