"use client";

import { api, type CompanyView, type DriveView } from "@nav/contracts";
import { Plus } from "lucide-react";
import { useState } from "react";
import { FileUploader, type UploadedFile } from "@/components/file-upload";
import { Dialog } from "@/components/overlay";
import { ChipMultiSelect } from "@/components/pickers";
import { Button, Field, InlineError, Input, Select, Textarea } from "@/components/ui";
import { DRIVE_KINDS, DRIVE_KIND_LABEL, DRIVE_STATUSES } from "@/lib/constants";
import { fromLocalInput, humanize, toLocalInput } from "@/lib/format";
import { useOrg } from "@/lib/org";
import { useApi, useApiMutation } from "@/lib/query";
import { CompanyDialog } from "./companies/company-dialog";

export type RulesDraft = {
  minCgpa: string;
  maxActiveBacklogs: string;
  departmentIds: string[];
  programIds: string[];
  graduationYears: number[];
  blockIfOfferAboveLpa: string;
};

export function rulesFromDrive(d?: DriveView | null): RulesDraft {
  const r = d?.rules;
  return {
    minCgpa: r?.minCgpa != null ? String(r.minCgpa) : "",
    maxActiveBacklogs: r?.maxActiveBacklogs != null ? String(r.maxActiveBacklogs) : "",
    departmentIds: r?.departments.map((x) => x.id) ?? [],
    programIds: r?.programs.map((x) => x.id) ?? [],
    graduationYears: r?.graduationYears ?? [],
    blockIfOfferAboveLpa: r?.blockIfOfferAboveLpa != null ? String(r.blockIfOfferAboveLpa) : "",
  };
}

export function rulesPayload(r: RulesDraft) {
  return {
    minCgpa: r.minCgpa === "" ? null : Number(r.minCgpa),
    maxActiveBacklogs: r.maxActiveBacklogs === "" ? null : Number(r.maxActiveBacklogs),
    departmentIds: r.departmentIds,
    programIds: r.programIds,
    graduationYears: r.graduationYears,
    blockIfOfferAboveLpa: r.blockIfOfferAboveLpa === "" ? null : Number(r.blockIfOfferAboveLpa),
  };
}

/** Eligibility rules editor: CGPA, backlogs, branches, programmes, graduation years, offer cap. */
export function RulesEditor({ value, onChange }: { value: RulesDraft; onChange: (r: RulesDraft) => void }) {
  const { org } = useOrg();
  const thisYear = new Date().getFullYear();
  const years = [...new Set([...(org?.graduationYears ?? []), thisYear, thisYear + 1, thisYear + 2])].filter((y) => y >= thisYear - 1).sort();
  const programs = org?.programs.filter((p) => value.departmentIds.length === 0 || value.departmentIds.includes(p.departmentId)) ?? [];
  return (
    <div className="grid grid-cols-3 gap-3">
      <Field label="Minimum CGPA"><Input type="number" min={0} max={10} step={0.01} value={value.minCgpa} onChange={(e) => onChange({ ...value, minCgpa: e.target.value })} placeholder="No cut-off" /></Field>
      <Field label="Max active backlogs"><Input type="number" min={0} value={value.maxActiveBacklogs} onChange={(e) => onChange({ ...value, maxActiveBacklogs: e.target.value })} placeholder="No limit" /></Field>
      <Field label="Block if offer above (LPA)" hint="Two-offer policy"><Input type="number" min={0} step={0.5} value={value.blockIfOfferAboveLpa} onChange={(e) => onChange({ ...value, blockIfOfferAboveLpa: e.target.value })} placeholder="Don’t block" /></Field>
      <Field label="Departments" className="col-span-3" hint="None selected means every department.">
        <ChipMultiSelect options={org?.departments.map((d) => ({ value: d.id, label: d.code })) ?? []} value={value.departmentIds} onChange={(v) => onChange({ ...value, departmentIds: v, programIds: value.programIds.filter((p) => programs.some((x) => x.id === p)) })} empty="Loading departments…" />
      </Field>
      <Field label="Programmes" className="col-span-3" hint="None selected means every programme in the chosen departments.">
        <ChipMultiSelect options={programs.map((p) => ({ value: p.id, label: p.label }))} value={value.programIds} onChange={(v) => onChange({ ...value, programIds: v })} />
      </Field>
      <Field label="Graduation years" className="col-span-3" hint="None selected means any batch.">
        <ChipMultiSelect options={years.map((y) => ({ value: y, label: String(y) }))} value={value.graduationYears} onChange={(v) => onChange({ ...value, graduationYears: v })} />
      </Field>
    </div>
  );
}

type F = {
  companyId: string;
  title: string;
  kind: (typeof DRIVE_KINDS)[number];
  description: string;
  ctcLpa: string;
  stipendMonthly: string;
  location: string;
  status: (typeof DRIVE_STATUSES)[number];
  applyBy: string;
  jd: UploadedFile[];
};

export function DriveFormDialog({ drive, open, onClose, onSaved }: { drive?: DriveView | null; open: boolean; onClose: () => void; onSaved?: (d: DriveView) => void }) {
  return open ? <DriveForm key={drive?.id ?? "new"} drive={drive} onClose={onClose} onSaved={onSaved} /> : null;
}

function DriveForm({ drive, onClose, onSaved }: { drive?: DriveView | null; onClose: () => void; onSaved?: (d: DriveView) => void }) {
  const companies = useApi(api.placement.companies, {});
  const [newCompany, setNewCompany] = useState(false);
  const [f, setF] = useState<F>({
    companyId: drive?.company.id ?? "",
    title: drive?.title ?? "",
    kind: drive?.kind ?? "fte",
    description: drive?.description ?? "",
    ctcLpa: drive?.ctcLpa != null ? String(drive.ctcLpa) : "",
    stipendMonthly: drive?.stipendMonthly != null ? String(drive.stipendMonthly) : "",
    location: drive?.location ?? "",
    status: drive?.status ?? "draft",
    applyBy: toLocalInput(drive?.applyBy),
    jd: drive?.jd ? [{ fileId: drive.jd.fileId, name: drive.jd.name }] : [],
  });
  const [rules, setRules] = useState<RulesDraft>(() => rulesFromDrive(drive));
  const opts = {
    invalidate: [api.placement.drives, api.placement.drive],
    silent: true,
    onSuccess: (d: DriveView) => {
      onClose();
      onSaved?.(d);
    },
  };
  const create = useApiMutation(api.placement.createDrive, { ...opts, success: "Drive created" });
  const update = useApiMutation(api.placement.updateDrive, { ...opts, success: "Drive saved" });
  const applyBy = fromLocalInput(f.applyBy);
  const valid = f.companyId && f.title.trim() && applyBy;

  const submit = () => {
    if (!applyBy) return;
    const body = {
      companyId: f.companyId,
      title: f.title.trim(),
      kind: f.kind,
      description: f.description,
      ctcLpa: f.ctcLpa === "" ? null : Number(f.ctcLpa),
      stipendMonthly: f.stipendMonthly === "" ? null : Number(f.stipendMonthly),
      location: f.location.trim() || null,
      status: f.status,
      applyBy,
      jdFileId: f.jd[0]?.fileId ?? null,
    };
    if (drive) update.mutate({ id: drive.id, ...body });
    else create.mutate({ ...body, rules: rulesPayload(rules) });
  };

  return (
    <Dialog
      open
      onClose={onClose}
      title={drive ? `Edit ${drive.company.name} · ${drive.title}` : "New placement drive"}
      size="lg"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button variant="primary" pending={create.isPending || update.isPending} disabled={!valid} onClick={submit}>
            {drive ? "Save drive" : "Create drive"}
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-2 gap-3">
        <div className="col-span-2"><InlineError error={create.error ?? update.error} /></div>
        <Field label="Company" className="col-span-2" required>
          <div className="flex gap-2">
            <Select value={f.companyId} onChange={(e) => setF({ ...f, companyId: e.target.value })} disabled={companies.isPending}>
              <option value="">{companies.isPending ? "Loading…" : "Choose company"}</option>
              {companies.data?.map((c: CompanyView) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
            <Button icon={Plus} onClick={() => setNewCompany(true)}>New company</Button>
          </div>
        </Field>
        <Field label="Role / title" className="col-span-2" required><Input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="Software Engineer" /></Field>
        <Field label="Type">
          <Select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value as F["kind"] })}>
            {DRIVE_KINDS.map((k) => <option key={k} value={k}>{DRIVE_KIND_LABEL[k]}</option>)}
          </Select>
        </Field>
        <Field label="Status">
          <Select value={f.status} onChange={(e) => setF({ ...f, status: e.target.value as F["status"] })}>
            {DRIVE_STATUSES.map((s) => <option key={s} value={s}>{humanize(s)}</option>)}
          </Select>
        </Field>
        <Field label="CTC (LPA)"><Input type="number" min={0} step={0.1} value={f.ctcLpa} onChange={(e) => setF({ ...f, ctcLpa: e.target.value })} /></Field>
        <Field label="Stipend (₹/month)"><Input type="number" min={0} value={f.stipendMonthly} onChange={(e) => setF({ ...f, stipendMonthly: e.target.value })} /></Field>
        <Field label="Location"><Input value={f.location} onChange={(e) => setF({ ...f, location: e.target.value })} placeholder="Bengaluru / Remote" /></Field>
        <Field label="Apply by (IST)" required><Input type="datetime-local" value={f.applyBy} onChange={(e) => setF({ ...f, applyBy: e.target.value })} /></Field>
        <Field label="Description" className="col-span-2" hint="Markdown supported"><Textarea value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} className="min-h-28" /></Field>
        <Field label="Job description file" className="col-span-2">
          <FileUploader value={f.jd} onChange={(jd) => setF({ ...f, jd })} purpose="jd" multiple={false} accept=".pdf,.doc,.docx" label="Upload JD" />
        </Field>
        {!drive && (
          <div className="col-span-2 rounded-[10px] border border-border p-3">
            <div className="mb-2 text-[13px] font-medium">Eligibility</div>
            <RulesEditor value={rules} onChange={setRules} />
          </div>
        )}
      </div>
      <CompanyDialog open={newCompany} onClose={() => setNewCompany(false)} onCreated={(c) => setF((x) => ({ ...x, companyId: c.id }))} />
    </Dialog>
  );
}
