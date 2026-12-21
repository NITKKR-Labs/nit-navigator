import { api, type AttendanceSessionView } from "@nav/contracts";
import { attendanceStats, campusDate } from "@nav/core";
import { and, eq, schema, sql, type DbOrTx } from "@nav/db";
import { env, hmac, publish, randomToken, safeEqual } from "@nav/server";
import { asAuthorized, asSelf, audit, requireActor, type Ctx } from "../context";
import { badRequest, forbidden, must, notFound } from "../http";
import { implement } from "../route";
import { myOfferingIds, offeringAccess, offeringMeta, statsView, studentTallies } from "../services/academic";
import { inList } from "../sqlh";
import { userMini, userMinis } from "../views";

/** QR codes rotate every window; a scan is accepted for the current and previous window (~30s). */
const QR_WINDOW_SECONDS = 15;

function qrSig(sessionSecret: string, sessionId: string, window: number) {
  return hmac(`${env().KEY_ENCRYPTION_SECRET}:${sessionSecret}`, `${sessionId}:${window}`).slice(0, 22);
}

async function sessionView(tx: DbOrTx, sessionId: string): Promise<AttendanceSessionView> {
  const [s] = await tx.select().from(schema.attendanceSessions).where(eq(schema.attendanceSessions.id, sessionId)).limit(1);
  const session = must(s, "Attendance session");
  const meta = must((await offeringMeta(tx, [session.offeringId])).get(session.offeringId));
  const rows = await tx.execute<{ id: string; roll_no: string | null; status: string | null }>(sql`
    select u.id, u.roll_no, r.status::text as status
    from enrollments e join users u on u.id = e.student_id
    left join attendance_records r on r.session_id = ${sessionId} and r.student_id = u.id
    where e.offering_id = ${session.offeringId}
    order by u.roll_no nulls last, u.name`);
  const minis = await userMinis(tx, rows.map((r) => r.id));
  const summary = { present: 0, absent: 0, late: 0, excused: 0, unmarked: 0 };
  for (const r of rows) {
    const k = (r.status ?? "unmarked") as keyof typeof summary;
    summary[k]++;
  }
  return {
    id: session.id,
    offeringId: session.offeringId,
    course: { code: meta.code, name: meta.name },
    section: meta.sectionLabel,
    date: session.date,
    startTime: session.startTime,
    method: session.method,
    takenBy: await userMini(tx, session.takenBy),
    records: rows.map((r) => ({
      student: { ...(minis.get(r.id) ?? { id: r.id, name: "Student", avatarUrl: null, subtitle: null }), rollNo: r.roll_no },
      status: r.status as AttendanceSessionView["records"][number]["status"],
    })),
    summary,
  };
}

async function sessionForTeacher(ctx: Ctx, sessionId: string) {
  const a = requireActor(ctx);
  const [s] = await ctx.db.select().from(schema.attendanceSessions).where(eq(schema.attendanceSessions.id, sessionId)).limit(1);
  const session = must(s, "Attendance session");
  const access = await offeringAccess(ctx.db, a, session.offeringId);
  if (!access?.canManage) throw forbidden("Only this course's faculty can take attendance.");
  return { actor: a, session, access };
}

export const attendanceModule = [
  implement(api.attendance.mine, async (_input, ctx) => {
    const a = requireActor(ctx);
    const { enrolled } = await myOfferingIds(ctx.db, a.id);
    const meta = await offeringMeta(ctx.db, enrolled);
    return asSelf(ctx, async (tx) => {
      const tallies = await studentTallies(tx, a.id, enrolled);
      const recent = enrolled.length
        ? await tx.execute<{ offering_id: string; date: string; start_time: string; status: "present" | "absent" | "late" | "excused"; rn: number }>(sql`
            select * from (
              select s.offering_id, s.date::text, s.start_time::text, r.status,
                     row_number() over (partition by s.offering_id order by s.date desc, s.start_time desc)::int as rn
              from attendance_records r join attendance_sessions s on s.id = r.session_id
              where r.student_id = ${a.id} and s.offering_id in ${inList(enrolled)}
            ) x where rn <= 8`)
        : [];
      let held = 0;
      let attended = 0;
      const courses = enrolled
        .map((id) => meta.get(id))
        .filter((m) => m !== undefined)
        .sort((x, y) => x.code.localeCompare(y.code))
        .map((m) => {
          const t = tallies.get(m.id);
          held += t?.held ?? 0;
          attended += t?.attended ?? 0;
          return {
            offeringId: m.id,
            code: m.code,
            name: m.name,
            stats: statsView(t, m.minAttendancePct),
            recent: recent.filter((r) => r.offering_id === m.id).map((r) => ({ date: r.date, startTime: r.start_time, status: r.status })),
          };
        });
      const minPct = Math.max(75, ...[...meta.values()].map((m) => m.minAttendancePct));
      return { overall: statsView({ held, attended }, minPct), courses };
    });
  }),

  implement(api.attendance.offeringHistory, async (input, ctx) => {
    const a = requireActor(ctx);
    const access = await offeringAccess(ctx.db, a, input.id);
    if (!access) throw notFound("Course offering");
    if (!access.isStudent) throw forbidden("You're not enrolled in this course.");
    return asSelf(ctx, async (tx) => {
      const rows = await tx.execute<{ date: string; start_time: string; status: string }>(sql`
        select s.date::text, s.start_time::text, r.status::text from attendance_records r join attendance_sessions s on s.id = r.session_id
        where r.student_id = ${a.id} and s.offering_id = ${input.id} order by s.date desc, s.start_time desc`);
      const t = { held: rows.filter((r) => r.status !== "excused").length, attended: rows.filter((r) => r.status === "present" || r.status === "late").length };
      return { stats: statsView(t, access.meta.minAttendancePct), history: rows.map((r) => ({ date: r.date, startTime: r.start_time, status: r.status })) };
    });
  }),

  implement(api.attendance.openSession, async (input, ctx) => {
    const a = requireActor(ctx);
    const access = await offeringAccess(ctx.db, a, input.offeringId);
    if (!access) throw notFound("Course offering");
    if (!access.canManage) throw forbidden("Only this course's faculty can take attendance.");
    if (input.date > campusDate()) throw badRequest("You can't take attendance for a future class.");
    const id = await asAuthorized(ctx, async (tx) => {
      const [existing] = await tx
        .select()
        .from(schema.attendanceSessions)
        .where(and(eq(schema.attendanceSessions.offeringId, input.offeringId), eq(schema.attendanceSessions.date, input.date), eq(schema.attendanceSessions.startTime, input.startTime)))
        .limit(1);
      if (existing) {
        if (input.method === "qr" && !existing.qrSecret) {
          await tx.update(schema.attendanceSessions).set({ method: "qr", qrSecret: randomToken(16) }).where(eq(schema.attendanceSessions.id, existing.id));
        }
        return existing.id;
      }
      const [s] = await tx
        .insert(schema.attendanceSessions)
        .values({
          offeringId: input.offeringId,
          slotId: input.slotId ?? null,
          date: input.date,
          startTime: input.startTime,
          takenBy: a.id,
          method: input.method,
          qrSecret: input.method === "qr" ? randomToken(16) : null,
        })
        .returning();
      await audit(tx, a, "attendance.session.open", "attendance_session", must(s).id, input);
      return must(s).id;
    });
    return asAuthorized(ctx, (tx) => sessionView(tx, id));
  }),

  implement(api.attendance.session, async (input, ctx) => {
    await sessionForTeacher(ctx, input.id);
    return asAuthorized(ctx, (tx) => sessionView(tx, input.id));
  }),

  implement(api.attendance.saveRecords, async (input, ctx) => {
    const { actor, session } = await sessionForTeacher(ctx, input.id);
    return asAuthorized(ctx, async (tx) => {
      const enrolled = await tx.execute<{ student_id: string }>(sql`select student_id from enrollments where offering_id = ${session.offeringId}`);
      const allowed = new Set(enrolled.map((e) => e.student_id));
      for (const r of input.records) {
        if (!allowed.has(r.studentId)) continue;
        await tx
          .insert(schema.attendanceRecords)
          .values({ sessionId: session.id, studentId: r.studentId, status: r.status, markedBy: actor.id })
          .onConflictDoUpdate({
            target: [schema.attendanceRecords.sessionId, schema.attendanceRecords.studentId],
            set: { status: r.status, markedBy: actor.id, markedAt: new Date() },
          });
      }
      await publish(tx, `attendance:${session.id}`, "attendance.saved", { sessionId: session.id, count: input.records.length });
      await audit(tx, actor, "attendance.save", "attendance_session", session.id, { count: input.records.length });
      return sessionView(tx, session.id);
    });
  }),

  implement(api.attendance.qr, async (input, ctx) => {
    const { session } = await sessionForTeacher(ctx, input.id);
    if (session.date !== campusDate()) throw badRequest("QR check-in only works on the day of the class.");
    let secret = session.qrSecret;
    if (!secret) {
      secret = randomToken(16);
      await ctx.db.update(schema.attendanceSessions).set({ method: "qr", qrSecret: secret }).where(eq(schema.attendanceSessions.id, session.id));
    }
    const window = Math.floor(Date.now() / 1000 / QR_WINDOW_SECONDS);
    const token = `${session.id}.${window}.${qrSig(secret, session.id, window)}`;
    return { token, expiresAt: new Date((window + 1) * QR_WINDOW_SECONDS * 1000).toISOString(), ttlSeconds: QR_WINDOW_SECONDS };
  }),

  implement(api.attendance.checkin, async (input, ctx) => {
    const a = requireActor(ctx);
    const raw = input.token.startsWith("nav:att:") ? input.token.slice(8) : input.token;
    const [sessionId, windowStr, sig] = raw.split(".");
    if (!sessionId || !windowStr || !sig || !/^[0-9a-f-]{36}$/.test(sessionId)) throw badRequest("That's not an attendance QR.");
    const [s] = await ctx.db.select().from(schema.attendanceSessions).where(eq(schema.attendanceSessions.id, sessionId)).limit(1);
    if (!s || !s.qrSecret) throw badRequest("This QR code isn't active.");
    const window = Number(windowStr);
    const now = Math.floor(Date.now() / 1000 / QR_WINDOW_SECONDS);
    if (!(window === now || window === now - 1) || !safeEqual(qrSig(s.qrSecret, s.id, window), sig)) {
      throw badRequest("This QR code has expired. Scan the one on screen now.");
    }
    const access = await offeringAccess(ctx.db, a, s.offeringId);
    if (!access?.isStudent) throw forbidden("You're not enrolled in this course.");
    await asAuthorized(ctx, async (tx) => {
      await tx
        .insert(schema.attendanceRecords)
        .values({ sessionId: s.id, studentId: a.id, status: "present", markedBy: a.id })
        .onConflictDoUpdate({
          target: [schema.attendanceRecords.sessionId, schema.attendanceRecords.studentId],
          set: { status: "present", markedBy: a.id, markedAt: new Date() },
        });
      await publish(tx, `attendance:${s.id}`, "attendance.marked", { sessionId: s.id, studentId: a.id, status: "present" });
    });
    return { ok: true as const, course: `${access.meta.code} ${access.meta.name}`, status: "present" as const };
  }),

  implement(api.attendance.sessions, async (input, ctx) => {
    const a = requireActor(ctx);
    const access = await offeringAccess(ctx.db, a, input.id);
    if (!access?.canManage) throw forbidden();
    return asAuthorized(ctx, async (tx) => {
      const rows = await tx.execute<{ id: string; date: string; start_time: string; present: number; total: number }>(sql`
        select s.id, s.date::text, s.start_time::text,
          (select count(*) from attendance_records r where r.session_id = s.id and r.status in ('present','late'))::int as present,
          (select count(*) from attendance_records r where r.session_id = s.id and r.status <> 'excused')::int as total
        from attendance_sessions s where s.offering_id = ${input.id} order by s.date desc, s.start_time desc`);
      return rows.map((r) => ({ id: r.id, date: r.date, startTime: r.start_time, present: r.present, total: r.total }));
    });
  }),
];

export { attendanceStats };
