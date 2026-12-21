"use client";

import { api } from "@nav/contracts";
import clsx from "clsx";
import { ChevronLeft, Eye, Send } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import ReactMarkdown from "react-markdown";
import { AudienceBuilder, type AudienceValue } from "@/components/audience-builder";
import { FileUploader, type UploadedFile } from "@/components/file-upload";
import { Button, Card, Checkbox, Field, InlineError, Input, PageHeader, Select, Textarea } from "@/components/ui";
import { fromLocalInput, humanize } from "@/lib/format";
import { useApi, useApiMutation } from "@/lib/query";
import { NOTICE_CATEGORIES } from "@/lib/constants";

const DRAFT_KEY = "nav.admin.noticeDraft";

type Draft = {
  title: string;
  body: string;
  category: (typeof NOTICE_CATEGORIES)[number];
  issuerKey: string;
  audiences: AudienceValue[];
  attachments: UploadedFile[];
  pinned: boolean;
  isPublic: boolean;
  expiresAt: string;
};

const EMPTY: Draft = { title: "", body: "", category: "general", issuerKey: "", audiences: [], attachments: [], pinned: false, isPublic: false, expiresAt: "" };

export default function NewNoticePage() {
  const router = useRouter();
  const issuers = useApi(api.notices.issuers, undefined);
  const [d, setD] = useState<Draft>(EMPTY);
  const [view, setView] = useState<"write" | "preview">("write");
  const [restored, setRestored] = useState(false);

  // Keep an unsent draft in this browser so a reload doesn't lose a long notice.
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(DRAFT_KEY);
      if (raw) setD({ ...EMPTY, ...(JSON.parse(raw) as Partial<Draft>) });
    } catch {
      /* ignore */
    }
    setRestored(true);
  }, []);
  useEffect(() => {
    if (!restored) return;
    try {
      window.localStorage.setItem(DRAFT_KEY, JSON.stringify(d));
    } catch {
      /* ignore */
    }
  }, [d, restored]);

  useEffect(() => {
    if (!d.issuerKey && issuers.data?.[0]) setD((x) => ({ ...x, issuerKey: `${issuers.data[0]!.type}:${issuers.data[0]!.id ?? ""}` }));
  }, [issuers.data, d.issuerKey]);

  const create = useApiMutation(api.notices.create, {
    invalidate: [api.notices.list],
    success: "Notice published",
    silent: true,
    onSuccess: (n) => {
      try {
        window.localStorage.removeItem(DRAFT_KEY);
      } catch {
        /* ignore */
      }
      router.push(`/notices/${n.id}?published=1`);
    },
  });

  const [issuerType, issuerId] = d.issuerKey.split(":");
  const valid = d.title.trim() && d.body.trim() && issuerType;

  const publish = () => {
    if (!valid || !issuerType) return;
    create.mutate({
      title: d.title.trim(),
      body: d.body,
      category: d.category,
      issuer: { type: issuerType as "institute", id: issuerId || null },
      audiences: d.audiences,
      attachments: d.attachments.map((a) => ({ fileId: a.fileId, name: a.name })),
      pinned: d.pinned,
      isPublic: d.isPublic,
      expiresAt: fromLocalInput(d.expiresAt),
    });
  };

  return (
    <>
      <PageHeader
        back={
          <Link href="/notices" className="inline-flex items-center gap-1 text-muted hover:text-fg">
            <ChevronLeft className="size-4" /> Notices
          </Link>
        }
        title="New notice"
        description="It’s signed with the issuer’s key when you publish, so students can verify it wasn’t forged or edited."
        actions={
          <>
            <Button
              variant="ghost"
              onClick={() => {
                setD(EMPTY);
                setView("write");
              }}
            >
              Clear draft
            </Button>
            <Button variant="primary" icon={Send} pending={create.isPending} disabled={!valid} onClick={publish}>
              Publish notice
            </Button>
          </>
        }
      />
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="flex flex-col gap-4">
          <InlineError error={create.error} />
          <Card className="p-4">
            <Field label="Title" required>
              <Input value={d.title} onChange={(e) => setD({ ...d, title: e.target.value })} maxLength={160} className="h-10 text-[15px] font-medium" placeholder="Mid-semester examination schedule, October 2026" />
            </Field>
            <div className="mt-4">
              <div className="mb-1.5 flex items-center gap-2">
                <span className="flex-1 text-[13px] font-medium">
                  Body <span className="text-danger">*</span> <span className="font-normal text-muted">· Markdown supported</span>
                </span>
                <div className="inline-flex rounded-[8px] border border-border p-0.5 xl:hidden">
                  {(["write", "preview"] as const).map((v) => (
                    <button key={v} onClick={() => setView(v)} className={clsx("h-6 rounded-[6px] px-2 text-xs font-medium", view === v ? "bg-brand text-white" : "text-muted")}>
                      {humanize(v)}
                    </button>
                  ))}
                </div>
              </div>
              <div className="grid gap-3 xl:grid-cols-2">
                <Textarea
                  value={d.body}
                  onChange={(e) => setD({ ...d, body: e.target.value })}
                  className={clsx("min-h-[380px] font-mono text-[13px]", view === "preview" && "hidden xl:block")}
                  placeholder={"## Schedule\n\n- **27 Oct** — CSPC-301, 9:30 AM, LHC\n- **28 Oct** — …\n\nSeating plans will be available in the app."}
                />
                <div className={clsx("min-h-[380px] rounded-[8px] border border-dashed border-border px-4 py-3", view === "write" && "hidden xl:block")}>
                  <div className="mb-2 flex items-center gap-1.5 text-xs text-muted">
                    <Eye className="size-3.5" /> Preview
                  </div>
                  {d.body.trim() ? (
                    <div className="prose-nav text-[14px]">
                      {d.title && <h1>{d.title}</h1>}
                      <ReactMarkdown>{d.body}</ReactMarkdown>
                    </div>
                  ) : (
                    <p className="text-[13px] text-muted">The formatted notice appears here as you type.</p>
                  )}
                </div>
              </div>
              <p className="mt-1 text-right text-xs text-muted tabular-nums">{d.body.length.toLocaleString("en-IN")} / 20,000</p>
            </div>
          </Card>
          <Card className="p-4">
            <div className="mb-2 text-[13px] font-medium">Who should receive it</div>
            <AudienceBuilder value={d.audiences} onChange={(a) => setD({ ...d, audiences: a })} />
          </Card>
        </div>

        <div className="flex flex-col gap-4">
          <Card className="flex flex-col gap-3 p-4">
            <Field label="Issued as" hint="The office whose key signs this notice." required>
              <Select value={d.issuerKey} onChange={(e) => setD({ ...d, issuerKey: e.target.value })} disabled={issuers.isPending}>
                {issuers.isPending && <option>Loading…</option>}
                {issuers.isError && <option value="">{issuers.error.message}</option>}
                {issuers.data?.length === 0 && <option value="">You can’t issue notices</option>}
                {issuers.data?.map((i) => (
                  <option key={`${i.type}:${i.id ?? ""}`} value={`${i.type}:${i.id ?? ""}`}>
                    {i.label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Category">
              <Select value={d.category} onChange={(e) => setD({ ...d, category: e.target.value as Draft["category"] })}>
                {NOTICE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {humanize(c)}
                  </option>
                ))}
              </Select>
            </Field>
            {d.category === "urgent" && <p className="-mt-1 text-xs text-warning">Urgent notices bypass students’ quiet hours.</p>}
            <Field label="Expires (IST)" hint="Hidden from feeds after this time; still verifiable.">
              <Input type="datetime-local" value={d.expiresAt} onChange={(e) => setD({ ...d, expiresAt: e.target.value })} />
            </Field>
            <Checkbox checked={d.pinned} onChange={(v) => setD({ ...d, pinned: v })} label="Pin to the top" />
            <Checkbox checked={d.isPublic} onChange={(v) => setD({ ...d, isPublic: v })} label="Public" hint="Anyone with the link can read it, without signing in." />
          </Card>
          <Card className="p-4">
            <div className="mb-2 text-[13px] font-medium">Attachments</div>
            <FileUploader value={d.attachments} onChange={(a) => setD({ ...d, attachments: a })} purpose="attachment" visibility={d.isPublic ? "public" : "private"} />
            <p className="mt-2 text-xs text-muted">PDFs and images, up to 10 files.</p>
          </Card>
        </div>
      </div>
    </>
  );
}
