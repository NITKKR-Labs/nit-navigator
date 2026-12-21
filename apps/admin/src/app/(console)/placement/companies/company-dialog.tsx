"use client";

import { api, type CompanyView } from "@nav/contracts";
import { useState } from "react";
import { FileUploader, type UploadedFile } from "@/components/file-upload";
import { Dialog } from "@/components/overlay";
import { Button, Field, InlineError, Input, Textarea } from "@/components/ui";
import { useApiMutation } from "@/lib/query";

export function CompanyDialog({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated?: (c: CompanyView) => void }) {
  const [f, setF] = useState({ name: "", website: "", sector: "", description: "" });
  const [logo, setLogo] = useState<UploadedFile[]>([]);
  const create = useApiMutation(api.placement.createCompany, {
    invalidate: [api.placement.companies],
    success: (c) => `Added ${c.name}`,
    silent: true,
    onSuccess: (c) => {
      setF({ name: "", website: "", sector: "", description: "" });
      setLogo([]);
      onClose();
      onCreated?.(c);
    },
  });
  const urlOk = !f.website.trim() || /^https?:\/\/\S+\.\S+/.test(f.website.trim());
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="New company"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button
            variant="primary"
            pending={create.isPending}
            disabled={!f.name.trim() || !urlOk}
            onClick={() =>
              create.mutate({
                name: f.name.trim(),
                website: f.website.trim() || null,
                sector: f.sector.trim() || null,
                description: f.description.trim() || null,
                logoFileId: logo[0]?.fileId ?? null,
              })
            }
          >
            Add company
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-2 gap-3">
        <div className="col-span-2"><InlineError error={create.error} /></div>
        <Field label="Name" required><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <Field label="Sector"><Input value={f.sector} onChange={(e) => setF({ ...f, sector: e.target.value })} placeholder="Software, Core, Finance…" /></Field>
        <Field label="Website" className="col-span-2" error={urlOk ? null : "Use a full URL, e.g. https://example.com"}><Input value={f.website} onChange={(e) => setF({ ...f, website: e.target.value })} placeholder="https://" /></Field>
        <Field label="About" className="col-span-2"><Textarea value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
        <Field label="Logo" className="col-span-2"><FileUploader value={logo} onChange={setLogo} purpose="logo" multiple={false} accept="image/*" visibility="public" label="Upload logo" /></Field>
      </div>
    </Dialog>
  );
}
