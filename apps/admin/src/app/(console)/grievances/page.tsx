"use client";

import { api, type GrievanceView } from "@nav/contracts";
import { EyeOff, MessageSquareWarning } from "lucide-react";
import { useState } from "react";
import { DataTable, type Column } from "@/components/data-table";
import { Drawer } from "@/components/overlay";
import { Button, EmptyState, Field, InlineError, KeyValue, PageHeader, Pill, Segmented, Select, StatusPill, Textarea, Toolbar } from "@/components/ui";
import { fmtDateTime, fmtRelative, humanize } from "@/lib/format";
import { useApi, useApiMutation } from "@/lib/query";

type Status = GrievanceView["status"];
const STATUSES: Status[] = ["open", "in_review", "responded", "closed"];

export default function GrievancesPage() {
  const [status, setStatus] = useState<Status | "all">("open");
  const list = useApi(api.grievances.list, { status: status === "all" ? undefined : status });
  const [openId, setOpenId] = useState<string | null>(null);
  const open = list.data?.find((g) => g.id === openId) ?? null;

  const cols: Column<GrievanceView>[] = [
    { key: "code", header: "Tracking", cell: (g) => <code className="text-[12px]">{g.trackingCode}</code>, width: 110 },
    {
      key: "subject",
      header: "Subject",
      cell: (g) => (
        <div className="min-w-0">
          <div className="truncate font-medium">{g.subject}</div>
          <div className="max-w-lg truncate text-xs text-muted">{g.body}</div>
        </div>
      ),
    },
    { key: "cat", header: "Category", cell: (g) => <Pill tone={g.category === "harassment" ? "danger" : "neutral"}>{humanize(g.category)}</Pill>, sort: (g) => g.category },
    { key: "dept", header: "Dept", cell: (g) => g.department?.code ?? <span className="text-muted">—</span> },
    {
      key: "from",
      header: "From",
      cell: (g) =>
        g.isAnonymous || !g.author ? (
          <span className="inline-flex items-center gap-1 text-muted">
            <EyeOff className="size-3.5" /> Anonymous
          </span>
        ) : (
          g.author.name
        ),
    },
    { key: "age", header: "Filed", cell: (g) => <span className="whitespace-nowrap text-muted">{fmtRelative(g.createdAt)}</span>, sort: (g) => g.createdAt },
    { key: "status", header: "Status", cell: (g) => <StatusPill status={g.status} /> },
  ];

  return (
    <>
      <PageHeader title="Grievances" description="Confidential grievances. Anonymous filers track progress with their code; your response is the only thing they see." />
      <Toolbar>
        <Segmented size="sm" value={status} onChange={setStatus} options={[...STATUSES.map((s) => ({ value: s, label: humanize(s) })), { value: "all" as const, label: "All" }]} />
      </Toolbar>
      <DataTable
        rows={list.data}
        columns={cols}
        rowKey={(g) => g.id}
        loading={list.isPending}
        error={list.error}
        onRetry={() => void list.refetch()}
        onRowClick={(g) => setOpenId(g.id)}
        activeKey={openId}
        empty={<EmptyState icon={MessageSquareWarning} title={status === "open" ? "No open grievances" : "Nothing here"} compact />}
      />
      <Drawer open={!!open} onClose={() => setOpenId(null)} title={open?.subject ?? ""} sub={open ? `${open.trackingCode} · filed ${fmtDateTime(open.createdAt)}` : undefined} width={560}>
        {open && <Respond key={open.id + open.status} g={open} />}
      </Drawer>
    </>
  );
}

function Respond({ g }: { g: GrievanceView }) {
  const [response, setResponse] = useState(g.response ?? "");
  const [status, setStatus] = useState<Status>(g.status === "open" ? "responded" : g.status);
  const respond = useApiMutation(api.grievances.respond, { invalidate: [api.grievances.list, api.admin.stats], success: "Response saved. The filer can see it with their tracking code." });
  return (
    <div className="flex flex-col gap-5">
      <KeyValue
        items={[
          ["Status", <StatusPill key="s" status={g.status} />],
          ["Category", humanize(g.category)],
          ["Department", g.department?.code ?? "—"],
          ["Filed by", g.isAnonymous || !g.author ? "Anonymous" : `${g.author.name}${g.author.subtitle ? ` · ${g.author.subtitle}` : ""}`],
        ]}
      />
      <p className="rounded-[10px] bg-bg p-3 text-[13.5px] leading-relaxed whitespace-pre-wrap">{g.body}</p>
      {g.respondedAt && <p className="text-[12.5px] text-muted">Last responded {fmtDateTime(g.respondedAt)}</p>}
      <InlineError error={respond.error} />
      <Field label="Response">
        <Textarea value={response} onChange={(e) => setResponse(e.target.value)} className="min-h-36" maxLength={5000} />
      </Field>
      <div className="flex items-end gap-2">
        <Field label="Set status to" className="w-48">
          <Select value={status} onChange={(e) => setStatus(e.target.value as Status)}>
            {STATUSES.map((s) => <option key={s} value={s}>{humanize(s)}</option>)}
          </Select>
        </Field>
        <Button variant="primary" pending={respond.isPending} disabled={status === "responded" && !response.trim()} onClick={() => respond.mutate({ id: g.id, response: response.trim() || undefined, status })}>
          Save
        </Button>
      </div>
    </div>
  );
}
