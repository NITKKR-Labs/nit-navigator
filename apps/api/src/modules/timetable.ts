import { api } from "@nav/contracts";
import { addDays, campusDate, hasRole, isoWeekday, slotsClash, toMinutes } from "@nav/core";
import { and, eq, schema, sql, type DbOrTx } from "@nav/db";
import { notifyUsers, parseClock, parseCsv, parseDay } from "@nav/server";
import { asSelf, audit, requireActor, requireStaff, type Ctx } from "../context";
import { badRequest, forbidden, must, notFound } from "../http";
import { implement } from "../route";
import { classViewsFor, offeringAccess } from "../services/academic";
import { inList } from "../sqlh";
import { slotViewsFor } from "./timetable-views";

/** Timetable edits: the offering's teachers, its department admins, or class reps of its section. */
async function assertCanEditTimetable(ctx: Ctx, offeringId: string) {
  const a = requireActor(ctx);
  const access = await offeringAccess(ctx.db, a, offeringId);
  if (!access) throw notFound("Course offering");
  const isRep = hasRole(a, "class_rep", { type: "section", id: access.meta.sectionId });
  if (!access.canManage && !isRep) throw forbidden("Only the course's faculty, department admins or the class rep can change this timetable.");
  return { actor: a, access };
}

/** Rooms can't be double-booked and a section can't have two classes at once. */
async function assertNoClash(db: DbOrTx, s: { id?: string; offeringId: string; dayOfWeek: number; startTime: string; endTime: string; roomId: string | null; validFrom: string; validTo: string }) {
  if (toMinutes(s.endTime) <= toMinutes(s.startTime)) throw badRequest("A class must end after it starts.");
  if (s.validTo < s.validFrom) throw badRequest("The end date is before the start date.");
  const rows = await db.execute<{ id: string; day_of_week: number; start_time: string; end_time: string; room_id: string | null; same_section: boolean; code: string }>(sql`
    select t.id, t.day_of_week, t.start_time::text, t.end_time::text, t.room_id, c.code,
           (o.section_id = (select section_id from course_offerings where id = ${s.offeringId})) as same_section
    from timetable_slots t join course_offerings o on o.id = t.offering_id join courses c on c.id = o.course_id
    where t.day_of_week = ${s.dayOfWeek} and t.valid_from <= ${s.validTo} and t.valid_to >= ${s.validFrom}
      and o.is_active ${s.id ? sql`and t.id <> ${s.id}` : sql``}`);
  for (const r of rows) {
    if (!slotsClash(s, { dayOfWeek: r.day_of_week, startTime: r.start_time, endTime: r.end_time })) continue;
    if (r.same_section) throw badRequest(`This section already has ${r.code} at that time.`);
    if (s.roomId && r.room_id === s.roomId) throw badRequest(`That room is booked for ${r.code} at that time.`);
  }
}

export const timetableModule = [
  implement(api.timetable.day, async (input, ctx) => {
    const a = requireActor(ctx);
    const date = input.date ?? campusDate();
    const byDate = await asSelf(ctx, (tx) => classViewsFor(tx, a.id, [date]));
    return { date, classes: byDate.get(date) ?? [] };
  }),

  implement(api.timetable.week, async (input, ctx) => {
    const a = requireActor(ctx);
    const today = input.start ?? campusDate();
    const start = addDays(today, -(isoWeekday(today) - 1)); // Monday
    const dates = Array.from({ length: 7 }, (_, i) => addDays(start, i));
    const byDate = await asSelf(ctx, (tx) => classViewsFor(tx, a.id, dates));
    return { start, days: dates.map((date) => ({ date, classes: byDate.get(date) ?? [] })) };
  }),

  implement(api.timetable.slots, async (input, ctx) => {
    requireActor(ctx);
    if (input.offeringId) return slotViewsFor(ctx.db, sql`t.offering_id = ${input.offeringId}`);
    if (input.sectionId) return slotViewsFor(ctx.db, sql`o.section_id = ${input.sectionId} and o.is_active`);
    throw badRequest("Pass a sectionId or offeringId.");
  }),

  implement(api.timetable.createSlot, async (input, ctx) => {
    const { actor } = await assertCanEditTimetable(ctx, input.offeringId);
    await assertNoClash(ctx.db, { ...input, roomId: input.roomId ?? null });
    const [row] = await ctx.db
      .insert(schema.timetableSlots)
      .values({ ...input, roomId: input.roomId ?? null })
      .returning({ id: schema.timetableSlots.id });
    const id = must(row).id;
    await audit(ctx.db, actor, "timetable.slot.create", "timetable_slot", id, input);
    return must((await slotViewsFor(ctx.db, sql`t.id = ${id}`))[0]);
  }),

  implement(api.timetable.updateSlot, async (input, ctx) => {
    const [existing] = await ctx.db.select().from(schema.timetableSlots).where(eq(schema.timetableSlots.id, input.id)).limit(1);
    const slot = must(existing, "Class slot");
    const { actor } = await assertCanEditTimetable(ctx, slot.offeringId);
    const next = {
      kind: input.kind ?? slot.kind,
      dayOfWeek: input.dayOfWeek ?? slot.dayOfWeek,
      startTime: input.startTime ?? slot.startTime,
      endTime: input.endTime ?? slot.endTime,
      roomId: input.roomId !== undefined ? input.roomId : slot.roomId,
      validFrom: input.validFrom ?? slot.validFrom,
      validTo: input.validTo ?? slot.validTo,
    };
    await assertNoClash(ctx.db, { id: slot.id, offeringId: slot.offeringId, ...next });
    await ctx.db.update(schema.timetableSlots).set(next).where(eq(schema.timetableSlots.id, slot.id));
    await audit(ctx.db, actor, "timetable.slot.update", "timetable_slot", slot.id, input);
    return must((await slotViewsFor(ctx.db, sql`t.id = ${slot.id}`))[0]);
  }),

  implement(api.timetable.deleteSlot, async (input, ctx) => {
    const [existing] = await ctx.db.select().from(schema.timetableSlots).where(eq(schema.timetableSlots.id, input.id)).limit(1);
    const slot = must(existing, "Class slot");
    const { actor } = await assertCanEditTimetable(ctx, slot.offeringId);
    await ctx.db.delete(schema.timetableSlots).where(eq(schema.timetableSlots.id, slot.id));
    await audit(ctx.db, actor, "timetable.slot.delete", "timetable_slot", slot.id);
    return { ok: true };
  }),

  implement(api.timetable.createException, async (input, ctx) => {
    const { actor, access } = await assertCanEditTimetable(ctx, input.offeringId);
    if (input.kind !== "extra" && !input.slotId) throw badRequest("Pick the class this change applies to.");
    if (input.kind === "extra" && (!input.newStartTime || !input.newEndTime)) throw badRequest("An extra class needs a start and end time.");
    if (input.kind === "rescheduled" && !input.newStartTime && !input.newEndTime && !input.newRoomId) throw badRequest("Give the new time or room.");
    if (input.kind === "room_change" && !input.newRoomId) throw badRequest("Pick the new room.");
    await ctx.db.transaction(async (tx) => {
      if (input.slotId) {
        await tx.delete(schema.timetableExceptions).where(and(eq(schema.timetableExceptions.slotId, input.slotId), eq(schema.timetableExceptions.date, input.date)));
      }
      const [ex] = await tx
        .insert(schema.timetableExceptions)
        .values({
          offeringId: input.offeringId,
          slotId: input.slotId ?? null,
          date: input.date,
          kind: input.kind,
          newStartTime: input.newStartTime ?? null,
          newEndTime: input.newEndTime ?? null,
          newRoomId: input.newRoomId ?? null,
          note: input.note ?? null,
          createdBy: actor.id,
        })
        .returning();
      await audit(tx, actor, "timetable.exception.create", "timetable_exception", must(ex).id, input);
      // Tell every enrolled student; this is the "room changed" push that replaces WhatsApp forwards.
      const students = await tx.execute<{ student_id: string }>(sql`select student_id from enrollments where offering_id = ${input.offeringId}`);
      const verb = { cancelled: "cancelled", rescheduled: "rescheduled", room_change: "moved to a new room", extra: "added as an extra class" }[input.kind];
      await notifyUsers(
        tx,
        students.map((s) => s.student_id),
        {
          kind: "timetable.change",
          title: `${access.meta.code} ${verb}`,
          body: `${input.date}${input.note ? ` · ${input.note}` : ""}`,
          data: { route: "/timetable", date: input.date, category: "academic" },
        },
      );
    });
    return { ok: true };
  }),

  implement(api.timetable.deleteException, async (input, ctx) => {
    const [ex] = await ctx.db.select().from(schema.timetableExceptions).where(eq(schema.timetableExceptions.id, input.id)).limit(1);
    const e = must(ex, "Timetable change");
    const { actor } = await assertCanEditTimetable(ctx, e.offeringId);
    await ctx.db.delete(schema.timetableExceptions).where(eq(schema.timetableExceptions.id, e.id));
    await audit(ctx.db, actor, "timetable.exception.delete", "timetable_exception", e.id);
    return { ok: true };
  }),

  implement(api.timetable.importCsv, async (input, ctx) => {
    const actor = requireStaff(ctx);
    const rows = parseCsv(input.csv);
    const errors: { row: number; message: string }[] = [];
    let created = 0;
    let skipped = 0;
    // Resolve courses, sections, rooms in bulk.
    const courseCodes = [...new Set(rows.map((r) => r.course_code).filter(Boolean))] as string[];
    const roomCodes = [...new Set(rows.map((r) => r.room).filter(Boolean))] as string[];
    const offerings = courseCodes.length
      ? await ctx.db.execute<{ id: string; code: string; section: string; department_id: string }>(sql`
          select o.id, c.code, b.name || ' · ' || s.name as section, c.department_id
          from course_offerings o join courses c on c.id = o.course_id join sections s on s.id = o.section_id join batches b on b.id = s.batch_id
          where c.code in ${inList(courseCodes)} and o.academic_year = ${input.academicYear} and o.term = ${input.term}`)
      : [];
    const rooms = roomCodes.length ? await ctx.db.execute<{ id: string; code: string }>(sql`select id, code from rooms where code in ${inList(roomCodes)}`) : [];
    const roomByCode = new Map(rooms.map((r) => [r.code.toLowerCase(), r.id]));

    await ctx.db.transaction(async (tx) => {
      for (const [i, r] of rows.entries()) {
        const rowNo = i + 2;
        const matches = offerings.filter(
          (o) => o.code.toLowerCase() === (r.course_code ?? "").toLowerCase() && (!r.section || o.section.toLowerCase().endsWith(`· ${r.section.toLowerCase()}`) || o.section.toLowerCase() === r.section.toLowerCase()),
        );
        if (matches.length !== 1) {
          errors.push({ row: rowNo, message: matches.length ? `"${r.course_code}" matches several sections; add the section column` : `No offering of "${r.course_code}" for ${input.academicYear} ${input.term}` });
          continue;
        }
        const offering = matches[0] as (typeof offerings)[number];
        if (!hasRole(actor, ["dept_admin", "class_rep", "faculty"], { type: "department", id: offering.department_id }) && !hasRole(actor, "super_admin")) {
          errors.push({ row: rowNo, message: `You can't edit ${offering.code}'s timetable` });
          continue;
        }
        const day = parseDay(r.day ?? "");
        const start = parseClock(r.start ?? "");
        const end = parseClock(r.end ?? "");
        if (!day || !start || !end) {
          errors.push({ row: rowNo, message: "Check day, start and end (e.g. Mon, 09:00, 09:50)" });
          continue;
        }
        const roomId = r.room ? (roomByCode.get(r.room.toLowerCase()) ?? null) : null;
        if (r.room && !roomId) {
          errors.push({ row: rowNo, message: `Unknown room "${r.room}"` });
          continue;
        }
        const kind = (["lecture", "lab", "tutorial"].includes((r.kind ?? "").toLowerCase()) ? r.kind?.toLowerCase() : "lecture") as "lecture" | "lab" | "tutorial";
        const validFrom = r.valid_from || `${input.academicYear.slice(0, 4)}-07-15`;
        const validTo = r.valid_to || `${input.academicYear.slice(0, 4)}-12-15`;
        try {
          await assertNoClash(tx, { offeringId: offering.id, dayOfWeek: day, startTime: start, endTime: end, roomId, validFrom, validTo });
        } catch (err) {
          errors.push({ row: rowNo, message: err instanceof Error ? err.message : "Clash" });
          continue;
        }
        if (input.dryRun) {
          created++;
          continue;
        }
        const res = await tx
          .insert(schema.timetableSlots)
          .values({ offeringId: offering.id, kind, dayOfWeek: day, startTime: start, endTime: end, roomId, validFrom, validTo })
          .onConflictDoNothing()
          .returning({ id: schema.timetableSlots.id });
        if (res.length) created++;
        else skipped++;
      }
      if (!input.dryRun) await audit(tx, actor, "timetable.import", "timetable_slot", null, { created, errors: errors.length });
    });
    return { created, updated: 0, skipped, errors };
  }),
];
