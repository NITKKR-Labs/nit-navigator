import { isoWeekday, toMinutes } from "./time";

export type SlotKind = "lecture" | "lab" | "tutorial";

export type SlotRule = {
  id: string;
  offeringId: string;
  kind: SlotKind;
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  roomId: string | null;
  validFrom: string;
  validTo: string;
};

export type SlotException = {
  id: string;
  slotId: string | null;
  offeringId: string;
  date: string;
  kind: "cancelled" | "rescheduled" | "room_change" | "extra";
  newStartTime: string | null;
  newEndTime: string | null;
  newRoomId: string | null;
  note: string | null;
};

export type ClassOccurrence = {
  /** Stable id for the occurrence: slot id + date, or the exception id for extra classes. */
  key: string;
  slotId: string | null;
  offeringId: string;
  date: string;
  kind: SlotKind;
  startTime: string;
  endTime: string;
  roomId: string | null;
  status: "scheduled" | "cancelled" | "rescheduled" | "room_changed" | "extra";
  note: string | null;
};

/**
 * Expand recurring slots plus one-off exceptions into the concrete classes on `date`.
 * Cancelled classes are kept (status "cancelled") so the app can show them struck through.
 */
export function classesOn(date: string, slots: SlotRule[], exceptions: SlotException[]): ClassOccurrence[] {
  const weekday = isoWeekday(date);
  const todays = exceptions.filter((e) => e.date === date);
  const bySlot = new Map(todays.filter((e) => e.slotId).map((e) => [e.slotId as string, e]));
  const out: ClassOccurrence[] = [];

  for (const s of slots) {
    if (s.dayOfWeek !== weekday || date < s.validFrom || date > s.validTo) continue;
    const ex = bySlot.get(s.id);
    const base: ClassOccurrence = {
      key: `${s.id}:${date}`,
      slotId: s.id,
      offeringId: s.offeringId,
      date,
      kind: s.kind,
      startTime: s.startTime,
      endTime: s.endTime,
      roomId: s.roomId,
      status: "scheduled",
      note: null,
    };
    if (!ex) {
      out.push(base);
      continue;
    }
    if (ex.kind === "cancelled") out.push({ ...base, status: "cancelled", note: ex.note });
    else if (ex.kind === "room_change")
      out.push({ ...base, roomId: ex.newRoomId ?? base.roomId, status: "room_changed", note: ex.note });
    else if (ex.kind === "rescheduled")
      out.push({
        ...base,
        startTime: ex.newStartTime ?? base.startTime,
        endTime: ex.newEndTime ?? base.endTime,
        roomId: ex.newRoomId ?? base.roomId,
        status: "rescheduled",
        note: ex.note,
      });
    else out.push(base);
  }

  for (const ex of todays) {
    if (ex.kind !== "extra" || !ex.newStartTime || !ex.newEndTime) continue;
    out.push({
      key: ex.id,
      slotId: null,
      offeringId: ex.offeringId,
      date,
      kind: "lecture",
      startTime: ex.newStartTime,
      endTime: ex.newEndTime,
      roomId: ex.newRoomId,
      status: "extra",
      note: ex.note,
    });
  }

  return out.sort((a, b) => toMinutes(a.startTime) - toMinutes(b.startTime));
}

/** The class in progress, or the next one later today, ignoring cancelled classes. */
export function currentOrNext(
  classes: ClassOccurrence[],
  nowTime: string,
): { current: ClassOccurrence | null; next: ClassOccurrence | null } {
  const now = toMinutes(nowTime);
  const live = classes.filter((c) => c.status !== "cancelled");
  const current = live.find((c) => toMinutes(c.startTime) <= now && now < toMinutes(c.endTime)) ?? null;
  const next = live.find((c) => toMinutes(c.startTime) > now) ?? null;
  return { current, next };
}

/** Two slots clash if they share a weekday and their time ranges overlap. */
export function slotsClash(a: Pick<SlotRule, "dayOfWeek" | "startTime" | "endTime">, b: typeof a): boolean {
  return (
    a.dayOfWeek === b.dayOfWeek &&
    toMinutes(a.startTime) < toMinutes(b.endTime) &&
    toMinutes(b.startTime) < toMinutes(a.endTime)
  );
}
