"use client";

import { api, type OfferingAdminView, type SlotView } from "@nav/contracts";
import { campusDate, toMinutes } from "@nav/core";
import clsx from "clsx";
import { CalendarClock, CalendarX2, FileSpreadsheet, Plus } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useMemo, useState } from "react";
import { CsvImportDialog } from "@/components/csv-import";
import { ConfirmButton, Dialog } from "@/components/overlay";
import { OrgSelect, RoomSelect } from "@/components/pickers";
import { Button, Card, EmptyState, Field, InlineError, Input, PageHeader, Pill, QueryState, Select, Textarea, Toolbar } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { DAY_NAMES, currentAcademicYear, currentTerm, fmtClock, humanize } from "@/lib/format";
import { useApi, useApiMutation } from "@/lib/query";

const DAY_START = 8 * 60;
const DAY_END = 18 * 60;
const PX_PER_MIN = 1.05;

/** Stable colour per offering so a course reads the same across the week. */
const HUES = [228, 160, 28, 280, 345, 195, 95, 50];
function hueFor(id: string) {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return HUES[h % HUES.length]!;
}

export default function TimetablePageWrapper() {
  return (
    <Suspense>
      <TimetablePage />
    </Suspense>
  );
}

type SlotDraft = { slot?: SlotView; dayOfWeek?: number; startTime?: string };

function TimetablePage() {
  const params = useSearchParams();
  const router = useRouter();
  const sectionId = params.get("section");
  const setSection = (id: string | null) => router.replace(id ? `/timetable?section=${id}` : "/timetable", { scroll: false });
  const { client } = useAuth();
  const [editing, setEditing] = useState<SlotDraft | null>(null);
  const [exception, setException] = useState<{ slot?: SlotView } | null>(null);
  const [importing, setImporting] = useState(false);
  const [year, setYear] = useState(currentAcademicYear());
  const [term, setTerm] = useState<"odd" | "even" | "summer">(currentTerm());

  const slots = useApi(api.timetable.slots, sectionId ? { sectionId } : null);
  const offerings = useApi(api.offerings.list, sectionId ? { sectionId } : null);

  return (
    <>
      <PageHeader
        title="Timetable"
        description="Weekly slots per section. Changes reach students’ timetables and class reminders immediately."
        actions={
          <>
            <Button icon={FileSpreadsheet} onClick={() => setImporting(true)}>
              Import CSV
            </Button>
            {sectionId && (
              <>
                <Button icon={CalendarX2} onClick={() => setException({})}>
                  Add exception
                </Button>
                <Button variant="primary" icon={Plus} onClick={() => setEditing({})}>
                  New slot
                </Button>
              </>
            )}
          </>
        }
      />
      <Toolbar>
        <OrgSelect kind="section" value={sectionId} onChange={setSection} className="w-80" placeholder="Choose a section" />
        {offerings.data && <span className="text-[13px] text-muted">{offerings.data.length} offerings · {slots.data?.length ?? 0} weekly slots</span>}
      </Toolbar>
      {!sectionId ? (
        <Card>
          <EmptyState icon={CalendarClock} title="Choose a section to see its week" body="Pick a section above. You can also import a whole department’s timetable from CSV." />
        </Card>
      ) : (
        <QueryState query={slots}>
          {(list) => <WeekGrid slots={list} onSlot={(s) => setEditing({ slot: s })} onEmpty={(d, t) => setEditing({ dayOfWeek: d, startTime: t })} />}
        </QueryState>
      )}

      {sectionId && (
        <SlotDialog
          draft={editing}
          offerings={offerings.data ?? []}
          onClose={() => setEditing(null)}
          onException={(slot) => {
            setEditing(null);
            setException({ slot });
          }}
        />
      )}
      {sectionId && <ExceptionDialog state={exception} offerings={offerings.data ?? []} slots={slots.data ?? []} onClose={() => setException(null)} />}
      <CsvImportDialog
        open={importing}
        onClose={() => setImporting(false)}
        title="Import timetable"
        description="Day can be Mon–Sun or 1–7. Rooms are matched by code. Existing identical slots are skipped."
        columns={["course_code", "section", "kind", "day", "start", "end", "room", "valid_from", "valid_to"]}
        sample={"course_code,section,kind,day,start,end,room,valid_from,valid_to\nCSPC-301,CSE-2027-A,lecture,Mon,09:00,10:00,LHC-101,2026-07-20,2026-11-30"}
        canRun={/^\d{4}-\d{2}$/.test(year)}
        extra={
          <div className="flex gap-3">
            <Field label="Academic year" hint="Offerings are matched in this year">
              <Input value={year} onChange={(e) => setYear(e.target.value)} className="w-28" />
            </Field>
            <Field label="Term">
              <Select value={term} onChange={(e) => setTerm(e.target.value as typeof term)} className="w-32">
                <option value="odd">Odd</option>
                <option value="even">Even</option>
                <option value="summer">Summer</option>
              </Select>
            </Field>
          </div>
        }
        run={(csv, dryRun) => client.call(api.timetable.importCsv, { csv, dryRun, academicYear: year, term })}
        onDone={() => void slots.refetch()}
      />
    </>
  );
}

function WeekGrid({ slots, onSlot, onEmpty }: { slots: SlotView[]; onSlot: (s: SlotView) => void; onEmpty: (day: number, time: string) => void }) {
  const today = campusDate();
  const days = slots.some((s) => s.dayOfWeek === 7) ? 7 : 6;
  const start = Math.min(DAY_START, ...slots.map((s) => Math.floor(toMinutes(s.startTime) / 60) * 60));
  const end = Math.max(DAY_END, ...slots.map((s) => Math.ceil(toMinutes(s.endTime) / 60) * 60));
  const hours = Array.from({ length: (end - start) / 60 }, (_, i) => start + i * 60);
  const height = (end - start) * PX_PER_MIN;
  const currentSlots = slots.filter((s) => s.validFrom <= today && s.validTo >= today);
  const otherCount = slots.length - currentSlots.length;
  const byDay = useMemo(() => {
    const m = new Map<number, SlotView[]>();
    for (const s of currentSlots) m.set(s.dayOfWeek, [...(m.get(s.dayOfWeek) ?? []), s]);
    return m;
  }, [currentSlots]);
  const todayDow = ((new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7) + 1;

  return (
    <Card className="overflow-hidden">
      {otherCount > 0 && <div className="border-b border-border px-4 py-2 text-xs text-muted">{otherCount} slot{otherCount === 1 ? "" : "s"} outside today’s validity window are hidden.</div>}
      <div className="overflow-x-auto">
        <div className="grid min-w-[760px]" style={{ gridTemplateColumns: `56px repeat(${days}, minmax(0,1fr))` }}>
          <div className="sticky top-0 border-b border-border bg-surface" />
          {Array.from({ length: days }, (_, i) => (
            <div key={i} className={clsx("border-b border-l border-border px-2 py-2 text-center text-[12.5px] font-medium", i + 1 === todayDow ? "text-brand-text" : "text-muted")}>
              {DAY_NAMES[i]}
              {i + 1 === todayDow && <span className="ml-1.5 inline-block size-1.5 rounded-full bg-accent align-middle" />}
            </div>
          ))}
          <div className="relative" style={{ height }}>
            {hours.map((h) => (
              <div key={h} className="absolute right-2 -translate-y-1/2 text-[11px] text-muted tabular-nums" style={{ top: (h - start) * PX_PER_MIN }}>
                {h === start ? "" : fmtClock(`${String(h / 60).padStart(2, "0")}:00`).replace(":00 ", " ")}
              </div>
            ))}
          </div>
          {Array.from({ length: days }, (_, di) => {
            const day = di + 1;
            const items = byDay.get(day) ?? [];
            return (
              <div
                key={day}
                className={clsx("relative border-l border-border", day === todayDow && "bg-brand/[0.025]")}
                style={{ height }}
                onDoubleClick={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  const mins = start + Math.floor((e.clientY - rect.top) / PX_PER_MIN / 30) * 30;
                  onEmpty(day, `${String(Math.floor(mins / 60)).padStart(2, "0")}:${String(mins % 60).padStart(2, "0")}`);
                }}
              >
                {hours.map((h) => (
                  <div key={h} className="absolute right-0 left-0 border-t border-border/60" style={{ top: (h - start) * PX_PER_MIN }} />
                ))}
                {layoutDay(items).map(({ slot: s, col, cols }) => {
                  const top = (toMinutes(s.startTime) - start) * PX_PER_MIN;
                  const h = (toMinutes(s.endTime) - toMinutes(s.startTime)) * PX_PER_MIN;
                  const hue = hueFor(s.offeringId);
                  return (
                    <button
                      key={s.id}
                      onClick={() => onSlot(s)}
                      className="absolute overflow-hidden rounded-[7px] border-l-[3px] px-1.5 py-1 text-left text-[11.5px] leading-tight transition-shadow hover:shadow-md hover:shadow-black/10 focus-visible:z-10"
                      style={{
                        top: top + 1,
                        height: h - 2,
                        left: `calc(${(col / cols) * 100}% + 3px)`,
                        width: `calc(${100 / cols}% - 6px)`,
                        background: `hsl(${hue} 70% 55% / 0.13)`,
                        borderLeftColor: `hsl(${hue} 65% 48%)`,
                      }}
                      title={`${s.course.code} ${s.course.name}`}
                    >
                      <div className="font-semibold">{s.course.code}</div>
                      {h > 34 && <div className="truncate opacity-80">{s.course.name}</div>}
                      {h > 50 && (
                        <div className="mt-0.5 truncate opacity-70">
                          {humanize(s.kind)} · {s.room?.code ?? "no room"}
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>
      <div className="border-t border-border px-4 py-2 text-xs text-muted">Click a slot to edit it. Double-click an empty spot to add one there.</div>
    </Card>
  );
}

/** Side-by-side layout for overlapping slots (e.g. lab batches). */
function layoutDay(items: SlotView[]) {
  const sorted = [...items].sort((a, b) => a.startTime.localeCompare(b.startTime));
  const out: { slot: SlotView; col: number; cols: number }[] = [];
  let group: { slot: SlotView; col: number }[] = [];
  let groupEnd = -1;
  const flush = () => {
    const cols = Math.max(1, ...group.map((g) => g.col + 1));
    for (const g of group) out.push({ ...g, cols });
    group = [];
  };
  for (const s of sorted) {
    const st = toMinutes(s.startTime);
    if (st >= groupEnd && group.length) flush();
    const used = new Set(group.filter((g) => toMinutes(g.slot.endTime) > st).map((g) => g.col));
    let col = 0;
    while (used.has(col)) col++;
    group.push({ slot: s, col });
    groupEnd = Math.max(groupEnd, toMinutes(s.endTime));
  }
  if (group.length) flush();
  return out;
}

function termWindow(): { from: string; to: string } {
  const y = Number(campusDate().slice(0, 4));
  const t = currentTerm();
  if (t === "odd") return { from: `${y}-07-15`, to: `${y}-12-05` };
  if (t === "even") return { from: `${y}-01-05`, to: `${y}-05-15` };
  return { from: `${y}-06-01`, to: `${y}-07-10` };
}

function SlotDialog({ draft, offerings, onClose, onException }: { draft: SlotDraft | null; offerings: OfferingAdminView[]; onClose: () => void; onException: (s: SlotView) => void }) {
  const s = draft?.slot;
  const win = termWindow();
  const key = s?.id ?? `${draft?.dayOfWeek}-${draft?.startTime}`;
  return draft ? <SlotForm key={key} slot={s} draft={draft} offerings={offerings} onClose={onClose} onException={onException} defaults={win} /> : null;
}

function SlotForm({
  slot,
  draft,
  offerings,
  onClose,
  onException,
  defaults,
}: {
  slot?: SlotView;
  draft: SlotDraft;
  offerings: OfferingAdminView[];
  onClose: () => void;
  onException: (s: SlotView) => void;
  defaults: { from: string; to: string };
}) {
  const plusHour = (t: string) => {
    const m = toMinutes(t) + 60;
    return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
  };
  const [f, setF] = useState({
    offeringId: slot?.offeringId ?? offerings[0]?.id ?? "",
    kind: (slot?.kind ?? "lecture") as "lecture" | "lab" | "tutorial",
    dayOfWeek: slot?.dayOfWeek ?? draft.dayOfWeek ?? 1,
    startTime: slot?.startTime.slice(0, 5) ?? draft.startTime ?? "09:00",
    endTime: slot?.endTime.slice(0, 5) ?? plusHour(draft.startTime ?? "09:00"),
    roomId: slot?.room?.id ?? null,
    validFrom: slot?.validFrom ?? defaults.from,
    validTo: slot?.validTo ?? defaults.to,
  });
  const opts = { invalidate: [api.timetable.slots, api.offerings.get], silent: true, onSuccess: onClose };
  const create = useApiMutation(api.timetable.createSlot, { ...opts, success: "Slot added" });
  const update = useApiMutation(api.timetable.updateSlot, { ...opts, success: "Slot updated" });
  const del = useApiMutation(api.timetable.deleteSlot, { ...opts, success: "Slot deleted" });
  const valid = f.offeringId && f.startTime < f.endTime && f.validFrom <= f.validTo;

  const submit = () => {
    if (slot) update.mutate({ id: slot.id, kind: f.kind, dayOfWeek: f.dayOfWeek, startTime: f.startTime, endTime: f.endTime, roomId: f.roomId, validFrom: f.validFrom, validTo: f.validTo });
    else create.mutate(f);
  };

  return (
    <Dialog
      open
      onClose={onClose}
      title={slot ? `${slot.course.code} · ${DAY_NAMES[slot.dayOfWeek - 1]} ${fmtClock(slot.startTime)}` : "New slot"}
      description={slot ? slot.course.name : undefined}
      footer={
        <>
          {slot && (
            <>
              <ConfirmButton size="md" variant="danger" message="Delete this weekly slot? Past attendance stays on record." confirmLabel="Delete" pending={del.isPending} onConfirm={() => del.mutate({ id: slot.id })}>
                Delete
              </ConfirmButton>
              <Button icon={CalendarX2} onClick={() => onException(slot)}>
                Cancel or move one class
              </Button>
              <span className="flex-1" />
            </>
          )}
          <Button variant="ghost" onClick={onClose}>Close</Button>
          <Button variant="primary" pending={create.isPending || update.isPending} disabled={!valid} onClick={submit}>
            {slot ? "Save slot" : "Add slot"}
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-2 gap-3">
        <div className="col-span-2"><InlineError error={create.error ?? update.error ?? del.error} /></div>
        <Field label="Offering" className="col-span-2" required>
          <Select value={f.offeringId} onChange={(e) => setF({ ...f, offeringId: e.target.value })} disabled={!!slot}>
            {offerings.length === 0 && <option value="">No offerings for this section yet</option>}
            {offerings.map((o) => (
              <option key={o.id} value={o.id}>
                {o.course.code} — {o.course.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Day">
          <Select value={f.dayOfWeek} onChange={(e) => setF({ ...f, dayOfWeek: Number(e.target.value) })}>
            {DAY_NAMES.map((d, i) => <option key={d} value={i + 1}>{d}</option>)}
          </Select>
        </Field>
        <Field label="Kind">
          <Select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value as typeof f.kind })}>
            <option value="lecture">Lecture</option>
            <option value="tutorial">Tutorial</option>
            <option value="lab">Lab</option>
          </Select>
        </Field>
        <Field label="Starts"><Input type="time" step={300} value={f.startTime} onChange={(e) => setF({ ...f, startTime: e.target.value })} /></Field>
        <Field label="Ends" error={f.startTime >= f.endTime ? "Must be after the start" : null}><Input type="time" step={300} value={f.endTime} onChange={(e) => setF({ ...f, endTime: e.target.value })} /></Field>
        <Field label="Room" className="col-span-2"><RoomSelect value={f.roomId} onChange={(v) => setF({ ...f, roomId: v })} /></Field>
        <Field label="Valid from"><Input type="date" value={f.validFrom} onChange={(e) => setF({ ...f, validFrom: e.target.value })} /></Field>
        <Field label="Valid to" error={f.validFrom > f.validTo ? "Must be after the start date" : null}><Input type="date" value={f.validTo} onChange={(e) => setF({ ...f, validTo: e.target.value })} /></Field>
      </div>
    </Dialog>
  );
}

function ExceptionDialog({ state, offerings, slots, onClose }: { state: { slot?: SlotView } | null; offerings: OfferingAdminView[]; slots: SlotView[]; onClose: () => void }) {
  return state ? <ExceptionForm key={state.slot?.id ?? "new"} initial={state.slot} offerings={offerings} slots={slots} onClose={onClose} /> : null;
}

function ExceptionForm({ initial, offerings, slots, onClose }: { initial?: SlotView; offerings: OfferingAdminView[]; slots: SlotView[]; onClose: () => void }) {
  const [f, setF] = useState({
    kind: (initial ? "cancelled" : "extra") as "cancelled" | "rescheduled" | "room_change" | "extra",
    offeringId: initial?.offeringId ?? offerings[0]?.id ?? "",
    slotId: initial?.id ?? "",
    date: campusDate(),
    newStartTime: initial?.startTime.slice(0, 5) ?? "09:00",
    newEndTime: initial?.endTime.slice(0, 5) ?? "10:00",
    newRoomId: null as string | null,
    note: "",
  });
  const create = useApiMutation(api.timetable.createException, { invalidate: [api.timetable.slots], success: "Change published to students", silent: true, onSuccess: onClose });
  const needsSlot = f.kind !== "extra";
  const needsTime = f.kind === "rescheduled" || f.kind === "extra";
  const needsRoom = f.kind === "room_change" || f.kind === "extra" || f.kind === "rescheduled";
  const offeringSlots = slots.filter((s) => s.offeringId === f.offeringId);
  const selectedSlot = slots.find((s) => s.id === f.slotId);
  const dow = ((new Date(`${f.date}T00:00:00Z`).getUTCDay() + 6) % 7) + 1;
  const dayMismatch = needsSlot && selectedSlot && selectedSlot.dayOfWeek !== dow;
  const valid = f.offeringId && f.date && (!needsSlot || f.slotId) && (!needsTime || f.newStartTime < f.newEndTime) && (f.kind !== "room_change" || f.newRoomId);

  return (
    <Dialog
      open
      onClose={onClose}
      title="Change a single class"
      description="Students in the section get a notification and their timetable updates for that date only."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button
            variant="primary"
            pending={create.isPending}
            disabled={!valid}
            onClick={() =>
              create.mutate({
                offeringId: f.offeringId,
                slotId: needsSlot ? f.slotId : null,
                date: f.date,
                kind: f.kind,
                newStartTime: needsTime ? f.newStartTime : null,
                newEndTime: needsTime ? f.newEndTime : null,
                newRoomId: needsRoom ? f.newRoomId : null,
                note: f.note.trim() || null,
              })
            }
          >
            Publish change
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-2 gap-3">
        <div className="col-span-2"><InlineError error={create.error} /></div>
        <Field label="What’s changing" className="col-span-2">
          <div className="grid grid-cols-4 gap-1.5">
            {([
              ["cancelled", "Cancel"],
              ["rescheduled", "Reschedule"],
              ["room_change", "Room change"],
              ["extra", "Extra class"],
            ] as const).map(([k, l]) => (
              <button
                key={k}
                type="button"
                onClick={() => setF({ ...f, kind: k })}
                className={clsx("h-9 rounded-[8px] border text-[13px] font-medium", f.kind === k ? "border-brand bg-brand text-white" : "border-border hover:bg-fg/5")}
              >
                {l}
              </button>
            ))}
          </div>
        </Field>
        <Field label="Offering" className="col-span-2">
          <Select value={f.offeringId} onChange={(e) => setF({ ...f, offeringId: e.target.value, slotId: "" })}>
            {offerings.map((o) => <option key={o.id} value={o.id}>{o.course.code} — {o.course.name}</option>)}
          </Select>
        </Field>
        {needsSlot && (
          <Field label="Regular slot" className="col-span-2" error={dayMismatch ? `That slot is on ${DAY_NAMES[selectedSlot!.dayOfWeek - 1]}, but the date is a ${DAY_NAMES[dow - 1]}.` : null}>
            <Select value={f.slotId} onChange={(e) => setF({ ...f, slotId: e.target.value })}>
              <option value="">Choose slot</option>
              {offeringSlots.map((s) => <option key={s.id} value={s.id}>{DAY_NAMES[s.dayOfWeek - 1]} {fmtClock(s.startTime)}–{fmtClock(s.endTime)} · {humanize(s.kind)} · {s.room?.code ?? "no room"}</option>)}
            </Select>
          </Field>
        )}
        <Field label="Date"><Input type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></Field>
        <div />
        {needsTime && (
          <>
            <Field label={f.kind === "extra" ? "Starts" : "New start"}><Input type="time" value={f.newStartTime} onChange={(e) => setF({ ...f, newStartTime: e.target.value })} /></Field>
            <Field label={f.kind === "extra" ? "Ends" : "New end"}><Input type="time" value={f.newEndTime} onChange={(e) => setF({ ...f, newEndTime: e.target.value })} /></Field>
          </>
        )}
        {needsRoom && <Field label={f.kind === "room_change" ? "New room" : "Room"} className="col-span-2" required={f.kind === "room_change"}><RoomSelect value={f.newRoomId} onChange={(v) => setF({ ...f, newRoomId: v })} placeholder={f.kind === "room_change" ? "Choose room" : "Same room"} /></Field>}
        <Field label="Note to students" className="col-span-2"><Textarea value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} className="min-h-16" placeholder="e.g. Faculty on official duty" maxLength={300} /></Field>
        {f.kind === "cancelled" && <p className="col-span-2 text-xs text-muted"><Pill tone="warning">Note</Pill> Cancelled classes don’t count towards attendance.</p>}
      </div>
    </Dialog>
  );
}
