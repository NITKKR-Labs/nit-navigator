"use client";

import { api, type RequestField, type RequestTypeView, type Role } from "@nav/contracts";
import { ROLE_LABELS, ROLES } from "@nav/core";
import { ArrowDown, ArrowUp, ListChecks, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { DataTable, type Column } from "@/components/data-table";
import { Dialog } from "@/components/overlay";
import { Button, Checkbox, EmptyState, Field, IconButton, InlineError, Input, PageHeader, Pill, Select, Textarea } from "@/components/ui";
import { humanize } from "@/lib/format";
import { useApi, useApiMutation } from "@/lib/query";

export default function RequestTypesPage() {
  const list = useApi(api.requests.types, undefined);
  const [creating, setCreating] = useState(false);
  const toggle = useApiMutation(api.requests.updateType, { invalidate: [api.requests.types], success: (t) => `${t.name} is now ${t.active ? "available" : "hidden"}` });

  const cols: Column<RequestTypeView>[] = [
    {
      key: "name",
      header: "Request type",
      cell: (t) => (
        <div>
          <div className="font-medium">{t.name}</div>
          <div className="text-xs text-muted">
            <code>{t.code}</code>
            {t.description ? ` · ${t.description}` : ""}
          </div>
        </div>
      ),
      sort: (t) => t.name,
    },
    { key: "fields", header: "Fields", cell: (t) => t.fields.length, align: "right" },
    {
      key: "chain",
      header: "Approval chain",
      cell: (t) => (
        <div className="flex flex-wrap items-center gap-1 text-[12px]">
          {t.approvalChain.map((s, i) => (
            <span key={i} className="inline-flex items-center gap-1">
              {i > 0 && <span className="text-muted">→</span>}
              <Pill tone="brand">
                {ROLE_LABELS[s.role]}
                {s.scope === "own_department" ? " (dept)" : ""}
              </Pill>
            </span>
          ))}
        </div>
      ),
    },
    { key: "tpl", header: "Issues", cell: (t) => (t.template ? <Pill tone="success">{humanize(t.template)} certificate</Pill> : <span className="text-muted">Nothing</span>) },
    { key: "sla", header: "SLA", cell: (t) => `${t.slaDays} day${t.slaDays === 1 ? "" : "s"}`, align: "right" },
    {
      key: "active",
      header: "Available",
      cell: (t) => (
        <label className="inline-flex cursor-pointer items-center gap-2" onClick={(e) => e.stopPropagation()}>
          <input
            type="checkbox"
            role="switch"
            className="size-4 accent-[var(--nav-brand)]"
            checked={t.active}
            disabled={toggle.isPending && toggle.variables?.id === t.id}
            onChange={(e) => toggle.mutate({ id: t.id, active: e.target.checked })}
          />
          <span className="text-[12.5px]">{t.active ? "Active" : "Hidden"}</span>
        </label>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        title="Request types"
        description="What students can request from the app, which fields they fill, and who approves each step."
        actions={<Button variant="primary" icon={Plus} onClick={() => setCreating(true)}>New request type</Button>}
      />
      <DataTable
        rows={list.data}
        columns={cols}
        rowKey={(t) => t.id}
        loading={list.isPending}
        error={list.error}
        onRetry={() => void list.refetch()}
        empty={<EmptyState icon={ListChecks} title="No request types" body="Create one, e.g. a bonafide certificate approved by the HoD." compact />}
      />
      <CreateTypeDialog open={creating} onClose={() => setCreating(false)} />
    </>
  );
}

type FieldDraft = RequestField & { optionsText: string };
type Step = { role: Role; scope: "institute" | "own_department" };

function CreateTypeDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [f, setF] = useState({ code: "", name: "", description: "", template: "" as "" | "bonafide" | "noc" | "character" | "generic", slaDays: "3" });
  const [fields, setFields] = useState<FieldDraft[]>([{ id: "purpose", label: "Purpose", type: "text", required: true, optionsText: "" }]);
  const [chain, setChain] = useState<Step[]>([{ role: "dept_admin", scope: "own_department" }]);
  const create = useApiMutation(api.requests.createType, {
    invalidate: [api.requests.types],
    success: (t) => `Created ${t.name}`,
    silent: true,
    onSuccess: onClose,
  });

  const setField = (i: number, p: Partial<FieldDraft>) => setFields(fields.map((x, j) => (j === i ? { ...x, ...p } : x)));
  const moveStep = (i: number, d: -1 | 1) => {
    const j = i + d;
    if (j < 0 || j >= chain.length) return;
    const n = [...chain];
    [n[i], n[j]] = [n[j]!, n[i]!];
    setChain(n);
  };
  const opts = (x: FieldDraft) => x.optionsText.split("\n").map((s) => s.trim()).filter(Boolean);
  const idsOk = fields.every((x) => /^[a-z0-9_]{1,40}$/.test(x.id)) && new Set(fields.map((x) => x.id)).size === fields.length;
  const valid =
    /^[a-z0-9_]{2,40}$/.test(f.code) && f.name.trim() && idsOk && fields.every((x) => x.label.trim() && (x.type !== "choice" || opts(x).length >= 2)) && chain.length >= 1 && Number(f.slaDays) >= 1;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="New request type"
      size="lg"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button
            variant="primary"
            pending={create.isPending}
            disabled={!valid}
            onClick={() =>
              create.mutate({
                code: f.code,
                name: f.name.trim(),
                description: f.description.trim() || null,
                template: f.template || null,
                slaDays: Number(f.slaDays),
                fields: fields.map((x) => ({ id: x.id, label: x.label.trim(), type: x.type, required: x.required, ...(x.type === "choice" ? { options: opts(x) } : {}) })),
                approvalChain: chain,
              })
            }
          >
            Create type
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        <InlineError error={create.error} />
        <div className="grid grid-cols-2 gap-3">
          <Field label="Name" required><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value, code: f.code || "" })} placeholder="Bonafide certificate" /></Field>
          <Field label="Code" hint="Lowercase letters, digits, underscores" required error={f.code && !/^[a-z0-9_]{2,40}$/.test(f.code) ? "2–40 of a–z, 0–9, _" : null}>
            <Input value={f.code} onChange={(e) => setF({ ...f, code: e.target.value.toLowerCase() })} placeholder={f.name.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 40) || "bonafide"} />
          </Field>
          <Field label="Description" className="col-span-2"><Textarea value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} className="min-h-16" /></Field>
          <Field label="Document issued on approval">
            <Select value={f.template} onChange={(e) => setF({ ...f, template: e.target.value as typeof f.template })}>
              <option value="">None (approval only)</option>
              <option value="bonafide">Bonafide certificate</option>
              <option value="noc">No-objection certificate</option>
              <option value="character">Character certificate</option>
              <option value="generic">Generic letter</option>
            </Select>
          </Field>
          <Field label="SLA (days)" hint="Requests older than this count as overdue"><Input type="number" min={1} max={60} value={f.slaDays} onChange={(e) => setF({ ...f, slaDays: e.target.value })} /></Field>
        </div>

        <div>
          <div className="mb-2 text-[13px] font-semibold">Fields the student fills</div>
          <div className="flex flex-col gap-2">
            {fields.map((x, i) => (
              <div key={i} className="grid grid-cols-[130px_minmax(0,1fr)_140px_auto] items-start gap-2 rounded-[10px] border border-border p-2.5">
                <Input value={x.id} onChange={(e) => setField(i, { id: e.target.value.toLowerCase() })} placeholder="field_id" className="font-mono text-[12.5px]" aria-label="Field id" />
                <Input value={x.label} onChange={(e) => setField(i, { label: e.target.value })} placeholder="Label shown to students" aria-label="Field label" />
                <Select value={x.type} onChange={(e) => setField(i, { type: e.target.value as FieldDraft["type"] })} aria-label="Field type">
                  <option value="text">Short text</option>
                  <option value="long">Paragraph</option>
                  <option value="choice">Choice</option>
                  <option value="number">Number</option>
                  <option value="date">Date</option>
                </Select>
                <IconButton icon={Trash2} label="Remove field" onClick={() => setFields(fields.filter((_, j) => j !== i))} />
                {x.type === "choice" && <Textarea className="col-span-3 min-h-16 text-[13px]" value={x.optionsText} onChange={(e) => setField(i, { optionsText: e.target.value })} placeholder={"One option per line"} />}
                <div className="col-span-4"><Checkbox checked={x.required} onChange={(v) => setField(i, { required: v })} label="Required" /></div>
              </div>
            ))}
            {!idsOk && <p className="text-xs text-danger">Field ids must be unique and use a–z, 0–9 and _ only.</p>}
            <Button size="sm" className="w-fit" icon={Plus} disabled={fields.length >= 20} onClick={() => setFields([...fields, { id: `field_${fields.length + 1}`, label: "", type: "text", required: true, optionsText: "" }])}>
              Add field
            </Button>
          </div>
        </div>

        <div>
          <div className="mb-2 text-[13px] font-semibold">Approval chain</div>
          <ol className="flex flex-col gap-2">
            {chain.map((s, i) => (
              <li key={i} className="flex items-center gap-2">
                <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-brand/10 text-[12px] font-semibold text-brand-text">{i + 1}</span>
                <Select className="w-56" value={s.role} onChange={(e) => setChain(chain.map((x, j) => (j === i ? { ...x, role: e.target.value as Role } : x)))}>
                  {ROLES.filter((r) => r !== "student").map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
                </Select>
                <Select className="w-56" value={s.scope} onChange={(e) => setChain(chain.map((x, j) => (j === i ? { ...x, scope: e.target.value as Step["scope"] } : x)))}>
                  <option value="own_department">of the student’s department</option>
                  <option value="institute">anyone, institute-wide</option>
                </Select>
                <IconButton icon={ArrowUp} label="Move up" disabled={i === 0} onClick={() => moveStep(i, -1)} />
                <IconButton icon={ArrowDown} label="Move down" disabled={i === chain.length - 1} onClick={() => moveStep(i, 1)} />
                <IconButton icon={Trash2} label="Remove step" disabled={chain.length === 1} onClick={() => setChain(chain.filter((_, j) => j !== i))} />
              </li>
            ))}
          </ol>
          <Button size="sm" className="mt-2" icon={Plus} disabled={chain.length >= 5} onClick={() => setChain([...chain, { role: "super_admin", scope: "institute" }])}>
            Add step
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
