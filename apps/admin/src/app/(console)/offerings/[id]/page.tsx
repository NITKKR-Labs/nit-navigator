"use client";

import { api, type OfferingDetail, type RosterEntry } from "@nav/contracts";
import { ChevronLeft, ClipboardPen, Plus, UserMinus, Users } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { DataTable, type Column } from "@/components/data-table";
import { ConfirmButton, Dialog } from "@/components/overlay";
import { MultiUserPicker, SearchInput } from "@/components/pickers";
import {
  Button,
  Card,
  CardHeader,
  Checkbox,
  EmptyState,
  Field,
  InlineError,
  Input,
  PageHeader,
  Pill,
  QueryState,
  Segmented,
  Select,
  StatusPill,
  Textarea,
  UserCell,
} from "@/components/ui";
import { DAY_NAMES, fmtClock, fmtDateTime, fmtNumber, fmtPct, fromLocalInput, humanize } from "@/lib/format";
import { useApi, useApiMutation } from "@/lib/query";
import { GradesPanel } from "./grades-panel";
import { MarksDialog } from "./marks-dialog";

type Tab = "roster" | "assessments" | "grades" | "settings";

export default function OfferingPageWrapper() {
  return (
    <Suspense>
      <OfferingPage />
    </Suspense>
  );
}

function OfferingPage() {
  const { id } = useParams<{ id: string }>();
  const params = useSearchParams();
  const router = useRouter();
  const tab = (params.get("tab") as Tab) || "roster";
  const setTab = (t: Tab) => router.replace(`/offerings/${id}?tab=${t}`, { scroll: false });
  const q = useApi(api.offerings.get, { id });

  return (
    <QueryState query={q}>
      {(o) => (
        <>
          <PageHeader
            back={
              <Link href="/offerings" className="inline-flex items-center gap-1 text-muted hover:text-fg">
                <ChevronLeft className="size-4" /> Offerings
              </Link>
            }
            title={
              <span>
                {o.course.code} <span className="font-normal text-muted">·</span> {o.course.name}
              </span>
            }
            description={`${o.section.label} · semester ${o.semester} · ${o.academicYear} ${humanize(o.term)} term · ${o.course.credits} credits · ${o.studentCount} students`}
          />
          <div className="mb-4 flex flex-wrap items-center gap-3">
            <Segmented
              value={tab}
              onChange={setTab}
              options={[
                { value: "roster", label: "Roster", count: o.studentCount },
                { value: "assessments", label: "Assessments & marks", count: o.assessments.length },
                { value: "grades", label: "Final grades" },
                { value: "settings", label: "Faculty & settings" },
              ]}
            />
            {!o.canManage && <Pill tone="warning">View only: you don’t manage this offering</Pill>}
          </div>
          {tab === "roster" && <Roster offering={o} />}
          {tab === "assessments" && <Assessments offering={o} />}
          {tab === "grades" && <GradesPanel offering={o} />}
          {tab === "settings" && <Settings offering={o} />}
        </>
      )}
    </QueryState>
  );
}

function Roster({ offering }: { offering: OfferingDetail }) {
  const roster = useApi(api.offerings.roster, { id: offering.offeringId });
  const [q, setQ] = useState("");
  const [enrolling, setEnrolling] = useState(false);
  const unenroll = useApiMutation(api.offerings.unenroll, { invalidate: [api.offerings.roster, api.offerings.get], success: "Student removed from the offering" });
  const t = q.trim().toLowerCase();
  const rows = roster.data?.filter((r) => !t || `${r.student.name} ${r.student.rollNo ?? ""} ${r.student.email}`.toLowerCase().includes(t));
  const atRisk = roster.data?.filter((r) => r.attendance.status === "danger").length ?? 0;

  const cols: Column<RosterEntry>[] = [
    { key: "roll", header: "Roll no.", cell: (r) => <span className="tabular-nums">{r.student.rollNo ?? "—"}</span>, sort: (r) => r.student.rollNo, width: 110 },
    { key: "name", header: "Student", cell: (r) => <UserCell name={r.student.name} sub={r.student.email} url={r.student.avatarUrl} />, sort: (r) => r.student.name },
    { key: "held", header: "Attended / held", cell: (r) => `${r.attendance.attended} / ${r.attendance.held}`, align: "right", sort: (r) => r.attendance.held },
    {
      key: "pct",
      header: "Attendance",
      cell: (r) => <AttendanceBar pct={r.attendance.pct} min={r.attendance.minPct} />,
      sort: (r) => r.attendance.pct ?? -1,
      width: 200,
    },
    {
      key: "status",
      header: "Standing",
      cell: (r) => (
        <div className="flex items-center gap-2">
          <StatusPill status={r.attendance.status} label={{ safe: "Safe", borderline: "Borderline", danger: "Below minimum", no_data: "No classes yet" }[r.attendance.status]} />
          {r.attendance.status === "danger" && r.attendance.mustAttend > 0 && Number.isFinite(r.attendance.mustAttend) && (
            <span className="text-xs text-muted">needs {r.attendance.mustAttend} in a row</span>
          )}
        </div>
      ),
      sort: (r) => ["danger", "borderline", "safe", "no_data"].indexOf(r.attendance.status),
    },
    ...(offering.canManage
      ? [
          {
            key: "x",
            header: "",
            cell: (r: RosterEntry) => (
              <ConfirmButton
                size="sm"
                variant="ghost"
                icon={UserMinus}
                message={`Remove ${r.student.name} from ${offering.course.code}? Their attendance and marks stay on record.`}
                confirmLabel="Remove"
                pending={unenroll.isPending && unenroll.variables?.studentId === r.student.id}
                onConfirm={() => unenroll.mutate({ id: offering.offeringId, studentId: r.student.id })}
              >
                Remove
              </ConfirmButton>
            ),
            align: "right" as const,
          },
        ]
      : []),
  ];

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <SearchInput value={q} onChange={setQ} placeholder="Name or roll no." />
        {atRisk > 0 && <Pill tone="danger">{atRisk} below {offering.attendance?.minPct ?? 75}%</Pill>}
        <span className="flex-1" />
        {offering.canManage && (
          <Button icon={Plus} onClick={() => setEnrolling(true)}>
            Enrol students
          </Button>
        )}
      </div>
      <DataTable
        rows={rows}
        columns={cols}
        rowKey={(r) => r.student.id}
        loading={roster.isPending}
        error={roster.error}
        onRetry={() => void roster.refetch()}
        dense
        empty={<EmptyState icon={Users} title="No students enrolled" body="Enrol the whole section or add students by roll number." compact action={offering.canManage ? <Button icon={Plus} onClick={() => setEnrolling(true)}>Enrol students</Button> : undefined} />}
      />
      <EnrollDialog offeringId={offering.offeringId} open={enrolling} onClose={() => setEnrolling(false)} />
    </>
  );
}

export function AttendanceBar({ pct, min }: { pct: number | null; min: number }) {
  if (pct == null) return <span className="text-muted">—</span>;
  const color = pct < min ? "bg-danger" : pct < min + 5 ? "bg-warning" : "bg-success";
  return (
    <div className="flex items-center gap-2">
      <div className="relative h-1.5 w-24 overflow-hidden rounded-full bg-fg/[0.08]">
        <div className={`absolute inset-y-0 left-0 ${color}`} style={{ width: `${Math.min(100, pct)}%` }} />
        <div className="absolute inset-y-0 w-px bg-fg/50" style={{ left: `${min}%` }} />
      </div>
      <span className="w-12 text-right tabular-nums">{fmtPct(pct)}</span>
    </div>
  );
}

function EnrollDialog({ offeringId, open, onClose }: { offeringId: string; open: boolean; onClose: () => void }) {
  const [rolls, setRolls] = useState("");
  const [whole, setWhole] = useState(false);
  const enroll = useApiMutation(api.offerings.enroll, {
    invalidate: [api.offerings.roster, api.offerings.get],
    success: (r) => `Enrolled ${r.enrolled} student${r.enrolled === 1 ? "" : "s"}`,
    silent: true,
    onSuccess: () => {
      setRolls("");
      onClose();
    },
  });
  const list = rolls.split(/[\s,;]+/).map((s) => s.trim()).filter(Boolean);
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Enrol students"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button variant="primary" pending={enroll.isPending} disabled={!whole && list.length === 0} onClick={() => enroll.mutate({ id: offeringId, wholeSection: whole || undefined, rollNos: whole ? undefined : list })}>
            Enrol {whole ? "section" : list.length ? `${list.length} students` : ""}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <InlineError error={enroll.error} />
        <Checkbox checked={whole} onChange={setWhole} label="Enrol everyone in the section" hint="Students already enrolled are skipped." />
        {!whole && (
          <Field label="Roll numbers" hint="Separate with commas, spaces or new lines. Useful for electives and backlog students.">
            <Textarea value={rolls} onChange={(e) => setRolls(e.target.value)} className="min-h-32 font-mono text-[12.5px]" placeholder={"99311001\n99311002"} />
          </Field>
        )}
      </div>
    </Dialog>
  );
}

function Assessments({ offering }: { offering: OfferingDetail }) {
  const [creating, setCreating] = useState(false);
  const [marksFor, setMarksFor] = useState<string | null>(null);
  const del = useApiMutation(api.assessments.delete, { invalidate: [api.offerings.get], success: "Assessment deleted" });
  const toggle = useApiMutation(api.assessments.update, { invalidate: [api.offerings.get] });
  const totalWeight = offering.assessments.reduce((s, a) => s + (a.weightPct ?? 0), 0);
  const active = offering.assessments.find((a) => a.id === marksFor) ?? null;

  return (
    <>
      <Card>
        <CardHeader
          title="Assessments"
          sub={`Weights add up to ${fmtNumber(totalWeight, 1)}%${totalWeight !== 100 && offering.assessments.length ? " (not 100%)" : ""}`}
          actions={
            offering.canManage && (
              <Button size="sm" variant="primary" icon={Plus} onClick={() => setCreating(true)}>
                New assessment
              </Button>
            )
          }
        />
        {offering.assessments.length === 0 ? (
          <EmptyState icon={ClipboardPen} title="No assessments yet" body="Add quizzes, mid-sems, assignments and labs, then enter marks for each." compact />
        ) : (
          <table className="w-full text-[13px]">
            <thead>
              <tr className="text-left text-[12px] text-muted">
                <th className="px-4 py-2 font-medium">Name</th>
                <th className="px-3 py-2 font-medium">Kind</th>
                <th className="px-3 py-2 text-right font-medium">Max</th>
                <th className="px-3 py-2 text-right font-medium">Weight</th>
                <th className="px-3 py-2 font-medium">Due</th>
                <th className="px-3 py-2 text-right font-medium">Entered</th>
                <th className="px-3 py-2 text-right font-medium">Average</th>
                <th className="px-3 py-2 font-medium">Visible to students</th>
                <th className="px-4 py-2" />
              </tr>
            </thead>
            <tbody>
              {offering.assessments.map((a) => (
                <tr key={a.id} className="border-t border-border/70">
                  <td className="px-4 py-2.5 font-medium">{a.name}</td>
                  <td className="px-3 py-2.5"><Pill>{humanize(a.kind)}</Pill></td>
                  <td className="px-3 py-2.5 text-right tabular-nums">{fmtNumber(a.maxMarks, 2)}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums">{a.weightPct != null ? `${fmtNumber(a.weightPct, 1)}%` : "—"}</td>
                  <td className="px-3 py-2.5 text-muted">{a.dueAt ? fmtDateTime(a.dueAt) : "—"}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums">{a.stats ? `${a.stats.count} / ${offering.studentCount}` : "—"}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums">{a.stats?.avg != null ? fmtNumber(a.stats.avg, 1) : "—"}</td>
                  <td className="px-3 py-2.5">
                    <button
                      disabled={!offering.canManage || toggle.isPending}
                      onClick={() => toggle.mutate({ id: a.id, published: !a.published })}
                      className="disabled:cursor-default"
                      title={offering.canManage ? "Toggle visibility" : undefined}
                    >
                      <StatusPill status={a.published ? "published" : "draft"} label={a.published ? "Published" : "Hidden"} />
                    </button>
                  </td>
                  <td className="px-4 py-2.5 text-right whitespace-nowrap">
                    <Button size="sm" variant="primary" icon={ClipboardPen} onClick={() => setMarksFor(a.id)}>
                      Marks
                    </Button>{" "}
                    {offering.canManage && (
                      <ConfirmButton size="sm" variant="ghost" message={`Delete “${a.name}” and all its marks?`} confirmLabel="Delete" onConfirm={() => del.mutate({ id: a.id })}>
                        Delete
                      </ConfirmButton>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
      <CreateAssessmentDialog offeringId={offering.offeringId} open={creating} onClose={() => setCreating(false)} />
      <MarksDialog assessment={active} offeringId={offering.offeringId} canManage={offering.canManage} onClose={() => setMarksFor(null)} />
    </>
  );
}

function CreateAssessmentDialog({ offeringId, open, onClose }: { offeringId: string; open: boolean; onClose: () => void }) {
  const init = { name: "", kind: "quiz" as const, maxMarks: "20", weightPct: "", dueAt: "", description: "", published: true };
  const [f, setF] = useState<{ name: string; kind: "quiz" | "midsem" | "endsem" | "assignment" | "lab" | "project" | "other"; maxMarks: string; weightPct: string; dueAt: string; description: string; published: boolean }>(init);
  const create = useApiMutation(api.offerings.createAssessment, {
    invalidate: [api.offerings.get],
    success: (a) => `Added ${a.name}`,
    silent: true,
    onSuccess: () => {
      setF(init);
      onClose();
    },
  });
  const valid = f.name.trim() && Number(f.maxMarks) > 0;
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="New assessment"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button
            variant="primary"
            pending={create.isPending}
            disabled={!valid}
            onClick={() =>
              create.mutate({
                id: offeringId,
                name: f.name.trim(),
                kind: f.kind,
                maxMarks: Number(f.maxMarks),
                weightPct: f.weightPct ? Number(f.weightPct) : null,
                dueAt: fromLocalInput(f.dueAt),
                description: f.description.trim() || null,
                published: f.published,
              })
            }
          >
            Create assessment
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-2 gap-3">
        <div className="col-span-2"><InlineError error={create.error} /></div>
        <Field label="Name" className="col-span-2" required><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Quiz 1" /></Field>
        <Field label="Kind">
          <Select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value as typeof f.kind })}>
            {(["quiz", "midsem", "endsem", "assignment", "lab", "project", "other"] as const).map((k) => <option key={k} value={k}>{k === "midsem" ? "Mid-semester" : k === "endsem" ? "End-semester" : humanize(k)}</option>)}
          </Select>
        </Field>
        <Field label="Maximum marks" required><Input type="number" min={0} step={0.5} value={f.maxMarks} onChange={(e) => setF({ ...f, maxMarks: e.target.value })} /></Field>
        <Field label="Weight %" hint="Share of the final total"><Input type="number" min={0} max={100} value={f.weightPct} onChange={(e) => setF({ ...f, weightPct: e.target.value })} /></Field>
        <Field label="Due (IST)" hint="For assignments"><Input type="datetime-local" value={f.dueAt} onChange={(e) => setF({ ...f, dueAt: e.target.value })} /></Field>
        <Field label="Instructions" className="col-span-2"><Textarea value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
        <div className="col-span-2"><Checkbox checked={f.published} onChange={(v) => setF({ ...f, published: v })} label="Visible to students" hint="Students see marks only after you enter them." /></div>
      </div>
    </Dialog>
  );
}

function Settings({ offering }: { offering: OfferingDetail }) {
  // OfferingDetail has no minAttendancePct / isActive for staff; read them from the admin list view.
  const adminView = useApi(api.offerings.list, { sectionId: offering.section.id, courseId: offering.course.id });
  const admin = adminView.data?.find((o) => o.id === offering.offeringId);
  return admin || adminView.isError ? (
    <SettingsForm offering={offering} minPct={admin?.minAttendancePct ?? 75} isActive={admin?.isActive ?? true} />
  ) : (
    <QueryState query={adminView}>{() => null}</QueryState>
  );
}

function SettingsForm({ offering, minPct: initialMin, isActive }: { offering: OfferingDetail; minPct: number; isActive: boolean }) {
  const [faculty, setFaculty] = useState(offering.faculty);
  const [minPct, setMinPct] = useState(String(initialMin));
  const setFac = useApiMutation(api.offerings.setFaculty, { invalidate: [api.offerings.get, api.offerings.list], success: "Faculty updated" });
  const update = useApiMutation(api.offerings.update, { invalidate: [api.offerings.get, api.offerings.list], success: "Offering updated" });
  const dirtyFac = faculty.map((f) => f.id).sort().join() !== offering.faculty.map((f) => f.id).sort().join();
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <Card>
        <CardHeader title="Faculty" sub="Teachers can take attendance, enter marks and publish grades." />
        <div className="p-4">
          <MultiUserPicker value={faculty} onChange={setFaculty} placeholder="Add faculty by name" />
          <Button className="mt-3" variant="primary" pending={setFac.isPending} disabled={!dirtyFac || !offering.canManage} onClick={() => setFac.mutate({ id: offering.offeringId, facultyIds: faculty.map((f) => f.id) })}>
            Save faculty
          </Button>
        </div>
      </Card>
      <Card>
        <CardHeader title="Attendance rule & status" />
        <div className="flex flex-col gap-3 p-4">
          <div className="flex items-end gap-2">
            <Field label="Minimum attendance %" className="w-48">
              <Input type="number" min={0} max={100} value={minPct} onChange={(e) => setMinPct(e.target.value)} />
            </Field>
            <Button pending={update.isPending && update.variables?.minAttendancePct != null} disabled={!offering.canManage} onClick={() => update.mutate({ id: offering.offeringId, minAttendancePct: Number(minPct) })}>
              Save
            </Button>
          </div>
          <div className="flex items-center gap-2 text-[13px]">
            Status: <StatusPill status={isActive ? "active" : "closed"} label={isActive ? "Active" : "Inactive"} />
          </div>
          <p className="text-[13px] text-muted">
            Inactive offerings drop off students’ timetables and course lists but keep all records.
          </p>
          <div>
            {isActive ? (
              <ConfirmButton
                variant="secondary"
                disabled={!offering.canManage}
                pending={update.isPending && update.variables?.isActive === false}
                message="Mark this offering inactive? It disappears from students’ timetables."
                confirmLabel="Mark inactive"
                onConfirm={() => update.mutate({ id: offering.offeringId, isActive: false })}
              >
                Mark inactive
              </ConfirmButton>
            ) : (
              <Button disabled={!offering.canManage} pending={update.isPending && update.variables?.isActive === true} onClick={() => update.mutate({ id: offering.offeringId, isActive: true })}>
                Reactivate
              </Button>
            )}
          </div>
        </div>
      </Card>
      <Card className="lg:col-span-2">
        <CardHeader title="Weekly slots" actions={<Link className="text-[12.5px] font-medium text-brand-text hover:underline" href={`/timetable?section=${offering.section.id}`}>Edit in timetable</Link>} />
        {offering.slots.length === 0 ? (
          <EmptyState compact title="No timetable slots" body="Add lectures and labs from the Timetable page." />
        ) : (
          <ul className="divide-y divide-border/70">
            {[...offering.slots]
              .sort((a, b) => a.dayOfWeek - b.dayOfWeek || a.startTime.localeCompare(b.startTime))
              .map((s) => (
                <li key={s.id} className="flex items-center gap-4 px-4 py-2 text-[13px]">
                  <span className="w-10 font-medium">{DAY_NAMES[s.dayOfWeek - 1]}</span>
                  <span className="w-40 tabular-nums">{fmtClock(s.startTime)} – {fmtClock(s.endTime)}</span>
                  <Pill>{humanize(s.kind)}</Pill>
                  <span className="text-muted">{s.room?.code ?? "No room"}</span>
                </li>
              ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
