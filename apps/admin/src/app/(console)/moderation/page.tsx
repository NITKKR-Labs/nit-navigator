"use client";

import { api, type ReportView } from "@nav/contracts";
import { Flag, RefreshCcw, Trash2, X } from "lucide-react";
import { useState } from "react";
import { ConfirmButton, Dialog } from "@/components/overlay";
import { Button, Card, EmptyState, Field, InlineError, PageHeader, Pill, QueryState, Segmented, StatusPill, Textarea, Toolbar, UserCell } from "@/components/ui";
import { fmtDateTime, fmtRelative, humanize } from "@/lib/format";
import { useApi, useApiMutation } from "@/lib/query";

export default function ModerationPage() {
  const [status, setStatus] = useState<"open" | "actioned" | "dismissed">("open");
  const list = useApi(api.reports.list, { status });
  const [resolving, setResolving] = useState<{ report: ReportView; action: "dismiss" | "remove_content" } | null>(null);
  const sync = useApiMutation(api.admin.syncChannels, { success: (r) => `Synced ${r.channels} channels and ${r.memberships} memberships` });

  return (
    <>
      <PageHeader
        title="Moderation"
        description="Reports from the community: messages, marketplace listings, people and interview experiences."
        actions={
          <ConfirmButton
            variant="secondary"
            icon={RefreshCcw}
            pending={sync.isPending}
            message="Rebuild class, batch, department and club channels from the current org data and memberships? Safe to run any time."
            confirmLabel="Sync now"
            onConfirm={() => sync.mutate({})}
          >
            Sync derived channels
          </ConfirmButton>
        }
      />
      <Toolbar>
        <Segmented value={status} onChange={setStatus} options={[{ value: "open", label: "Open", count: status === "open" ? list.data?.length : undefined }, { value: "actioned", label: "Content removed" }, { value: "dismissed", label: "Dismissed" }]} />
      </Toolbar>
      <QueryState query={list}>
        {(items) =>
          items.length === 0 ? (
            <Card>
              <EmptyState icon={Flag} title={status === "open" ? "No open reports" : "Nothing here"} body={status === "open" ? "Reported content shows up here for review." : undefined} />
            </Card>
          ) : (
            <div className="flex flex-col gap-2.5">
              {items.map((r) => (
                <Card key={r.id} className="p-4">
                  <div className="flex flex-wrap items-start gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="mb-1.5 flex flex-wrap items-center gap-2">
                        <Pill tone="danger">{humanize(r.targetType)}</Pill>
                        <span className="text-[13px] font-medium">{r.reason}</span>
                      </div>
                      {r.targetPreview ? (
                        <blockquote className="rounded-[8px] border-l-[3px] border-accent bg-bg px-3 py-2 text-[13px] whitespace-pre-wrap">{r.targetPreview}</blockquote>
                      ) : (
                        <p className="text-[12.5px] text-muted">
                          Content unavailable (it may already be deleted). Target id <code>{r.targetId}</code>
                        </p>
                      )}
                      <div className="mt-2 flex items-center gap-2 text-[12px] text-muted">
                        <UserCell name={r.reporter.name} url={r.reporter.avatarUrl} />
                        <span>reported {fmtRelative(r.createdAt)}</span>
                      </div>
                      {r.resolution && <p className="mt-2 text-[12.5px] text-muted">Resolution: {r.resolution}</p>}
                    </div>
                    {r.status === "open" ? (
                      <div className="flex gap-2">
                        <Button icon={X} onClick={() => setResolving({ report: r, action: "dismiss" })}>
                          Dismiss
                        </Button>
                        <Button variant="danger" icon={Trash2} onClick={() => setResolving({ report: r, action: "remove_content" })}>
                          Remove content
                        </Button>
                      </div>
                    ) : (
                      <div className="text-right">
                        <StatusPill status={r.status} />
                        <div className="mt-1 text-[11.5px] text-muted">{fmtDateTime(r.createdAt)}</div>
                      </div>
                    )}
                  </div>
                </Card>
              ))}
            </div>
          )
        }
      </QueryState>
      <ResolveDialog state={resolving} onClose={() => setResolving(null)} />
    </>
  );
}

function ResolveDialog({ state, onClose }: { state: { report: ReportView; action: "dismiss" | "remove_content" } | null; onClose: () => void }) {
  const [note, setNote] = useState("");
  const resolve = useApiMutation(api.reports.resolve, {
    invalidate: [api.reports.list, api.admin.stats],
    success: (_) => (state?.action === "remove_content" ? "Content removed" : "Report dismissed"),
    silent: true,
    onSuccess: () => {
      setNote("");
      onClose();
    },
  });
  if (!state) return null;
  const remove = state.action === "remove_content";
  return (
    <Dialog
      open
      onClose={onClose}
      size="sm"
      title={remove ? "Remove this content?" : "Dismiss this report?"}
      description={remove ? `The ${humanize(state.report.targetType).toLowerCase()} is hidden from everyone. The author is notified.` : "The content stays up. The reporter isn’t told who reviewed it."}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button variant={remove ? "danger" : "primary"} pending={resolve.isPending} onClick={() => resolve.mutate({ id: state.report.id, action: state.action, resolution: note.trim() || null })}>
            {remove ? "Remove content" : "Dismiss report"}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <InlineError error={resolve.error} />
        <Field label="Note" hint="Kept in the audit log.">
          <Textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} className="min-h-20" />
        </Field>
      </div>
    </Dialog>
  );
}
