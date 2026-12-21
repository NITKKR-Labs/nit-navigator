"use client";

import { api, type OrgTree } from "@nav/contracts";
import clsx from "clsx";
import { ChevronRight, Network, Plus } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Dialog } from "@/components/overlay";
import { Button, Card, EmptyState, Field, InlineError, Input, PageHeader, Pill, QueryState, Select } from "@/components/ui";
import { degreeLabel } from "@/lib/format";
import { useApi, useApiMutation } from "@/lib/query";

type Dept = OrgTree["departments"][number];
type Prog = Dept["programs"][number];
type Batch = Prog["batches"][number];

type Creating =
  | { kind: "department" }
  | { kind: "program"; department: Dept }
  | { kind: "batch"; program: Prog; department: Dept }
  | { kind: "section"; batch: Batch; label: string };

export default function OrgPage() {
  const tree = useApi(api.org.tree, undefined);
  const [creating, setCreating] = useState<Creating | null>(null);
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const toggle = (id: string) => setOpen((o) => ({ ...o, [id]: !(o[id] ?? false) }));

  return (
    <>
      <PageHeader
        title="Organisation"
        description="Departments contain programmes; programmes have yearly batches; batches are split into sections. Sections drive timetables, notices and class channels."
        actions={
          <Button variant="primary" icon={Plus} onClick={() => setCreating({ kind: "department" })}>
            New department
          </Button>
        }
      />
      <Card>
        <QueryState query={tree}>
          {(t) =>
            t.departments.length === 0 ? (
              <EmptyState
                icon={Network}
                title="No departments yet"
                body="Start by adding a department, then its programmes, batches and sections."
                action={
                  <Button variant="primary" icon={Plus} onClick={() => setCreating({ kind: "department" })}>
                    New department
                  </Button>
                }
              />
            ) : (
              <ul role="tree" className="py-1.5">
                {t.departments.map((d) => (
                  <Node
                    key={d.id}
                    depth={0}
                    open={open[d.id] ?? true}
                    onToggle={() => toggle(d.id)}
                    title={
                      <>
                        <span className="font-semibold">{d.code}</span>
                        <span className="text-muted">{d.name}</span>
                      </>
                    }
                    meta={`${d.programs.length} programme${d.programs.length === 1 ? "" : "s"}`}
                    action={<AddBtn onClick={() => setCreating({ kind: "program", department: d })}>Programme</AddBtn>}
                  >
                    {d.programs.map((p) => (
                      <Node
                        key={p.id}
                        depth={1}
                        open={open[p.id] ?? false}
                        onToggle={() => toggle(p.id)}
                        title={
                          <>
                            <span className="font-medium">{p.name}</span>
                            <Pill>{p.code}</Pill>
                            <span className="text-xs text-muted">
                              {degreeLabel(p.degree)} · {p.durationYears} yr
                            </span>
                          </>
                        }
                        meta={`${p.batches.length} batch${p.batches.length === 1 ? "" : "es"}`}
                        action={<AddBtn onClick={() => setCreating({ kind: "batch", program: p, department: d })}>Batch</AddBtn>}
                      >
                        {[...p.batches]
                          .sort((a, b) => b.admissionYear - a.admissionYear)
                          .map((b) => (
                            <Node
                              key={b.id}
                              depth={2}
                              open
                              title={
                                <>
                                  <span className="font-medium">{b.name}</span>
                                  <span className="text-xs text-muted tabular-nums">
                                    {b.admissionYear}–{b.graduationYear}
                                  </span>
                                  <span className="ml-2 flex flex-wrap gap-1">
                                    {b.sections.length === 0 ? (
                                      <span className="text-xs text-muted">no sections</span>
                                    ) : (
                                      b.sections.map((s) => (
                                        <Pill key={s.id} tone="brand">
                                          Section {s.name}
                                        </Pill>
                                      ))
                                    )}
                                  </span>
                                </>
                              }
                              action={<AddBtn onClick={() => setCreating({ kind: "section", batch: b, label: `${d.code} ${p.code} ${b.name}` })}>Section</AddBtn>}
                            />
                          ))}
                      </Node>
                    ))}
                  </Node>
                ))}
              </ul>
            )
          }
        </QueryState>
      </Card>
      <CreateDialog creating={creating} onClose={() => setCreating(null)} />
    </>
  );
}

function AddBtn({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <Button size="sm" variant="ghost" icon={Plus} onClick={onClick} className="opacity-0 group-hover/node:opacity-100 focus:opacity-100">
      {children}
    </Button>
  );
}

function Node({
  depth,
  title,
  meta,
  action,
  children,
  open,
  onToggle,
}: {
  depth: number;
  title: ReactNode;
  meta?: string;
  action?: ReactNode;
  children?: ReactNode;
  open: boolean;
  onToggle?: () => void;
}) {
  const hasKids = !!onToggle;
  return (
    <li role="treeitem" aria-expanded={hasKids ? open : undefined}>
      <div className="group/node flex min-h-10 items-center gap-2 px-3 hover:bg-fg/[0.025]" style={{ paddingLeft: 12 + depth * 26 }}>
        {hasKids ? (
          <button onClick={onToggle} className="rounded p-0.5 text-muted hover:text-fg" aria-label={open ? "Collapse" : "Expand"}>
            <ChevronRight className={clsx("size-4 transition-transform", open && "rotate-90")} />
          </button>
        ) : (
          <span className="ml-1.5 size-1.5 rounded-full bg-border" />
        )}
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2 text-[13px]">{title}</div>
        {meta && <span className="text-xs text-muted">{meta}</span>}
        {action}
      </div>
      {hasKids && open && children && <ul role="group">{children}</ul>}
    </li>
  );
}

function CreateDialog({ creating, onClose }: { creating: Creating | null; onClose: () => void }) {
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [degree, setDegree] = useState<"btech" | "mtech" | "mca" | "mba" | "msc" | "phd">("btech");
  const [duration, setDuration] = useState(4);
  const [admission, setAdmission] = useState(new Date().getFullYear());
  const reset = () => {
    setCode("");
    setName("");
  };
  const opts = {
    invalidate: [api.org.tree],
    silent: true,
    onSuccess: () => {
      reset();
      onClose();
    },
  };
  const dept = useApiMutation(api.org.createDepartment, { ...opts, success: "Department created" });
  const prog = useApiMutation(api.org.createProgram, { ...opts, success: "Programme created" });
  const batch = useApiMutation(api.org.createBatch, { ...opts, success: "Batch created" });
  const section = useApiMutation(api.org.createSection, { ...opts, success: "Section created" });
  const pending = dept.isPending || prog.isPending || batch.isPending || section.isPending;
  const error = dept.error ?? prog.error ?? batch.error ?? section.error;

  if (!creating) return null;
  const titles = {
    department: "New department",
    program: `New programme in ${creating.kind === "program" ? creating.department.code : ""}`,
    batch: `New batch of ${creating.kind === "batch" ? creating.program.name : ""}`,
    section: `New section in ${creating.kind === "section" ? creating.label : ""}`,
  };

  const submit = () => {
    if (creating.kind === "department") dept.mutate({ code: code.trim().toUpperCase(), name: name.trim() });
    if (creating.kind === "program")
      prog.mutate({ departmentId: creating.department.id, code: code.trim().toUpperCase(), name: name.trim(), degree, durationYears: duration });
    if (creating.kind === "batch") {
      const grad = admission + creating.program.durationYears;
      batch.mutate({ programId: creating.program.id, admissionYear: admission, graduationYear: grad, name: name.trim() || `${creating.program.code} ${grad}` });
    }
    if (creating.kind === "section") section.mutate({ batchId: creating.batch.id, name: name.trim().toUpperCase() });
  };

  const valid =
    creating.kind === "department" || creating.kind === "program"
      ? code.trim() && name.trim()
      : creating.kind === "section"
        ? name.trim()
        : admission > 2000;

  return (
    <Dialog
      open
      onClose={() => {
        reset();
        onClose();
      }}
      title={titles[creating.kind]}
      size="sm"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onClick={submit} pending={pending} disabled={!valid}>
            Create
          </Button>
        </>
      }
    >
      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (valid) submit();
        }}
      >
        <InlineError error={error} />
        {(creating.kind === "department" || creating.kind === "program") && (
          <>
            <Field label="Code" hint={creating.kind === "department" ? "Short code, e.g. CSE" : "e.g. BTECH-CSE"} required>
              <Input value={code} onChange={(e) => setCode(e.target.value)} maxLength={creating.kind === "department" ? 10 : 20} />
            </Field>
            <Field label="Name" required>
              <Input value={name} onChange={(e) => setName(e.target.value)} placeholder={creating.kind === "department" ? "Computer Engineering" : "B.Tech Computer Engineering"} />
            </Field>
          </>
        )}
        {creating.kind === "program" && (
          <div className="grid grid-cols-2 gap-3">
            <Field label="Degree">
              <Select value={degree} onChange={(e) => setDegree(e.target.value as typeof degree)}>
                {(["btech", "mtech", "mca", "mba", "msc", "phd"] as const).map((d) => (
                  <option key={d} value={d}>
                    {degreeLabel(d)}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Duration (years)">
              <Input type="number" min={1} max={6} value={duration} onChange={(e) => setDuration(Number(e.target.value))} />
            </Field>
          </div>
        )}
        {creating.kind === "batch" && (
          <>
            <Field label="Admission year" hint={`Graduates in ${admission + creating.program.durationYears}`} required>
              <Input type="number" min={2000} max={2100} value={admission} onChange={(e) => setAdmission(Number(e.target.value))} />
            </Field>
            <Field label="Name" hint="Leave blank to use the programme code and graduation year">
              <Input value={name} onChange={(e) => setName(e.target.value)} placeholder={`${creating.program.code} ${admission + creating.program.durationYears}`} />
            </Field>
          </>
        )}
        {creating.kind === "section" && (
          <Field label="Section name" hint="Usually a letter: A, B, C…" required>
            <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={10} />
          </Field>
        )}
      </form>
    </Dialog>
  );
}
