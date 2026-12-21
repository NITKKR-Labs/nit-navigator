"use client";

import { api, type AiSourceView } from "@nav/contracts";
import { Bot, Plus, RefreshCcw, Trash2 } from "lucide-react";
import { useState } from "react";
import { AudienceBuilder, type AudienceValue } from "@/components/audience-builder";
import { DataTable, type Column } from "@/components/data-table";
import { FileUploader, type UploadedFile } from "@/components/file-upload";
import { ConfirmButton, Dialog } from "@/components/overlay";
import { Button, Card, EmptyState, Field, InlineError, Input, PageHeader, Pill, Segmented, Select, StatusPill, Textarea } from "@/components/ui";
import { fmtDateTime, fmtNumber, humanize } from "@/lib/format";
import { useApi, useApiMutation } from "@/lib/query";

export default function AiPage() {
  const sources = useApi(api.ai.sources, undefined, { refetchInterval: 15_000 });
  const status = useApi(api.ai.status, undefined);
  const [adding, setAdding] = useState(false);
  const reindex = useApiMutation(api.ai.reindex, { invalidate: [api.ai.sources], success: "Queued for re-indexing" });
  const del = useApiMutation(api.ai.deleteSource, { invalidate: [api.ai.sources], success: "Source removed from the assistant" });

  const cols: Column<AiSourceView>[] = [
    {
      key: "title",
      header: "Source",
      cell: (s) => (
        <div className="min-w-0">
          <div className="truncate font-medium">{s.title}</div>
          {s.url && <div className="max-w-md truncate text-xs text-muted">{s.url}</div>}
          {s.error && <div className="max-w-md truncate text-xs text-danger">{s.error}</div>}
        </div>
      ),
      sort: (s) => s.title,
    },
    { key: "kind", header: "Kind", cell: (s) => <Pill>{humanize(s.kind)}</Pill>, sort: (s) => s.kind },
    { key: "status", header: "Index", cell: (s) => <StatusPill status={s.status} />, sort: (s) => s.status },
    { key: "chunks", header: "Chunks", cell: (s) => fmtNumber(s.chunkCount), align: "right", sort: (s) => s.chunkCount },
    { key: "at", header: "Indexed", cell: (s) => <span className="whitespace-nowrap text-muted">{s.indexedAt ? fmtDateTime(s.indexedAt) : "—"}</span>, sort: (s) => s.indexedAt ?? "" },
    {
      key: "x",
      header: "",
      align: "right",
      cell: (s) => (
        <span className="inline-flex gap-1">
          <Button size="sm" variant="ghost" icon={RefreshCcw} pending={reindex.isPending && reindex.variables?.id === s.id} onClick={() => reindex.mutate({ id: s.id })}>
            Re-index
          </Button>
          <ConfirmButton size="sm" variant="ghost" icon={Trash2} message={`Remove “${s.title}”? The assistant stops citing it.`} confirmLabel="Remove" onConfirm={() => del.mutate({ id: s.id })}>
            Remove
          </ConfirmButton>
        </span>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        title="AI knowledge"
        description="Documents the campus assistant searches when students ask questions. Answers cite these sources; audience limits who can see each one."
        actions={<Button variant="primary" icon={Plus} onClick={() => setAdding(true)}>Add source</Button>}
      />
      <Card className="mb-5 flex flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3 text-[13px]">
        {status.isPending ? (
          <span className="text-muted">Checking assistant status…</span>
        ) : status.isError ? (
          <span className="text-danger">{status.error.message}</span>
        ) : (
          <>
            <span className="inline-flex items-center gap-2">
              <Bot className="size-4 text-muted" />
              {status.data.llm ? (
                <>
                  <StatusPill status="active" label="Model configured" />
                  <span className="text-muted">{status.data.model}</span>
                </>
              ) : (
                <>
                  <StatusPill status="pending" label="Search only" />
                  <span className="text-muted">No model key set: students get matching passages instead of written answers.</span>
                </>
              )}
            </span>
            <span className="text-muted">Embeddings: <b className="text-fg">{status.data.embeddings ? "on" : "off (keyword search)"}</b></span>
            <span className="text-muted">Remaining today: <b className="text-fg tabular-nums">{fmtNumber(status.data.remainingToday)}</b></span>
          </>
        )}
      </Card>
      <DataTable
        rows={sources.data}
        columns={cols}
        rowKey={(s) => s.id}
        loading={sources.isPending}
        error={sources.error}
        onRetry={() => void sources.refetch()}
        empty={<EmptyState icon={Bot} title="No knowledge sources" body="Add the academic regulations, hostel rules and placement policy so the assistant can answer from them." compact action={<Button variant="primary" icon={Plus} onClick={() => setAdding(true)}>Add source</Button>} />}
      />
      <AddSourceDialog open={adding} onClose={() => setAdding(false)} />
    </>
  );
}

function AddSourceDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [mode, setMode] = useState<"text" | "file">("text");
  const [title, setTitle] = useState("");
  const [kind, setKind] = useState<"policy" | "manual" | "file">("policy");
  const [text, setText] = useState("");
  const [url, setUrl] = useState("");
  const [file, setFile] = useState<UploadedFile[]>([]);
  const [audience, setAudience] = useState<AudienceValue[]>([]);
  const add = useApiMutation(api.ai.addSource, {
    invalidate: [api.ai.sources],
    success: "Source added. Indexing has started.",
    silent: true,
    onSuccess: () => {
      setTitle("");
      setText("");
      setUrl("");
      setFile([]);
      setAudience([]);
      onClose();
    },
  });
  const urlOk = !url.trim() || /^https?:\/\/\S+\.\S+/.test(url.trim());
  const valid = title.trim() && urlOk && (mode === "text" ? text.trim().length > 20 : file.length === 1);
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Add knowledge source"
      size="lg"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button
            variant="primary"
            pending={add.isPending}
            disabled={!valid}
            onClick={() =>
              add.mutate({
                title: title.trim(),
                kind: mode === "file" ? "file" : kind,
                text: mode === "text" ? text : undefined,
                fileId: mode === "file" ? file[0]?.fileId : undefined,
                url: url.trim() || null,
                audience,
              })
            }
          >
            Add and index
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <InlineError error={add.error} />
        <div className="grid grid-cols-2 gap-3">
          <Field label="Title" required><Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="B.Tech academic regulations 2024" /></Field>
          <Field label="Source link" hint="Shown in citations" error={urlOk ? null : "Use a full URL"}><Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://nitkkr.ac.in/…" /></Field>
        </div>
        <div className="flex items-center gap-3">
          <Segmented value={mode} onChange={setMode} options={[{ value: "text", label: "Paste text" }, { value: "file", label: "Upload file" }]} />
          {mode === "text" && (
            <Select className="w-40" value={kind} onChange={(e) => setKind(e.target.value as typeof kind)} aria-label="Kind">
              <option value="policy">Policy</option>
              <option value="manual">Manual / FAQ</option>
            </Select>
          )}
        </div>
        {mode === "text" ? (
          <Field label="Text" hint={`${text.length.toLocaleString("en-IN")} / 200,000 characters. Paragraph breaks help retrieval.`}>
            <Textarea value={text} onChange={(e) => setText(e.target.value)} className="min-h-56 text-[13px]" maxLength={200_000} />
          </Field>
        ) : (
          <Field label="File" hint="PDF, DOCX, TXT or Markdown.">
            <FileUploader value={file} onChange={setFile} purpose="ai_source" multiple={false} accept=".pdf,.docx,.txt,.md,text/plain,application/pdf" label="Choose file" />
          </Field>
        )}
        <div>
          <div className="mb-1.5 text-[13px] font-medium">Who the assistant may show it to</div>
          <AudienceBuilder value={audience} onChange={setAudience} />
        </div>
      </div>
    </Dialog>
  );
}
