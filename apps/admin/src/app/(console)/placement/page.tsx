"use client";

import { api, type DriveView, type PlacementStats } from "@nav/contracts";
import { Briefcase, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { DataTable, type Column } from "@/components/data-table";
import { SearchInput } from "@/components/pickers";
import { Avatar, Button, Card, CardHeader, EmptyState, ErrorState, LoadingBlock, PageHeader, Pill, Segmented, Select, StatusPill, Toolbar } from "@/components/ui";
import { DRIVE_KINDS, DRIVE_KIND_LABEL, DRIVE_STATUSES } from "@/lib/constants";
import { fmtDateTime, fmtInr, fmtLpa, fmtNumber, humanize } from "@/lib/format";
import { useApi } from "@/lib/query";
import { DriveFormDialog } from "./drive-form";

export default function PlacementPage() {
  const router = useRouter();
  const [status, setStatus] = useState<(typeof DRIVE_STATUSES)[number] | "all">("all");
  const [kind, setKind] = useState<(typeof DRIVE_KINDS)[number] | "">("");
  const [q, setQ] = useState("");
  const [creating, setCreating] = useState(false);
  const drives = useApi(api.placement.drives, { status: status === "all" ? undefined : status, kind: kind || undefined });
  const stats = useApi(api.placement.stats, {});
  const t = q.trim().toLowerCase();
  const rows = drives.data?.filter((d) => !t || `${d.company.name} ${d.title}`.toLowerCase().includes(t));

  const cols: Column<DriveView>[] = [
    {
      key: "company",
      header: "Drive",
      cell: (d) => (
        <div className="flex items-center gap-2.5">
          <Avatar name={d.company.name} url={d.company.logoUrl} size={30} />
          <div className="min-w-0">
            <div className="truncate font-medium">{d.company.name}</div>
            <div className="truncate text-xs text-muted">{d.title}</div>
          </div>
        </div>
      ),
      sort: (d) => d.company.name,
    },
    { key: "kind", header: "Type", cell: (d) => <Pill>{DRIVE_KIND_LABEL[d.kind]}</Pill>, sort: (d) => d.kind },
    {
      key: "pay",
      header: "CTC / stipend",
      cell: (d) => (
        <div className="text-[12.5px] tabular-nums">
          {d.ctcLpa != null && <div>{fmtLpa(d.ctcLpa)}</div>}
          {d.stipendMonthly != null && <div className="text-muted">{fmtInr(d.stipendMonthly)}/mo</div>}
          {d.ctcLpa == null && d.stipendMonthly == null && <span className="text-muted">—</span>}
        </div>
      ),
      sort: (d) => d.ctcLpa ?? (d.stipendMonthly ?? 0) / 100000,
    },
    {
      key: "elig",
      header: "Eligibility",
      cell: (d) => (
        <span className="text-[12.5px] text-muted">
          {d.rules
            ? [d.rules.minCgpa != null ? `CGPA ≥ ${d.rules.minCgpa}` : null, d.rules.departments.length ? d.rules.departments.map((x) => x.code).join("/") : null, d.rules.graduationYears.length ? d.rules.graduationYears.join(", ") : null]
                .filter(Boolean)
                .join(" · ") || "Open to all"
            : "Open to all"}
        </span>
      ),
    },
    { key: "apply", header: "Apply by", cell: (d) => <span className="whitespace-nowrap">{fmtDateTime(d.applyBy)}</span>, sort: (d) => d.applyBy },
    { key: "apps", header: "Applicants", cell: (d) => d.applicantCount, sort: (d) => d.applicantCount, align: "right" },
    { key: "status", header: "Status", cell: (d) => <StatusPill status={d.status} />, sort: (d) => DRIVE_STATUSES.indexOf(d.status) },
  ];

  const counts = (s: string) => (status === "all" ? drives.data?.filter((d) => d.status === s).length : undefined);

  return (
    <>
      <PageHeader
        title="Placement drives"
        description="Internship and full-time drives. Eligibility rules decide who can apply; applicant status changes notify students."
        actions={
          <Button variant="primary" icon={Plus} onClick={() => setCreating(true)}>
            New drive
          </Button>
        }
      />
      <StatsPanel q={stats} />
      <Toolbar>
        <Segmented
          size="sm"
          value={status}
          onChange={setStatus}
          options={[{ value: "all" as const, label: "All", count: status === "all" ? drives.data?.length : undefined }, ...DRIVE_STATUSES.map((s) => ({ value: s, label: humanize(s), count: counts(s) }))]}
        />
        <Select className="w-40" value={kind} onChange={(e) => setKind(e.target.value as typeof kind)} aria-label="Type">
          <option value="">All types</option>
          {DRIVE_KINDS.map((k) => <option key={k} value={k}>{DRIVE_KIND_LABEL[k]}</option>)}
        </Select>
        <SearchInput value={q} onChange={setQ} placeholder="Company or role" />
      </Toolbar>
      <DataTable
        rows={rows}
        columns={cols}
        rowKey={(d) => d.id}
        loading={drives.isPending}
        error={drives.error}
        onRetry={() => void drives.refetch()}
        onRowClick={(d) => router.push(`/placement/${d.id}`)}
        empty={<EmptyState icon={Briefcase} title="No drives here" body="Create a drive as a draft, set eligibility, then open it for applications." compact action={<Button variant="primary" icon={Plus} onClick={() => setCreating(true)}>New drive</Button>} />}
      />
      <DriveFormDialog open={creating} onClose={() => setCreating(false)} onSaved={(d) => router.push(`/placement/${d.id}`)} />
    </>
  );
}

function StatsPanel({ q }: { q: { data?: PlacementStats; isPending: boolean; isError: boolean; error: unknown; refetch: () => unknown } }) {
  if (q.isPending) return <Card className="mb-5"><LoadingBlock className="py-6" /></Card>;
  if (q.isError) return <Card className="mb-5"><ErrorState error={q.error} onRetry={() => void q.refetch()} compact /></Card>;
  const s = q.data!;
  const maxOffers = Math.max(1, ...s.byDepartment.map((d) => d.offers));
  return (
    <Card className="mb-5">
      <CardHeader title={`Season ${s.season}`} />
      <div className="grid gap-px bg-border sm:grid-cols-[repeat(5,minmax(0,1fr))]">
        {[
          ["Drives", fmtNumber(s.drives)],
          ["Offers", fmtNumber(s.offers)],
          ["Students placed", fmtNumber(s.studentsPlaced)],
          ["Highest CTC", fmtLpa(s.highestCtc)],
          ["Median CTC", fmtLpa(s.medianCtc)],
        ].map(([l, v]) => (
          <div key={l} className="bg-surface px-4 py-3">
            <div className="text-[12px] text-muted">{l}</div>
            <div className="text-xl font-semibold tabular-nums">{v}</div>
          </div>
        ))}
      </div>
      {s.byDepartment.length > 0 && (
        <div className="border-t border-border px-4 py-3">
          <div className="mb-2 text-[12px] text-muted">Offers by department</div>
          <div className="flex flex-col gap-1.5">
            {[...s.byDepartment].sort((a, b) => b.offers - a.offers).map((d) => (
              <div key={d.code} className="grid grid-cols-[56px_minmax(0,1fr)_120px] items-center gap-3 text-[12.5px]">
                <span className="font-medium">{d.code}</span>
                <div className="h-2 rounded-full bg-fg/[0.06]">
                  <div className="h-2 rounded-full bg-brand" style={{ width: `${(d.offers / maxOffers) * 100}%` }} />
                </div>
                <span className="text-muted tabular-nums">
                  <b className="text-fg">{d.offers}</b> · median {d.medianCtc != null ? `${fmtNumber(d.medianCtc, 1)} L` : "—"}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </Card>
  );
}
