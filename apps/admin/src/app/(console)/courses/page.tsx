"use client";

import { api, type CourseView } from "@nav/contracts";
import { BookOpen, Plus } from "lucide-react";
import { useEffect, useState } from "react";
import { DataTable, type Column } from "@/components/data-table";
import { Dialog } from "@/components/overlay";
import { OrgSelect, SearchInput, useDebounced } from "@/components/pickers";
import { Button, EmptyState, Field, InlineError, Input, PageHeader, Pill, Textarea, Toolbar } from "@/components/ui";
import { useApi, useApiMutation } from "@/lib/query";

export default function CoursesPage() {
  const [q, setQ] = useState("");
  const [departmentId, setDepartmentId] = useState<string | null>(null);
  const [editing, setEditing] = useState<CourseView | "new" | null>(null);
  const dq = useDebounced(q.trim(), 250);
  const list = useApi(api.courses.search, { q: dq || undefined, departmentId: departmentId ?? undefined, limit: 100 });

  const cols: Column<CourseView>[] = [
    { key: "code", header: "Code", cell: (c) => <span className="font-semibold">{c.code}</span>, sort: (c) => c.code, width: 120 },
    {
      key: "name",
      header: "Course",
      cell: (c) => (
        <div>
          <div className="font-medium">{c.name}</div>
          {c.description && <div className="max-w-xl truncate text-xs text-muted">{c.description}</div>}
        </div>
      ),
      sort: (c) => c.name,
    },
    { key: "dept", header: "Department", cell: (c) => <Pill>{c.department.code}</Pill>, sort: (c) => c.department.code },
    { key: "credits", header: "Credits", cell: (c) => c.credits, sort: (c) => c.credits, align: "right" },
    { key: "ltp", header: "L-T-P", cell: (c) => <span className="tabular-nums">{c.ltp ?? "—"}</span> },
    { key: "mat", header: "Materials", cell: (c) => c.materialCount, sort: (c) => c.materialCount, align: "right" },
  ];

  return (
    <>
      <PageHeader
        title="Courses"
        description="The course catalogue. Offerings attach a course to a section for a term."
        actions={
          <Button variant="primary" icon={Plus} onClick={() => setEditing("new")}>
            New course
          </Button>
        }
      />
      <Toolbar>
        <SearchInput value={q} onChange={setQ} placeholder="Code or name" />
        <OrgSelect kind="department" value={departmentId} onChange={setDepartmentId} className="w-56" />
        {list.data && <span className="text-[13px] text-muted">{list.data.length} courses{list.data.length === 100 ? " (showing first 100)" : ""}</span>}
      </Toolbar>
      <DataTable
        rows={list.data}
        columns={cols}
        rowKey={(c) => c.id}
        loading={list.isPending}
        error={list.error}
        onRetry={() => void list.refetch()}
        onRowClick={setEditing}
        empty={
          <EmptyState
            icon={BookOpen}
            title={dq || departmentId ? "No courses match" : "No courses yet"}
            body={dq || departmentId ? "Try another search." : "Add courses to the catalogue before creating offerings."}
            compact
          />
        }
      />
      <CourseDialog course={editing} onClose={() => setEditing(null)} />
    </>
  );
}

function CourseDialog({ course, onClose }: { course: CourseView | "new" | null; onClose: () => void }) {
  const isNew = course === "new";
  const existing = course && course !== "new" ? course : null;
  const [f, setF] = useState({ departmentId: null as string | null, code: "", name: "", credits: "4", ltp: "3-1-0", description: "" });
  useEffect(() => {
    if (existing)
      setF({ departmentId: existing.department.id, code: existing.code, name: existing.name, credits: String(existing.credits), ltp: existing.ltp ?? "", description: existing.description ?? "" });
    else if (isNew) setF({ departmentId: null, code: "", name: "", credits: "4", ltp: "3-1-0", description: "" });
  }, [course]); // eslint-disable-line react-hooks/exhaustive-deps

  const opts = { invalidate: [api.courses.search], silent: true, onSuccess: onClose };
  const create = useApiMutation(api.courses.create, { ...opts, success: (c) => `Created ${c.code}` });
  const update = useApiMutation(api.courses.update, { ...opts, success: "Course saved" });
  const credits = Number(f.credits);
  const valid = f.name.trim() && Number.isFinite(credits) && credits >= 0 && (!isNew || (f.departmentId && f.code.trim()));

  const submit = () => {
    if (isNew && f.departmentId)
      create.mutate({ departmentId: f.departmentId, code: f.code.trim().toUpperCase(), name: f.name.trim(), credits, ltp: f.ltp.trim() || null, description: f.description.trim() || null });
    else if (existing) update.mutate({ id: existing.id, name: f.name.trim(), credits, ltp: f.ltp.trim() || null, description: f.description.trim() || null });
  };

  return (
    <Dialog
      open={!!course}
      onClose={onClose}
      title={isNew ? "New course" : `Edit ${existing?.code}`}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button variant="primary" onClick={submit} pending={create.isPending || update.isPending} disabled={!valid}>
            {isNew ? "Create course" : "Save changes"}
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-2 gap-3">
        <div className="col-span-2"><InlineError error={create.error ?? update.error} /></div>
        <Field label="Department" required={isNew}>
          <OrgSelect kind="department" value={f.departmentId} onChange={(v) => setF({ ...f, departmentId: v })} placeholder="Choose department" disabled={!isNew} />
        </Field>
        <Field label="Code" required={isNew} hint={!isNew ? "Codes can't change once offered" : undefined}>
          <Input value={f.code} onChange={(e) => setF({ ...f, code: e.target.value })} disabled={!isNew} placeholder="CSPC-301" />
        </Field>
        <Field label="Name" className="col-span-2" required>
          <Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Design and Analysis of Algorithms" />
        </Field>
        <Field label="Credits" required>
          <Input type="number" min={0} max={30} step={0.5} value={f.credits} onChange={(e) => setF({ ...f, credits: e.target.value })} />
        </Field>
        <Field label="L-T-P" hint="Lecture-Tutorial-Practical hours per week">
          <Input value={f.ltp} onChange={(e) => setF({ ...f, ltp: e.target.value })} />
        </Field>
        <Field label="Description" className="col-span-2">
          <Textarea value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} className="min-h-28" />
        </Field>
      </div>
    </Dialog>
  );
}
