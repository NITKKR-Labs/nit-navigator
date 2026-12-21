import type { AttendanceStatsView, ClassView, UserMini } from "@nav/contracts";
import { attendanceStats, classesOn, hasRole, type SlotException, type SlotRule } from "@nav/core";
import { sql, type DbOrTx } from "@nav/db";
import type { SessionActor } from "../context";
import { inList, inOrFalse } from "../sqlh";
import { userMinis } from "../views";

export type OfferingMeta = {
  id: string;
  courseId: string;
  code: string;
  name: string;
  credits: number;
  departmentId: string;
  sectionId: string;
  sectionLabel: string;
  semester: number;
  academicYear: string;
  term: string;
  minAttendancePct: number;
};

/** Offerings a user is enrolled in (students) or teaches (faculty). */
export async function myOfferingIds(db: DbOrTx, userId: string): Promise<{ enrolled: string[]; teaching: string[] }> {
  const rows = await db.execute<{ id: string; how: "enrolled" | "teaching" }>(sql`
    select e.offering_id as id, 'enrolled' as how from enrollments e join course_offerings o on o.id = e.offering_id
      where e.student_id = ${userId} and o.is_active
    union
    select t.offering_id as id, 'teaching' as how from teaching_assignments t join course_offerings o on o.id = t.offering_id
      where t.faculty_id = ${userId} and o.is_active`);
  return {
    enrolled: rows.filter((r) => r.how === "enrolled").map((r) => r.id),
    teaching: rows.filter((r) => r.how === "teaching").map((r) => r.id),
  };
}

export async function offeringMeta(db: DbOrTx, ids: string[]): Promise<Map<string, OfferingMeta>> {
  const map = new Map<string, OfferingMeta>();
  if (!ids.length) return map;
  const rows = await db.execute<{
    id: string;
    course_id: string;
    code: string;
    name: string;
    credits: string | number;
    department_id: string;
    section_id: string;
    section_label: string;
    semester: number;
    academic_year: string;
    term: string;
    min_attendance_pct: number;
  }>(sql`
    select o.id, c.id as course_id, c.code, c.name, c.credits, c.department_id, s.id as section_id,
           b.name || ' · ' || s.name as section_label, o.semester, o.academic_year, o.term, o.min_attendance_pct
    from course_offerings o
    join courses c on c.id = o.course_id
    join sections s on s.id = o.section_id
    join batches b on b.id = s.batch_id
    where o.id in ${inList(ids)}`);
  for (const r of rows)
    map.set(r.id, {
      id: r.id,
      courseId: r.course_id,
      code: r.code,
      name: r.name,
      credits: Number(r.credits),
      departmentId: r.department_id,
      sectionId: r.section_id,
      sectionLabel: r.section_label,
      semester: r.semester,
      academicYear: r.academic_year,
      term: r.term,
      minAttendancePct: r.min_attendance_pct,
    });
  return map;
}

export async function facultyByOffering(db: DbOrTx, ids: string[]): Promise<Map<string, UserMini[]>> {
  const map = new Map<string, UserMini[]>();
  if (!ids.length) return map;
  const rows = await db.execute<{ offering_id: string; faculty_id: string }>(
    sql`select offering_id, faculty_id from teaching_assignments where offering_id in ${inList(ids)} order by role`,
  );
  const minis = await userMinis(db, rows.map((r) => r.faculty_id));
  for (const r of rows) {
    const m = minis.get(r.faculty_id);
    if (!m) continue;
    map.set(r.offering_id, [...(map.get(r.offering_id) ?? []), m]);
  }
  return map;
}

export async function loadSlots(db: DbOrTx, offeringIds: string[], from: string, to: string) {
  if (!offeringIds.length) return { slots: [] as SlotRule[], exceptions: [] as SlotException[] };
  const slots = await db.execute<{
    id: string;
    offering_id: string;
    kind: SlotRule["kind"];
    day_of_week: number;
    start_time: string;
    end_time: string;
    room_id: string | null;
    valid_from: string;
    valid_to: string;
  }>(sql`select id, offering_id, kind, day_of_week, start_time::text, end_time::text, room_id, valid_from::text, valid_to::text
         from timetable_slots where offering_id in ${inList(offeringIds)} and valid_from <= ${to} and valid_to >= ${from}`);
  const exceptions = await db.execute<{
    id: string;
    slot_id: string | null;
    offering_id: string;
    date: string;
    kind: SlotException["kind"];
    new_start_time: string | null;
    new_end_time: string | null;
    new_room_id: string | null;
    note: string | null;
  }>(sql`select id, slot_id, offering_id, date::text, kind, new_start_time::text, new_end_time::text, new_room_id, note
         from timetable_exceptions where offering_id in ${inList(offeringIds)} and date between ${from} and ${to}`);
  return {
    slots: slots.map(
      (s): SlotRule => ({
        id: s.id,
        offeringId: s.offering_id,
        kind: s.kind,
        dayOfWeek: s.day_of_week,
        startTime: s.start_time,
        endTime: s.end_time,
        roomId: s.room_id,
        validFrom: s.valid_from,
        validTo: s.valid_to,
      }),
    ),
    exceptions: exceptions.map(
      (e): SlotException => ({
        id: e.id,
        slotId: e.slot_id,
        offeringId: e.offering_id,
        date: e.date,
        kind: e.kind,
        newStartTime: e.new_start_time,
        newEndTime: e.new_end_time,
        newRoomId: e.new_room_id,
        note: e.note,
      }),
    ),
  };
}

export async function roomsById(db: DbOrTx, ids: (string | null)[]) {
  const unique = [...new Set(ids.filter((x): x is string => Boolean(x)))];
  const map = new Map<string, { id: string; code: string; building: string }>();
  if (!unique.length) return map;
  const rows = await db.execute<{ id: string; code: string; building: string }>(
    sql`select r.id, r.code, b.name as building from rooms r join buildings b on b.id = r.building_id where r.id in ${inList(unique)}`,
  );
  for (const r of rows) map.set(r.id, r);
  return map;
}

/**
 * The concrete classes for a user across a date range, enriched for display.
 * `tx` must carry the user's RLS context so their own attendance marks are visible.
 */
export async function classViewsFor(
  tx: DbOrTx,
  userId: string,
  dates: string[],
  opts: { onlyTeaching?: boolean } = {},
): Promise<Map<string, ClassView[]>> {
  const out = new Map<string, ClassView[]>(dates.map((d) => [d, []]));
  if (!dates.length) return out;
  const { enrolled, teaching } = await myOfferingIds(tx, userId);
  const ids = opts.onlyTeaching ? teaching : [...new Set([...enrolled, ...teaching])];
  if (!ids.length) return out;
  const from = dates[0] as string;
  const to = dates[dates.length - 1] as string;
  const [{ slots, exceptions }, meta, faculty] = await Promise.all([
    loadSlots(tx, ids, from, to),
    offeringMeta(tx, ids),
    facultyByOffering(tx, ids),
  ]);
  const occurrences = dates.flatMap((d) => classesOn(d, slots, exceptions));
  const rooms = await roomsById(tx, occurrences.map((o) => o.roomId));

  // Attendance sessions in range (for faculty: taken?; for students: their mark).
  const sessions = await tx.execute<{ id: string; offering_id: string; date: string; start_time: string; status: string | null }>(sql`
    select s.id, s.offering_id, s.date::text, s.start_time::text,
           (select r.status::text from attendance_records r where r.session_id = s.id and r.student_id = ${userId}) as status
    from attendance_sessions s where ${inOrFalse(sql`s.offering_id`, ids)} and s.date between ${from} and ${to}`);
  const sessionKey = (o: string, d: string, t: string) => `${o}|${d}|${t}`;
  const sessionMap = new Map(sessions.map((s) => [sessionKey(s.offering_id, s.date, s.start_time), s]));
  const teachingSet = new Set(teaching);

  for (const occ of occurrences) {
    const m = meta.get(occ.offeringId);
    if (!m) continue;
    const s = sessionMap.get(sessionKey(occ.offeringId, occ.date, occ.startTime));
    const room = occ.roomId ? (rooms.get(occ.roomId) ?? null) : null;
    out.get(occ.date)?.push({
      key: occ.key,
      slotId: occ.slotId,
      offeringId: occ.offeringId,
      date: occ.date,
      kind: occ.kind,
      startTime: occ.startTime,
      endTime: occ.endTime,
      status: occ.status,
      note: occ.note,
      course: { id: m.courseId, code: m.code, name: m.name },
      section: m.sectionLabel,
      room,
      faculty: faculty.get(occ.offeringId) ?? [],
      myAttendance: (s?.status as ClassView["myAttendance"]) ?? null,
      attendanceSessionId: teachingSet.has(occ.offeringId) ? (s?.id ?? null) : null,
    });
  }
  return out;
}

/** Per-offering attendance tallies for one student. `tx` must allow reading their records. */
export async function studentTallies(tx: DbOrTx, studentId: string, offeringIds: string[]) {
  const map = new Map<string, { held: number; attended: number }>();
  if (!offeringIds.length) return map;
  const rows = await tx.execute<{ offering_id: string; held: number; attended: number }>(sql`
    select s.offering_id,
           count(*) filter (where r.status <> 'excused')::int as held,
           count(*) filter (where r.status in ('present','late'))::int as attended
    from attendance_records r join attendance_sessions s on s.id = r.session_id
    where r.student_id = ${studentId} and s.offering_id in ${inList(offeringIds)}
    group by s.offering_id`);
  for (const r of rows) map.set(r.offering_id, { held: r.held, attended: r.attended });
  return map;
}

export function statsView(t: { held: number; attended: number } | undefined, minPct: number): AttendanceStatsView {
  const s = attendanceStats(t ?? { held: 0, attended: 0 }, minPct);
  return { ...s, canSkip: Number.isFinite(s.canSkip) ? s.canSkip : 999, mustAttend: Number.isFinite(s.mustAttend) ? s.mustAttend : 999 };
}

export type OfferingAccess = { meta: OfferingMeta; isTeacher: boolean; isStudent: boolean; canManage: boolean };

/** Who the actor is with respect to an offering. Department admins of the course's department can manage it. */
export async function offeringAccess(db: DbOrTx, actor: SessionActor, offeringId: string): Promise<OfferingAccess | null> {
  const meta = (await offeringMeta(db, [offeringId])).get(offeringId);
  if (!meta) return null;
  const rows = await db.execute<{ teacher: boolean; student: boolean }>(sql`
    select exists(select 1 from teaching_assignments where offering_id = ${offeringId} and faculty_id = ${actor.id}) as teacher,
           exists(select 1 from enrollments where offering_id = ${offeringId} and student_id = ${actor.id}) as student`);
  const isTeacher = Boolean(rows[0]?.teacher);
  const isStudent = Boolean(rows[0]?.student);
  const canManage = isTeacher || hasRole(actor, "dept_admin", { type: "department", id: meta.departmentId });
  return { meta, isTeacher, isStudent, canManage };
}
