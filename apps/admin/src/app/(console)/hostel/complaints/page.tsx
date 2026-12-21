"use client";

import { api, type ComplaintView } from "@nav/contracts";
import clsx from "clsx";
import { Wrench } from "lucide-react";
import { useState } from "react";
import { Drawer } from "@/components/overlay";
import { HostelSelect } from "@/components/pickers";
import { Button, Card, EmptyState, Field, InlineError, Input, KeyValue, PageHeader, Pill, QueryState, StatusPill, Textarea, Toolbar } from "@/components/ui";
import { fmtDateTime, fmtRelative, humanize } from "@/lib/format";
import { useApi, useApiMutation } from "@/lib/query";

const COLUMNS: { status: ComplaintView["status"]; label: string }[] = [
  { status: "open", label: "Open" },
  { status: "in_progress", label: "In progress" },
  { status: "resolved", label: "Resolved" },
];

export default function ComplaintsPage() {
  const [hostel, setHostel] = useState<string | null>(null);
  const list = useApi(api.hostel.complaints, { hostel: hostel ?? undefined });
  const [open, setOpen] = useState<ComplaintView | null>(null);
  const move = useApiMutation(api.hostel.updateComplaint, { invalidate: [api.hostel.complaints, api.admin.stats], success: (c) => `Marked ${humanize(c.status).toLowerCase()}` });

  return (
    <>
      <PageHeader title="Hostel complaints" description="Maintenance requests from residents. Moving a complaint notifies the student who filed it." />
      <Toolbar>
        <HostelSelect value={hostel} onChange={setHostel} placeholder="All hostels" className="w-52" />
      </Toolbar>
      <QueryState query={list}>
        {(items) => (
          <div className="grid gap-4 lg:grid-cols-3">
            {COLUMNS.map((col) => {
              const cards = items.filter((c) => c.status === col.status).sort((a, b) => (col.status === "resolved" ? (b.resolvedAt ?? "").localeCompare(a.resolvedAt ?? "") : a.createdAt.localeCompare(b.createdAt)));
              return (
                <section key={col.status} className="flex min-h-40 flex-col rounded-[10px] border border-border bg-fg/[0.015]">
                  <header className="flex items-center gap-2 border-b border-border px-3 py-2.5">
                    <StatusPill status={col.status} label={col.label} />
                    <span className="text-[12.5px] text-muted tabular-nums">{cards.length}</span>
                  </header>
                  <div className="flex max-h-[calc(100vh-260px)] flex-col gap-2 overflow-y-auto p-2">
                    {cards.length === 0 ? (
                      <p className="px-2 py-6 text-center text-[12.5px] text-muted">{col.status === "open" ? "No open complaints." : col.status === "in_progress" ? "Nothing being worked on." : "Nothing resolved yet."}</p>
                    ) : (
                      cards.map((c) => (
                        <Card key={c.id} className="cursor-pointer p-3 transition-colors hover:border-brand/40" onClick={() => setOpen(c)}>
                          <div className="flex items-center gap-1.5">
                            <Pill>{humanize(c.category)}</Pill>
                            <span className="text-[12px] text-muted">
                              {c.hostel} · {c.room}
                            </span>
                            <span className="flex-1" />
                            <span className={clsx("text-[11.5px]", col.status !== "resolved" && Date.now() - new Date(c.createdAt).getTime() > 3 * 86_400_000 ? "text-danger" : "text-muted")}>{fmtRelative(c.createdAt)}</span>
                          </div>
                          <p className="mt-1.5 line-clamp-3 text-[13px]">{c.description}</p>
                          {c.assignedTo && <p className="mt-1 text-[12px] text-muted">Assigned to {c.assignedTo}</p>}
                          <div className="mt-2 flex gap-1.5" onClick={(e) => e.stopPropagation()}>
                            {col.status === "open" && (
                              <Button size="sm" pending={move.isPending && move.variables?.id === c.id} onClick={() => move.mutate({ id: c.id, status: "in_progress" })}>
                                Start work
                              </Button>
                            )}
                            {col.status !== "resolved" && (
                              <Button size="sm" variant="ghost" onClick={() => setOpen(c)}>
                                Resolve…
                              </Button>
                            )}
                            {col.status === "resolved" && (
                              <Button size="sm" variant="ghost" onClick={() => move.mutate({ id: c.id, status: "open" })}>
                                Reopen
                              </Button>
                            )}
                          </div>
                        </Card>
                      ))
                    )}
                  </div>
                </section>
              );
            })}
          </div>
        )}
      </QueryState>
      {list.data?.length === 0 && <EmptyState icon={Wrench} title="No complaints" body="Residents file complaints from the app; they appear here by status." />}
      <ComplaintDrawer complaint={open ? (list.data?.find((c) => c.id === open.id) ?? open) : null} onClose={() => setOpen(null)} />
    </>
  );
}

function ComplaintDrawer({ complaint, onClose }: { complaint: ComplaintView | null; onClose: () => void }) {
  return (
    <Drawer open={!!complaint} onClose={onClose} title={complaint ? `${humanize(complaint.category)} · ${complaint.hostel} ${complaint.room}` : ""} sub={complaint ? `Filed ${fmtDateTime(complaint.createdAt)}` : undefined} width={500}>
      {complaint && <ComplaintForm key={complaint.id + complaint.status} c={complaint} onDone={onClose} />}
    </Drawer>
  );
}

function ComplaintForm({ c, onDone }: { c: ComplaintView; onDone: () => void }) {
  const [assignedTo, setAssignedTo] = useState(c.assignedTo ?? "");
  const [note, setNote] = useState(c.resolutionNote ?? "");
  const update = useApiMutation(api.hostel.updateComplaint, { invalidate: [api.hostel.complaints, api.admin.stats], success: "Complaint updated" });
  const send = (status?: ComplaintView["status"]) =>
    update.mutate({ id: c.id, status, assignedTo: assignedTo.trim() || null, resolutionNote: note.trim() || null }, { onSuccess: () => status === "resolved" && onDone() });

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-center gap-2">
        <StatusPill status={c.status} />
        {c.resolvedAt && <span className="text-[13px] text-muted">Resolved {fmtDateTime(c.resolvedAt)}</span>}
      </div>
      <p className="rounded-[10px] bg-bg p-3 text-[13.5px] whitespace-pre-wrap">{c.description}</p>
      <KeyValue items={[["Filed by", c.reporter.name], ["Room", `${c.hostel} · ${c.room}`]]} />
      <InlineError error={update.error} />
      <Field label="Assigned to" hint="Electrician, plumber, caretaker…">
        <Input value={assignedTo} onChange={(e) => setAssignedTo(e.target.value)} maxLength={80} />
      </Field>
      <Field label="Resolution note" hint="Shown to the student.">
        <Textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} />
      </Field>
      <div className="flex flex-wrap gap-2">
        {c.status !== "resolved" && (
          <Button variant="primary" pending={update.isPending && update.variables?.status === "resolved"} onClick={() => send("resolved")}>
            Mark resolved
          </Button>
        )}
        {c.status === "open" && (
          <Button pending={update.isPending && update.variables?.status === "in_progress"} onClick={() => send("in_progress")}>
            Start work
          </Button>
        )}
        <Button variant="ghost" pending={update.isPending && update.variables?.status === undefined} onClick={() => send()}>
          Save without moving
        </Button>
      </div>
    </div>
  );
}
