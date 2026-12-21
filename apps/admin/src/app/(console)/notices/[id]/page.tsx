"use client";

import { api } from "@nav/contracts";
import { BadgeCheck, Ban, ChevronLeft, Download, ExternalLink, Paperclip, ShieldAlert } from "lucide-react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { QRCodeSVG } from "qrcode.react";
import { Suspense } from "react";
import ReactMarkdown from "react-markdown";
import { ConfirmButton } from "@/components/overlay";
import { Button, Card, CardHeader, Copyable, KeyValue, PageHeader, Pill, QueryState, StatusPill } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { fmtDateTime, humanize } from "@/lib/format";
import { errorMessage, useApiMutation } from "@/lib/query";
import { useApi } from "@/lib/query";
import { useToast } from "@/components/toast";

export default function NoticeDetailWrapper() {
  return (
    <Suspense>
      <NoticeDetail />
    </Suspense>
  );
}

function NoticeDetail() {
  const { id } = useParams<{ id: string }>();
  const justPublished = useSearchParams().get("published") === "1";
  const q = useApi(api.notices.get, { id });
  const verification = useApi(api.verify.notice, { id });
  const { client, me } = useAuth();
  const toast = useToast();
  const withdraw = useApiMutation(api.notices.withdraw, { invalidate: [api.notices.get, api.notices.list, api.verify.notice], success: "Notice withdrawn" });

  const openFile = async (fileId: string) => {
    try {
      const { url } = await client.call(api.files.url, { id: fileId });
      window.open(url, "_blank", "noopener");
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  return (
    <QueryState query={q}>
      {(n) => (
        <>
          <PageHeader
            back={
              <Link href="/notices" className="inline-flex items-center gap-1 text-muted hover:text-fg">
                <ChevronLeft className="size-4" /> Notices
              </Link>
            }
            title={n.title}
            description={`${n.issuer.label} · ${fmtDateTime(n.publishedAt)} · by ${n.author.name}`}
            actions={
              !n.withdrawnAt &&
              (n.author.id === me?.id || me?.roles.some((r) => r.role === "super_admin")) && (
                <ConfirmButton
                  icon={Ban}
                  message="Withdraw this notice? It disappears from feeds, and verifying it will show it was withdrawn."
                  confirmLabel="Withdraw"
                  pending={withdraw.isPending}
                  onConfirm={() => withdraw.mutate({ id: n.id })}
                >
                  Withdraw
                </ConfirmButton>
              )
            }
          />
          {justPublished && !n.withdrawnAt && (
            <div className="mb-4 flex items-center gap-2 rounded-[10px] border border-success/30 bg-success/[0.06] px-4 py-3 text-[13px]">
              <BadgeCheck className="size-5 text-success" />
              <span>
                <b>Published and signed.</b> It’s on its way to {n.audiences.length ? n.audiences.map((a) => a.label).join(", ") : "everyone"}. Share the QR below so anyone can verify the printed copy.
              </span>
            </div>
          )}
          {n.withdrawnAt && (
            <div className="mb-4 flex items-center gap-2 rounded-[10px] border border-danger/30 bg-danger/[0.05] px-4 py-3 text-[13px] text-danger">
              <Ban className="size-4" /> Withdrawn {fmtDateTime(n.withdrawnAt)}. Students no longer see it in their feed.
            </div>
          )}
          <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
            <Card className="p-5">
              <div className="mb-4 flex flex-wrap gap-1.5">
                <Pill tone={n.category === "urgent" ? "danger" : "neutral"}>{humanize(n.category)}</Pill>
                {n.pinned && <Pill tone="accent">Pinned</Pill>}
                {n.isPublic && <Pill tone="brand">Public</Pill>}
                {n.expiresAt && <Pill>Expires {fmtDateTime(n.expiresAt)}</Pill>}
              </div>
              <div className="prose-nav max-w-3xl text-[14px]">
                <ReactMarkdown>{n.body}</ReactMarkdown>
              </div>
              {n.attachments.length > 0 && (
                <div className="mt-6 border-t border-border pt-4">
                  <div className="mb-2 text-[13px] font-medium">Attachments</div>
                  <div className="flex flex-wrap gap-2">
                    {n.attachments.map((a) => (
                      <Button key={a.fileId} icon={Paperclip} onClick={() => void openFile(a.fileId)}>
                        {a.name}
                        <Download className="size-3.5 text-muted" />
                      </Button>
                    ))}
                  </div>
                </div>
              )}
            </Card>

            <div className="flex flex-col gap-4">
              <Card>
                <CardHeader
                  title={
                    <span className="inline-flex items-center gap-2">
                      {n.signed ? <BadgeCheck className="size-4 text-success" /> : <ShieldAlert className="size-4 text-warning" />}
                      {n.signed ? "Digitally signed" : "Not signed"}
                    </span>
                  }
                />
                <div className="flex flex-col items-center gap-3 p-4">
                  <div className="rounded-[10px] border border-border bg-white p-3">
                    <QRCodeSVG value={n.verifyUrl} size={176} level="M" marginSize={0} fgColor="#0B1430" />
                  </div>
                  <p className="text-center text-xs text-muted">Scan to check this notice against the issuer’s public key.</p>
                  <div className="w-full rounded-[8px] bg-bg px-2.5 py-1.5 text-xs">
                    <Copyable text={n.verifyUrl} />
                  </div>
                  <a href={n.verifyUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[13px] font-medium text-brand-text hover:underline">
                    Open verification page <ExternalLink className="size-3.5" />
                  </a>
                </div>
                <div className="border-t border-border px-4 py-3">
                  <QueryState query={verification} compact loading={<p className="text-xs text-muted">Checking signature…</p>}>
                    {(v) => (
                      <KeyValue
                        items={[
                          ["Check", v.valid ? <StatusPill status="approved" label="Valid" /> : <StatusPill status="rejected" label={v.reason ?? "Invalid"} />],
                          ["Signing key", v.key ? `${v.key.label}${v.key.retiredAt ? " (retired)" : ""}` : "—"],
                          ["Content hash", v.contentHash ? <code className="text-[11px] break-all">{v.contentHash.slice(0, 24)}…</code> : "—"],
                        ]}
                      />
                    )}
                  </QueryState>
                </div>
              </Card>
              <Card>
                <CardHeader title="Audience" />
                <div className="flex flex-wrap gap-1.5 p-4">
                  {n.audiences.length === 0 ? (
                    <span className="text-[13px] text-muted">Everyone on campus</span>
                  ) : (
                    n.audiences.map((a, i) => (
                      <Pill key={i} tone="brand">
                        {a.label}
                      </Pill>
                    ))
                  )}
                </div>
              </Card>
            </div>
          </div>
        </>
      )}
    </QueryState>
  );
}
