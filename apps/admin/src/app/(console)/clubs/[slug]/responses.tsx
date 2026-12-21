"use client";

import { api, type FormResponseView, type RecruitmentFormView } from "@nav/contracts";
import { Download, Inbox } from "lucide-react";
import { useState } from "react";
import { downloadCsv } from "@/components/csv-import";
import { DataTable, type Column } from "@/components/data-table";
import { Drawer } from "@/components/overlay";
import { Button, EmptyState, Segmented, Select, StatusPill, UserCell } from "@/components/ui";
import { fmtDate, fmtDateTime } from "@/lib/format";
import { useApi, useApiMutation } from "@/lib/query";

type Status = FormResponseView["status"];
const STATUSES: Status[] = ["submitted", "shortlisted", "selected", "rejected"];

export function ResponsesPanel({ form, canManage }: { form: RecruitmentFormView; canManage: boolean }) {
  const q = useApi(api.forms.responses, { id: form.id });
  const [filter, setFilter] = useState<Status | "all">("all");
  const [open, setOpen] = useState<FormResponseView | null>(null);
  const setStatus = useApiMutation(api.forms.setStatus, {
    invalidate: [api.forms.responses, api.clubs.members, api.clubs.get],
    success: "Status updated",
  });
  const rows = q.data?.filter((r) => filter === "all" || r.status === filter);
  const count = (s: Status) => q.data?.filter((r) => r.status === s).length;
  const answer = (r: FormResponseView, qid: string) => {
    const a = r.answers[qid];
    return Array.isArray(a) ? a.join(", ") : (a ?? "");
  };

  const statusCell = (r: FormResponseView) =>
    canManage ? (
      <Select
        className="h-8 w-36"
        value={r.status}
        onClick={(e) => e.stopPropagation()}
        disabled={setStatus.isPending && setStatus.variables?.id === r.id}
        onChange={(e) => setStatus.mutate({ id: r.id, status: e.target.value as Status })}
        aria-label={`Status for ${r.user.name}`}
      >
        {STATUSES.map((s) => (
          <option key={s} value={s}>
            {s === "selected" ? "Selected (adds to club)" : s[0]!.toUpperCase() + s.slice(1)}
          </option>
        ))}
      </Select>
    ) : (
      <StatusPill status={r.status} />
    );

  const preview = form.questions.slice(0, 2);
  const cols: Column<FormResponseView>[] = [
    { key: "user", header: "Applicant", cell: (r) => <UserCell name={r.user.name} sub={r.user.rollNo ?? r.user.email} url={r.user.avatarUrl} />, sort: (r) => r.user.name },
    ...preview.map((pq) => ({
      key: pq.id,
      header: pq.label.length > 32 ? `${pq.label.slice(0, 30)}…` : pq.label,
      cell: (r: FormResponseView) => <span className="line-clamp-2 max-w-xs text-[12.5px]">{answer(r, pq.id) || <span className="text-muted">—</span>}</span>,
    })),
    { key: "at", header: "Submitted", cell: (r) => <span className="text-muted">{fmtDate(r.submittedAt)}</span>, sort: (r) => r.submittedAt },
    { key: "status", header: "Status", cell: statusCell, sort: (r) => STATUSES.indexOf(r.status) },
  ];

  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <div className="mr-2">
          <div className="text-sm font-semibold">{form.title}</div>
          <div className="text-xs text-muted">
            {form.isOpen ? "Open" : "Closed"} · closes {fmtDateTime(form.closesAt)}
          </div>
        </div>
        <Segmented
          size="sm"
          value={filter}
          onChange={setFilter}
          options={[{ value: "all" as const, label: "All", count: q.data?.length }, ...STATUSES.map((s) => ({ value: s, label: s[0]!.toUpperCase() + s.slice(1), count: count(s) }))]}
        />
        <span className="flex-1" />
        <Button
          size="sm"
          icon={Download}
          disabled={!q.data?.length}
          onClick={() =>
            downloadCsv(
              `${form.title.replace(/[^\w]+/g, "-").toLowerCase()}-responses.csv`,
              (q.data ?? []).map((r) => ({
                name: r.user.name,
                roll_no: r.user.rollNo ?? "",
                email: r.user.email,
                status: r.status,
                submitted_at: r.submittedAt,
                ...Object.fromEntries(form.questions.map((fq) => [fq.label, answer(r, fq.id)])),
              })),
            )
          }
        >
          Export CSV
        </Button>
      </div>
      <DataTable
        rows={rows}
        columns={cols}
        rowKey={(r) => r.id}
        loading={q.isPending}
        error={q.error}
        onRetry={() => void q.refetch()}
        onRowClick={setOpen}
        activeKey={open?.id}
        maxHeight={560}
        empty={<EmptyState icon={Inbox} title="No responses yet" body={form.isOpen ? "Share the form link from the club page in the app." : "The form is closed."} compact />}
      />
      <Drawer open={!!open} onClose={() => setOpen(null)} title={open?.user.name ?? ""} sub={open ? `${open.user.rollNo ?? ""} ${open.user.email}` : undefined} width={520}>
        {open && (
          <div className="flex flex-col gap-4">
            <div className="flex items-center gap-2 text-[13px]">
              Status {statusCell(q.data?.find((r) => r.id === open.id) ?? open)}
            </div>
            {form.questions.map((fq) => (
              <div key={fq.id}>
                <div className="text-[12.5px] font-medium text-muted">{fq.label}</div>
                <div className="mt-0.5 text-[13.5px] whitespace-pre-wrap">
                  {fq.type === "url" && answer(open, fq.id) ? (
                    <a className="text-brand-text hover:underline" href={answer(open, fq.id)} target="_blank" rel="noreferrer">
                      {answer(open, fq.id)}
                    </a>
                  ) : (
                    answer(open, fq.id) || <span className="text-muted">No answer</span>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </Drawer>
    </div>
  );
}
