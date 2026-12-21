"use client";

import { api, type RequestView } from "@nav/contracts";
import { ROLE_LABELS } from "@nav/core";
import clsx from "clsx";
import { Check, CheckCircle2, Circle, ClipboardList, ExternalLink, X, XCircle } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { DataTable, type Column } from "@/components/data-table";
import { Drawer } from "@/components/overlay";
import { SearchInput } from "@/components/pickers";
import { Button, Copyable, EmptyState, Field, InlineError, KeyValue, PageHeader, Pill, QueryState, Segmented, StatusPill, Textarea, Toolbar, UserCell } from "@/components/ui";
import { fmtDate, fmtDateTime, fmtRelative } from "@/lib/format";
import { useApi, useApiMutation } from "@/lib/query";

export default function RequestsWrapper() {
  return (
    <Suspense>
      <RequestsPage />
    </Suspense>
  );
}

function RequestsPage() {
  const router = useRouter();
  const params = useSearchParams();
  const openId = params.get("id");
  const [scope, setScope] = useState<"pending" | "all">("pending");
  const [q, setQ] = useState("");
  const list = useApi(api.requests.queue, { includeDecided: scope === "all" ? true : undefined });
  const t = q.trim().toLowerCase();
  const rows = list.data?.filter((r) => (scope === "all" || r.canDecide) && (!t || `${r.type.name} ${r.requester.name} ${r.requester.rollNo ?? ""}`.toLowerCase().includes(t)));
  const setOpen = (id: string | null) => router.replace(id ? `/requests?id=${id}` : "/requests", { scroll: false });

  const cols: Column<RequestView>[] = [
    { key: "type", header: "Request", cell: (r) => <span className="font-medium">{r.type.name}</span>, sort: (r) => r.type.name },
    { key: "who", header: "Requested by", cell: (r) => <UserCell name={r.requester.name} sub={[r.requester.rollNo, r.requester.subtitle].filter(Boolean).join(" · ")} url={r.requester.avatarUrl} />, sort: (r) => r.requester.name },
    {
      key: "step",
      header: "Step",
      cell: (r) => (
        <span className="whitespace-nowrap text-[12.5px]">
          {r.currentStep + 1} / {r.steps.length} <span className="text-muted">· {r.steps[r.currentStep]?.label ?? ""}</span>
        </span>
      ),
    },
    { key: "age", header: "Raised", cell: (r) => <span className="whitespace-nowrap text-muted">{fmtRelative(r.createdAt)}</span>, sort: (r) => r.createdAt },
    {
      key: "status",
      header: "Status",
      cell: (r) => (
        <span className="inline-flex items-center gap-1.5">
          <StatusPill status={r.status} />
          {r.canDecide && <Pill tone="accent">Your turn</Pill>}
        </span>
      ),
    },
  ];

  return (
    <>
      <PageHeader title="Requests" description="Bonafide certificates, NOCs and other student requests waiting at a step you approve. Approved documents are signed and issued automatically." />
      <Toolbar>
        <Segmented value={scope} onChange={setScope} options={[{ value: "pending", label: "Waiting for me" }, { value: "all", label: "Including decided" }]} />
        <SearchInput value={q} onChange={setQ} placeholder="Student or request type" />
      </Toolbar>
      <DataTable
        rows={rows}
        columns={cols}
        rowKey={(r) => r.id}
        loading={list.isPending}
        error={list.error}
        onRetry={() => void list.refetch()}
        onRowClick={(r) => setOpen(r.id)}
        activeKey={openId}
        empty={<EmptyState icon={ClipboardList} title={scope === "pending" ? "Nothing waiting for you" : "No requests yet"} body={scope === "pending" ? "When a student’s request reaches your step, it appears here." : undefined} compact />}
      />
      <RequestDrawer id={openId} onClose={() => setOpen(null)} />
    </>
  );
}

function RequestDrawer({ id, onClose }: { id: string | null; onClose: () => void }) {
  const q = useApi(api.requests.get, id ? { id } : null);
  const types = useApi(api.requests.types, id ? undefined : null, { staleTime: 300_000 });
  const [comment, setComment] = useState("");
  const decide = useApiMutation(api.requests.decide, {
    invalidate: [api.requests.queue, api.requests.get, api.admin.stats],
    success: (r) => (r.status === "rejected" ? "Request rejected. The student has been notified." : r.status === "in_review" ? "Approved. Sent to the next step." : "Approved."),
    onSuccess: () => setComment(""),
  });

  return (
    <Drawer open={!!id} onClose={onClose} title={q.data?.type.name ?? "Request"} sub={q.data ? `${q.data.requester.name}${q.data.requester.rollNo ? ` · ${q.data.requester.rollNo}` : ""}` : undefined} width={560}>
      <QueryState query={q}>
        {(r) => {
          const fields = types.data?.find((t) => t.id === r.type.id)?.fields ?? [];
          const label = (k: string) => fields.find((f) => f.id === k)?.label ?? k.replace(/_/g, " ");
          return (
            <div className="flex flex-col gap-6">
              <div className="flex items-center gap-2">
                <StatusPill status={r.status} />
                <span className="text-[13px] text-muted">Raised {fmtDateTime(r.createdAt)}</span>
              </div>
              <section>
                <h3 className="mb-2 text-[13px] font-semibold">What they asked for</h3>
                {Object.keys(r.data).length === 0 ? (
                  <p className="text-[13px] text-muted">No form fields.</p>
                ) : (
                  <KeyValue items={Object.entries(r.data).map(([k, v]) => [label(k), typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? fmtDate(v) : String(v)])} />
                )}
              </section>
              <section>
                <h3 className="mb-2 text-[13px] font-semibold">Approval chain</h3>
                <ol className="relative flex flex-col gap-0">
                  {r.steps.map((s, i) => {
                    const current = i === r.currentStep && (r.status === "submitted" || r.status === "in_review");
                    return (
                      <li key={s.index} className="relative flex gap-3 pb-4 last:pb-0">
                        {i < r.steps.length - 1 && <span className="absolute top-6 bottom-0 left-[9px] w-px bg-border" />}
                        <span className="relative z-[1] mt-0.5 bg-surface">
                          {s.decision === "approved" ? (
                            <CheckCircle2 className="size-5 text-success" />
                          ) : s.decision === "rejected" ? (
                            <XCircle className="size-5 text-danger" />
                          ) : (
                            <Circle className={clsx("size-5", current ? "text-accent" : "text-border")} strokeWidth={current ? 3 : 2} />
                          )}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="text-[13px] font-medium">
                            {s.label} <span className="font-normal text-muted">· {ROLE_LABELS[s.role]}</span>
                          </div>
                          {s.decision ? (
                            <div className="text-[12.5px] text-muted">
                              {s.decision === "approved" ? "Approved" : "Rejected"} by {s.decidedBy?.name ?? "—"} · {fmtDateTime(s.decidedAt)}
                            </div>
                          ) : current ? (
                            <div className="text-[12.5px] text-[#9a5b00] dark:text-accent">Waiting {r.canDecide ? "for you" : "for this step"}</div>
                          ) : (
                            <div className="text-[12.5px] text-muted">Not reached yet</div>
                          )}
                          {s.comment && <p className="mt-1 rounded-[8px] bg-bg px-2.5 py-1.5 text-[13px]">“{s.comment}”</p>}
                        </div>
                      </li>
                    );
                  })}
                </ol>
              </section>
              {r.document && (
                <section className="rounded-[10px] border border-success/30 bg-success/[0.05] p-3">
                  <div className="text-[13px] font-medium">{r.document.title} issued</div>
                  <div className="mt-1 flex items-center gap-2 text-xs">
                    <Copyable text={r.document.verifyUrl} />
                    <a href={r.document.verifyUrl} target="_blank" rel="noreferrer" className="text-brand-text">
                      <ExternalLink className="size-3.5" />
                    </a>
                  </div>
                </section>
              )}
              {r.canDecide && (
                <section className="rounded-[10px] border border-border p-3">
                  <InlineError error={decide.error} />
                  <Field label="Comment" hint="Shown to the student. Required when rejecting.">
                    <Textarea value={comment} onChange={(e) => setComment(e.target.value)} className="min-h-20" maxLength={1000} />
                  </Field>
                  <div className="mt-3 flex gap-2">
                    <Button
                      variant="primary"
                      icon={Check}
                      pending={decide.isPending && decide.variables?.decision === "approved"}
                      disabled={decide.isPending}
                      onClick={() => decide.mutate({ id: r.id, decision: "approved", comment: comment.trim() || null })}
                    >
                      Approve
                    </Button>
                    <Button
                      variant="danger"
                      icon={X}
                      pending={decide.isPending && decide.variables?.decision === "rejected"}
                      disabled={decide.isPending || !comment.trim()}
                      title={!comment.trim() ? "Add a comment explaining why" : undefined}
                      onClick={() => decide.mutate({ id: r.id, decision: "rejected", comment: comment.trim() })}
                    >
                      Reject
                    </Button>
                  </div>
                </section>
              )}
            </div>
          );
        }}
      </QueryState>
    </Drawer>
  );
}
