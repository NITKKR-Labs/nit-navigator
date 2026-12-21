import type { SlotView } from "@nav/contracts";
import { sql, type DbOrTx } from "@nav/db";

export async function slotViewsFor(db: DbOrTx, where: ReturnType<typeof sql>): Promise<SlotView[]> {
  const rows = await db.execute<{
    id: string;
    offering_id: string;
    code: string;
    name: string;
    section: string;
    kind: SlotView["kind"];
    day_of_week: number;
    start_time: string;
    end_time: string;
    room_id: string | null;
    room_code: string | null;
    valid_from: string;
    valid_to: string;
  }>(sql`
    select t.id, t.offering_id, c.code, c.name, b.name || ' · ' || s.name as section, t.kind, t.day_of_week,
           t.start_time::text, t.end_time::text, t.room_id, r.code as room_code, t.valid_from::text, t.valid_to::text
    from timetable_slots t
    join course_offerings o on o.id = t.offering_id
    join courses c on c.id = o.course_id
    join sections s on s.id = o.section_id
    join batches b on b.id = s.batch_id
    left join rooms r on r.id = t.room_id
    where ${where}
    order by t.day_of_week, t.start_time`);
  return rows.map((r) => ({
    id: r.id,
    offeringId: r.offering_id,
    course: { code: r.code, name: r.name },
    section: r.section,
    kind: r.kind,
    dayOfWeek: r.day_of_week,
    startTime: r.start_time,
    endTime: r.end_time,
    room: r.room_id ? { id: r.room_id, code: r.room_code as string } : null,
    validFrom: r.valid_from,
    validTo: r.valid_to,
  }));
}

