"use client";

import { api, type DocumentVerification, type NoticeVerification } from "@nav/contracts";
import clsx from "clsx";
import { BadgeCheck, ChevronLeft, ShieldX, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { CompassMark } from "@/components/logo";
import { Button, Card, InlineError, Input, KeyValue } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { fmtDateTime } from "@/lib/format";
import { errorMessage } from "@/lib/query";

type Result = { kind: "notice"; v: NoticeVerification } | { kind: "document"; v: DocumentVerification } | { kind: "unknown" };

export default function VerifyWrapper() {
  return (
    <Suspense>
      <VerifyPage />
    </Suspense>
  );
}

/**
 * Public verification. Accepts a pasted verify URL, a scanned QR payload, or a bare code; the API
 * resolves it, then we fetch the notice or document verification.
 */
function VerifyPage() {
  const { client, me } = useAuth();
  const initial = useSearchParams().get("q") ?? "";
  const [payload, setPayload] = useState(initial);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);

  const run = async (raw: string) => {
    const p = raw.trim();
    if (!p) return;
    setPending(true);
    setError(null);
    setResult(null);
    try {
      const r = await client.call(api.verify.resolve, { payload: p });
      if (r.kind === "notice") setResult({ kind: "notice", v: await client.call(api.verify.notice, { id: r.id }) });
      else if (r.kind === "document") setResult({ kind: "document", v: await client.call(api.verify.document, { token: r.id }) });
      else setResult({ kind: "unknown" });
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setPending(false);
    }
  };

  useEffect(() => {
    if (initial) void run(initial);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="min-h-screen">
      <header className="flex h-14 items-center gap-2.5 border-b border-border bg-surface px-5">
        <CompassMark size={26} />
        <span className="font-semibold">Navigator</span>
        <span className="text-[13px] text-muted">· Verify a document</span>
        <span className="flex-1" />
        {me ? (
          <Link href="/" className="inline-flex items-center gap-1 text-[13px] font-medium text-brand-text hover:underline">
            <ChevronLeft className="size-4" /> Back to console
          </Link>
        ) : (
          <Link href="/login" className="text-[13px] font-medium text-brand-text hover:underline">
            Staff sign-in
          </Link>
        )}
      </header>
      <main className="mx-auto max-w-2xl px-5 py-10">
        <h1 className="text-[24px] font-semibold tracking-[-0.01em]">Is this notice or certificate genuine?</h1>
        <p className="mt-1.5 text-[14px] text-muted">
          Paste the verify link printed under its QR code, or the code itself. We check the digital signature against NIT Kurukshetra’s published keys.
        </p>
        <form
          className="mt-6 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void run(payload);
          }}
        >
          <Input value={payload} onChange={(e) => setPayload(e.target.value)} placeholder="https://…/verify/notice/… or the code" className="h-10" autoFocus aria-label="Verify link or code" />
          <Button type="submit" variant="primary" pending={pending} disabled={!payload.trim()} className="h-10">
            Verify
          </Button>
        </form>
        <div className="mt-6">
          {error && <InlineError error={error} />}
          {result && <ResultCard r={result} />}
        </div>
      </main>
    </div>
  );
}

function Verdict({ ok, warn, title, body }: { ok: boolean; warn?: boolean; title: string; body?: string | null }) {
  const Icon = ok ? (warn ? TriangleAlert : BadgeCheck) : ShieldX;
  return (
    <div className={clsx("flex items-start gap-3 rounded-t-[10px] border-b px-5 py-4", ok ? (warn ? "border-warning/30 bg-warning/[0.08]" : "border-success/30 bg-success/[0.08]") : "border-danger/30 bg-danger/[0.07]")}>
      <Icon className={clsx("mt-0.5 size-6 shrink-0", ok ? (warn ? "text-warning" : "text-success") : "text-danger")} />
      <div>
        <div className="text-[16px] font-semibold">{title}</div>
        {body && <div className="mt-0.5 text-[13px] text-muted">{body}</div>}
      </div>
    </div>
  );
}

function ResultCard({ r }: { r: Result }) {
  if (r.kind === "unknown")
    return (
      <Card>
        <Verdict ok={false} title="We don’t recognise this code" body="Check that you copied the whole link. Navigator verify links contain /verify/notice/ or /verify/document/." />
      </Card>
    );
  if (r.kind === "notice") {
    const { v } = r;
    const withdrawn = !!v.notice?.withdrawnAt;
    return (
      <Card>
        <Verdict
          ok={v.valid}
          warn={v.valid && withdrawn}
          title={v.valid ? (withdrawn ? "Genuine, but withdrawn" : "Genuine notice") : "Could not verify this notice"}
          body={v.valid ? (withdrawn ? `The issuer withdrew it on ${fmtDateTime(v.notice!.withdrawnAt)}. Don’t act on it.` : "The signature matches and the text hasn’t been changed since it was issued.") : v.reason}
        />
        {v.notice && (
          <div className="p-5">
            <KeyValue
              items={[
                ["Title", <b key="t">{v.notice.title}</b>],
                ["Issued by", v.notice.issuerLabel],
                ["Published", fmtDateTime(v.notice.publishedAt)],
                ["Signed with", v.key ? `${v.key.label}${v.key.retiredAt ? " (key since retired)" : ""}` : "—"],
                ["Content hash", v.contentHash ? <code key="h" className="text-[11.5px] break-all">{v.contentHash}</code> : "—"],
              ]}
            />
          </div>
        )}
      </Card>
    );
  }
  const { v } = r;
  const revoked = !!v.document?.revokedAt;
  return (
    <Card>
      <Verdict
        ok={v.valid && !revoked}
        title={v.valid ? (revoked ? "This document was revoked" : "Genuine document") : "Could not verify this document"}
        body={v.valid ? (revoked ? `Revoked on ${fmtDateTime(v.document!.revokedAt)}.` : "Issued by NIT Kurukshetra through Navigator and unchanged since.") : v.reason}
      />
      {v.document && (
        <div className="p-5">
          <KeyValue
            items={[
              ["Document", <b key="t">{v.document.title}</b>],
              ["Issued to", `${v.document.holderName}${v.document.holderRollNo ? ` (${v.document.holderRollNo})` : ""}`],
              ["Issued on", fmtDateTime(v.document.issuedAt)],
              ["Signed with", v.key?.label ?? "—"],
            ]}
          />
        </div>
      )}
    </Card>
  );
}
