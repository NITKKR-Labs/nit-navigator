"use client";

import type { FileView, UploadMeta } from "@nav/contracts";
import { Paperclip, X } from "lucide-react";
import { useState } from "react";
import { useAuth } from "@/lib/auth";
import { fmtBytes } from "@/lib/format";
import { errorMessage } from "@/lib/query";
import { useToast } from "./toast";
import { Spinner } from "./ui";

export type UploadedFile = { fileId: string; name: string; size?: number };

/** Upload one or more files through `client.upload` and keep a list of the results. */
export function FileUploader({
  value,
  onChange,
  purpose = "attachment",
  multiple = true,
  accept,
  max = 10,
  label = "Attach files",
  visibility,
}: {
  value: UploadedFile[];
  onChange: (v: UploadedFile[]) => void;
  purpose?: UploadMeta["purpose"];
  multiple?: boolean;
  accept?: string;
  max?: number;
  label?: string;
  visibility?: "private" | "public";
}) {
  const { client } = useAuth();
  const toast = useToast();
  const [busy, setBusy] = useState<string[]>([]);

  const onFiles = async (files: FileList | null) => {
    if (!files) return;
    const list = Array.from(files).slice(0, Math.max(0, max - value.length));
    let next = multiple ? [...value] : [];
    for (const f of list) {
      setBusy((b) => [...b, f.name]);
      try {
        const out: FileView = await client.upload(
          { name: f.name, mime: f.type || "application/octet-stream", size: f.size, purpose, visibility },
          f,
        );
        next = [...next, { fileId: out.id, name: out.name, size: out.size }];
        onChange(next);
      } catch (e) {
        toast.error(`${f.name}: ${errorMessage(e)}`);
      } finally {
        setBusy((b) => b.filter((n) => n !== f.name));
      }
    }
  };

  return (
    <div className="flex flex-col gap-1.5">
      {value.map((f) => (
        <div key={f.fileId} className="flex h-8 items-center gap-2 rounded-[8px] border border-border bg-bg/60 px-2.5 text-[13px]">
          <Paperclip className="size-3.5 text-muted" />
          <span className="min-w-0 flex-1 truncate">{f.name}</span>
          {f.size != null && <span className="text-xs text-muted">{fmtBytes(f.size)}</span>}
          <button type="button" aria-label={`Remove ${f.name}`} onClick={() => onChange(value.filter((x) => x.fileId !== f.fileId))} className="text-muted hover:text-fg">
            <X className="size-3.5" />
          </button>
        </div>
      ))}
      {busy.map((n) => (
        <div key={n} className="flex h-8 items-center gap-2 rounded-[8px] border border-dashed border-border px-2.5 text-[13px] text-muted">
          <Spinner className="size-3.5" /> Uploading {n}…
        </div>
      ))}
      {(multiple ? value.length < max : value.length === 0) && (
        <label className="inline-flex h-8 w-fit cursor-pointer items-center gap-1.5 rounded-[8px] border border-dashed border-border px-3 text-[13px] font-medium text-brand-text hover:bg-brand/5">
          <Paperclip className="size-3.5" />
          {label}
          <input
            type="file"
            className="sr-only"
            multiple={multiple}
            accept={accept}
            onChange={(e) => {
              void onFiles(e.target.files);
              e.target.value = "";
            }}
          />
        </label>
      )}
    </div>
  );
}
