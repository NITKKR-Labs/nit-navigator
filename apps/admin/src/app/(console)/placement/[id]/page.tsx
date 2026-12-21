"use client";

import { api, type ApplicationView, type DriveView } from "@nav/contracts";
import { CalendarPlus, ChevronLeft, Download, FileText, Pencil, Save, Users } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useMemo, useState } from "react";
import ReactMarkdown from "react-markdown";
import { downloadCsv } from "@/components/csv-import";
import { DataTable, type Column } from "@/components/data-table";
import { Dialog } from "@/components/overlay";
import { SearchInput } from "@/components/pickers";
import { useToast } from "@/components/toast";
import { Button, Card, CardHeader, EmptyState, Field, InlineError, Input, KeyValue, PageHeader, Pill, QueryState, Segmented, Select, StatusPill, Textarea, UserCell } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { APPLICATION_STATUSES, DRIVE_KIND_LABEL, ROUND_KINDS, ROUND_KIND_LABEL } from "@/lib/constants";
import { fmtDateTime, fmtInr, fmtLpa, fmtNumber, fromLocalInput, humanize } from "@/lib/format";
import { errorMessage, useApi, useApiMutation } from "@/lib/query";
import { DriveFormDialog, RulesEditor, rulesFromDrive, rulesPayload } from "../drive-form";

type Tab = "applicants" | "rounds" | "eligibility" | "details";

export default function DrivePage() {
  const { id } = useParams<{ id: string }>();
  const q = useApi(api.placement.drive, { id });
  const [tab, setTab] = useState<Tab>("applicants");
  const [editing, setEditing] = useState(false);
  return (
    <QueryState query={q}>
      {(d) => (
        <>
          <PageHeader
            back={
              <Link href="/placement" className="inline-flex items-center gap-1 text-muted hover:text-fg">
                <ChevronLeft className="size-4" /> Placement drives
              </Link>
            }
            title={`${d.company.name} · ${d.title}`}
            description={[DRIVE_KIND_LABEL[d.kind], d.ctcLpa != null ? fmtLpa(d.ctcLpa) : null, d.stipendMonthly != null ? `${fmtInr(d.stipendMonthly)}/month` : null, d.location, `apply by ${fmtDateTime(d.applyBy)}`].filter(Boolean).join(" · ")}
            actions={
              <>
                <StatusPill status={d.status} />
                {d.canManage && (
                  <Button icon={Pencil} onClick={() => setEditing(true)}>
                    Edit drive
                  </Button>
                )}
              </>
            }
          />
          <div className="mb-4">
            <Segmented
              value={tab}
              onChange={setTab}
              options={[
                { value: "applicants", label: "Applicants", count: d.applicantCount },
                { value: "rounds", label: "Rounds", count: d.rounds.length },
                { value: "eligibility", label: "Eligibility" },
                { value: "details", label: "Details" },
              ]}
            />
          </div>
          {tab === "applicants" && <Applicants drive={d} />}
          {tab === "rounds" && <Rounds drive={d} />}
          {tab === "eligibility" && <Eligibility drive={d} />}
          {tab === "details" && <Details drive={d} />}
          <DriveFormDialog drive={d} open={editing} onClose={() => setEditing(false)} />
        </>
      )}
    </QueryState>
  );
}

function Applicants({ drive }: { drive: DriveView }) {
  const [status, setStatus] = useState<(typeof APPLICATION_STATUSES)[number] | "all">("all");
  const q = useApi(api.placement.applications, { id: drive.id });
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [search, setSearch] = useState("");
  const [bulk, setBulk] = useState<(typeof APPLICATION_STATUSES)[number]>("shortlisted");
  const setApp = useApiMutation(api.placement.setApplicationStatus, {
    invalidate: [api.placement.applications, api.placement.drive, api.placement.stats],
    success: (r) => `Updated ${r.updated} application${r.updated === 1 ? "" : "s"}. Students have been notified.`,
    onSuccess: () => setSelected(new Set()),
  });
  const { client } = useAuth();
  const toast = useToast();

  const t = search.trim().toLowerCase();
  const all = q.data ?? [];
  const rows = q.data?.filter((a) => (status === "all" || a.status === status) && (!t || `${a.student.name} ${a.student.rollNo ?? ""} ${a.student.email}`.toLowerCase().includes(t)));
  const countOf = (s: string) => all.filter((a) => a.status === s).length;
  const selectable = useMemo(() => new Set(all.filter((a) => a.status !== "withdrawn").map((a) => a.id)), [all]);

  const openResume = async (fileId: string) => {
    try {
      const { url } = await client.call(api.files.url, { id: fileId });
      window.open(url, "_blank", "noopener");
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  const cols: Column<ApplicationView>[] = [
    { key: "student", header: "Student", cell: (a) => <UserCell name={a.student.name} sub={`${a.student.rollNo ?? "—"} · ${a.student.subtitle ?? a.student.email}`} url={a.student.avatarUrl} />, sort: (a) => a.student.name },
    { key: "cgpa", header: "CGPA", cell: (a) => (a.student.cgpa != null ? fmtNumber(a.student.cgpa, 2) : "—"), sort: (a) => a.student.cgpa ?? -1, align: "right" },
    { key: "backlogs", header: "Backlogs", cell: (a) => <span className={a.student.activeBacklogs > 0 ? "text-danger" : ""}>{a.student.activeBacklogs}</span>, sort: (a) => a.student.activeBacklogs, align: "right" },
    {
      key: "resume",
      header: "Resume",
      cell: (a) =>
        a.resume ? (
          <button
            onClick={(e) => {
              e.stopPropagation();
              void openResume(a.resume!.fileId);
            }}
            className="inline-flex items-center gap-1 text-brand-text hover:underline"
          >
            <FileText className="size-3.5" /> View
          </button>
        ) : (
          <span className="text-muted">—</span>
        ),
    },
    { key: "applied", header: "Applied", cell: (a) => <span className="whitespace-nowrap text-muted">{fmtDateTime(a.appliedAt)}</span>, sort: (a) => a.appliedAt },
    { key: "status", header: "Status", cell: (a) => <StatusPill status={a.status} />, sort: (a) => APPLICATION_STATUSES.indexOf(a.status) },
  ];

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Segmented
          size="sm"
          value={status}
          onChange={(v) => {
            setStatus(v);
            setSelected(new Set());
          }}
          options={[{ value: "all" as const, label: "All", count: all.length }, ...APPLICATION_STATUSES.map((s) => ({ value: s, label: humanize(s), count: countOf(s) }))]}
        />
        <SearchInput value={search} onChange={setSearch} placeholder="Name or roll no." className="w-56" />
        <span className="flex-1" />
        <Button
          icon={Download}
          disabled={!rows?.length}
          onClick={() =>
            downloadCsv(
              `${drive.company.name}-${drive.title}-applicants.csv`.replace(/[^\w.]+/g, "-").toLowerCase(),
              (rows ?? []).map((a) => ({
                name: a.student.name,
                roll_no: a.student.rollNo ?? "",
                email: a.student.email,
                programme: a.student.subtitle ?? "",
                cgpa: a.student.cgpa ?? "",
                active_backlogs: a.student.activeBacklogs,
                status: a.status,
                applied_at: a.appliedAt,
                note: a.note ?? "",
              })),
            )
          }
        >
          Export {status === "all" ? "" : humanize(status).toLowerCase()} CSV
        </Button>
      </div>
      {drive.canManage && selected.size > 0 && (
        <div className="anim-pop mb-3 flex flex-wrap items-center gap-2 rounded-[10px] border border-accent/50 bg-accent/[0.08] px-3 py-2 text-[13px]">
          <b className="tabular-nums">{selected.size} selected</b>
          <span className="text-muted">Move to</span>
          <Select className="h-8 w-40" value={bulk} onChange={(e) => setBulk(e.target.value as typeof bulk)}>
            {APPLICATION_STATUSES.filter((s) => s !== "withdrawn").map((s) => (
              <option key={s} value={s}>
                {humanize(s)}
              </option>
            ))}
          </Select>
          <Button size="sm" variant="primary" pending={setApp.isPending} onClick={() => setApp.mutate({ id: drive.id, applicationIds: [...selected], status: bulk })}>
            Apply to {selected.size}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>
            Clear
          </Button>
          {bulk === "selected" && <span className="text-xs text-muted">Selecting records an offer at {drive.ctcLpa != null ? fmtLpa(drive.ctcLpa) : "the drive’s CTC"}.</span>}
        </div>
      )}
      <DataTable
        rows={rows}
        columns={cols}
        rowKey={(a) => a.id}
        loading={q.isPending}
        error={q.error}
        onRetry={() => void q.refetch()}
        selection={drive.canManage ? { selected, onChange: setSelected, isSelectable: (id) => selectable.has(id) } : undefined}
        dense
        empty={<EmptyState icon={Users} title={status === "all" ? "No applications yet" : `No ${humanize(status).toLowerCase()} applicants`} body={drive.status === "draft" ? "Open the drive so eligible students can apply." : undefined} compact />}
      />
    </>
  );
}

function Rounds({ drive }: { drive: DriveView }) {
  const [adding, setAdding] = useState(false);
  return (
    <Card>
      <CardHeader title="Selection rounds" sub="Students see these on the drive page in order." actions={drive.canManage && <Button size="sm" variant="primary" icon={CalendarPlus} onClick={() => setAdding(true)}>Add round</Button>} />
      {drive.rounds.length === 0 ? (
        <EmptyState compact title="No rounds yet" body="Add the online test, interviews and HR round with dates and venues." />
      ) : (
        <ol className="divide-y divide-border/70">
          {drive.rounds.map((r, i) => (
            <li key={r.id} className="flex gap-4 px-4 py-3">
              <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-brand/10 text-[13px] font-semibold text-brand-text">{i + 1}</span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[13.5px] font-medium">{r.name}</span>
                  <Pill>{ROUND_KIND_LABEL[r.kind as keyof typeof ROUND_KIND_LABEL] ?? humanize(r.kind)}</Pill>
                </div>
                <div className="text-[12.5px] text-muted">
                  {r.scheduledAt ? fmtDateTime(r.scheduledAt) : "Date to be announced"}
                  {r.venue ? ` · ${r.venue}` : ""}
                </div>
                {r.notes && <p className="mt-1 text-[13px] whitespace-pre-wrap">{r.notes}</p>}
              </div>
            </li>
          ))}
        </ol>
      )}
      <RoundDialog driveId={drive.id} open={adding} onClose={() => setAdding(false)} />
    </Card>
  );
}

function RoundDialog({ driveId, open, onClose }: { driveId: string; open: boolean; onClose: () => void }) {
  const init = { name: "", kind: "interview" as (typeof ROUND_KINDS)[number], scheduledAt: "", venue: "", notes: "" };
  const [f, setF] = useState(init);
  const add = useApiMutation(api.placement.addRound, {
    invalidate: [api.placement.drive],
    success: "Round added",
    silent: true,
    onSuccess: () => {
      setF(init);
      onClose();
    },
  });
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Add round"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button variant="primary" pending={add.isPending} disabled={!f.name.trim()} onClick={() => add.mutate({ id: driveId, name: f.name.trim(), kind: f.kind, scheduledAt: fromLocalInput(f.scheduledAt), venue: f.venue.trim() || null, notes: f.notes.trim() || null })}>
            Add round
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-2 gap-3">
        <div className="col-span-2"><InlineError error={add.error} /></div>
        <Field label="Name" required><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Technical interview 1" /></Field>
        <Field label="Kind">
          <Select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value as typeof f.kind })}>
            {ROUND_KINDS.map((k) => <option key={k} value={k}>{ROUND_KIND_LABEL[k]}</option>)}
          </Select>
        </Field>
        <Field label="When (IST)"><Input type="datetime-local" value={f.scheduledAt} onChange={(e) => setF({ ...f, scheduledAt: e.target.value })} /></Field>
        <Field label="Venue"><Input value={f.venue} onChange={(e) => setF({ ...f, venue: e.target.value })} placeholder="TPO Seminar Hall / Online" /></Field>
        <Field label="Notes for students" className="col-span-2"><Textarea value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></Field>
      </div>
    </Dialog>
  );
}

function Eligibility({ drive }: { drive: DriveView }) {
  const [rules, setRules] = useState(() => rulesFromDrive(drive));
  const save = useApiMutation(api.placement.setRules, { invalidate: [api.placement.drive, api.placement.drives], success: "Eligibility saved" });
  const dirty = JSON.stringify(rules) !== JSON.stringify(rulesFromDrive(drive));
  return (
    <Card className="max-w-4xl">
      <CardHeader title="Eligibility rules" sub="Only students who meet every rule can apply. Changing rules doesn’t remove existing applications." />
      <div className="p-4">
        <InlineError error={save.error} />
        <RulesEditor value={rules} onChange={setRules} />
        {drive.canManage && (
          <div className="mt-4 flex gap-2">
            <Button variant="primary" icon={Save} pending={save.isPending} disabled={!dirty} onClick={() => save.mutate({ id: drive.id, ...rulesPayload(rules) })}>
              Save rules
            </Button>
            {dirty && <Button variant="ghost" onClick={() => setRules(rulesFromDrive(drive))}>Discard</Button>}
          </div>
        )}
      </div>
    </Card>
  );
}

function Details({ drive }: { drive: DriveView }) {
  const { client } = useAuth();
  const toast = useToast();
  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
      <Card className="p-5">
        {drive.description ? (
          <div className="prose-nav max-w-3xl text-[14px]">
            <ReactMarkdown>{drive.description}</ReactMarkdown>
          </div>
        ) : (
          <p className="text-[13px] text-muted">No description. Edit the drive to add the role details students should read.</p>
        )}
      </Card>
      <Card className="p-4">
        <KeyValue
          items={[
            ["Company", drive.company.website ? <a className="text-brand-text hover:underline" href={drive.company.website} target="_blank" rel="noreferrer">{drive.company.name}</a> : drive.company.name],
            ["Type", DRIVE_KIND_LABEL[drive.kind]],
            ["CTC", fmtLpa(drive.ctcLpa)],
            ["Stipend", drive.stipendMonthly != null ? `${fmtInr(drive.stipendMonthly)}/month` : "—"],
            ["Location", drive.location ?? "—"],
            ["Apply by", fmtDateTime(drive.applyBy)],
            [
              "JD",
              drive.jd ? (
                <button
                  className="text-brand-text hover:underline"
                  onClick={async () => {
                    try {
                      const { url } = await client.call(api.files.url, { id: drive.jd!.fileId });
                      window.open(url, "_blank", "noopener");
                    } catch (e) {
                      toast.error(errorMessage(e));
                    }
                  }}
                >
                  {drive.jd.name}
                </button>
              ) : (
                "—"
              ),
            ],
          ]}
        />
      </Card>
    </div>
  );
}
