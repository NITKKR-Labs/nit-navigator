"use client";

import { api, type SigningKeyView } from "@nav/contracts";
import { Archive, KeyRound, Plus } from "lucide-react";
import { useState } from "react";
import { DataTable, type Column } from "@/components/data-table";
import { ClubSelect, OrgSelect } from "@/components/pickers";
import { ConfirmButton, Dialog, Drawer } from "@/components/overlay";
import { Button, Copyable, EmptyState, Field, InlineError, Input, KeyValue, PageHeader, Pill, Segmented, Select, StatusPill, Toolbar } from "@/components/ui";
import { fmtDateTime, humanize } from "@/lib/format";
import { useApi, useApiMutation } from "@/lib/query";

type IssuerType = "institute" | "department" | "office" | "club" | "placement" | "hostel";

export default function KeysPage() {
  const list = useApi(api.admin.signingKeys, undefined);
  const [show, setShow] = useState<"active" | "all">("active");
  const [creating, setCreating] = useState(false);
  const [open, setOpen] = useState<SigningKeyView | null>(null);
  const retire = useApiMutation(api.admin.retireSigningKey, { invalidate: [api.admin.signingKeys], success: "Key retired. Documents it signed still verify." });
  const rows = list.data?.filter((k) => show === "all" || !k.retiredAt);

  const cols: Column<SigningKeyView>[] = [
    { key: "label", header: "Key", cell: (k) => <span className="font-medium">{k.label}</span>, sort: (k) => k.label },
    { key: "issuer", header: "Issuer", cell: (k) => <Pill>{humanize(k.issuerType)}</Pill>, sort: (k) => k.issuerType },
    { key: "pub", header: "Public key", cell: (k) => <code className="text-[11.5px] text-muted">{k.publicKey.slice(0, 22)}…</code> },
    { key: "created", header: "Created", cell: (k) => <span className="text-muted">{fmtDateTime(k.createdAt)}</span>, sort: (k) => k.createdAt },
    { key: "status", header: "Status", cell: (k) => (k.retiredAt ? <StatusPill status="retired" label={`Retired ${fmtDateTime(k.retiredAt)}`} /> : <StatusPill status="active" />) },
  ];

  return (
    <>
      <PageHeader
        title="Signing keys"
        description="Ed25519 keys that sign notices and certificates. The private half never leaves the server; anyone can verify with the public key."
        actions={<Button variant="primary" icon={Plus} onClick={() => setCreating(true)}>New key</Button>}
      />
      <Toolbar>
        <Segmented value={show} onChange={setShow} options={[{ value: "active", label: "Active" }, { value: "all", label: "Including retired" }]} />
      </Toolbar>
      <DataTable
        rows={rows}
        columns={cols}
        rowKey={(k) => k.id}
        loading={list.isPending}
        error={list.error}
        onRetry={() => void list.refetch()}
        onRowClick={setOpen}
        activeKey={open?.id}
        empty={<EmptyState icon={KeyRound} title="No signing keys" body="Create an institute key so notices can be signed." compact />}
      />
      <Drawer open={!!open} onClose={() => setOpen(null)} title={open?.label ?? ""} sub={open ? humanize(open.issuerType) : undefined} width={540}>
        {open && (
          <div className="flex flex-col gap-5">
            <KeyValue
              items={[
                ["Status", open.retiredAt ? `Retired ${fmtDateTime(open.retiredAt)}` : "Active"],
                ["Issuer", `${humanize(open.issuerType)}${open.issuerId ? ` (${open.issuerId.slice(0, 8)}…)` : ""}`],
                ["Created", fmtDateTime(open.createdAt)],
                ["Key id", <Copyable key="id" text={open.id} />],
              ]}
            />
            <div>
              <div className="mb-1.5 text-[13px] font-medium">Public key</div>
              <div className="rounded-[8px] bg-bg p-3 font-mono text-[12px] break-all">{open.publicKey}</div>
              <div className="mt-1.5 text-xs">
                <Copyable text={open.publicKey} display="Copy public key" />
              </div>
            </div>
            {!open.retiredAt && (
              <ConfirmButton
                icon={Archive}
                message="Retire this key? New notices from this issuer need another active key. Anything already signed keeps verifying."
                confirmLabel="Retire key"
                pending={retire.isPending}
                onConfirm={() => retire.mutate({ id: open.id }, { onSuccess: () => setOpen(null) })}
              >
                Retire key
              </ConfirmButton>
            )}
          </div>
        )}
      </Drawer>
      <CreateKeyDialog open={creating} onClose={() => setCreating(false)} />
    </>
  );
}

function CreateKeyDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [issuerType, setIssuerType] = useState<IssuerType>("institute");
  const [issuerId, setIssuerId] = useState<string | null>(null);
  const [label, setLabel] = useState("");
  const create = useApiMutation(api.admin.createSigningKey, {
    invalidate: [api.admin.signingKeys],
    success: (k) => `Created ${k.label}`,
    silent: true,
    onSuccess: () => {
      setLabel("");
      onClose();
    },
  });
  const needsId = issuerType === "department" || issuerType === "club";
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="New signing key"
      size="sm"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button variant="primary" pending={create.isPending} disabled={!label.trim() || (needsId && !issuerId)} onClick={() => create.mutate({ issuerType, issuerId: needsId ? issuerId : null, label: label.trim() })}>
            Generate key
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <InlineError error={create.error} />
        <Field label="Issuer">
          <Select value={issuerType} onChange={(e) => { setIssuerType(e.target.value as IssuerType); setIssuerId(null); }}>
            {(["institute", "department", "office", "club", "placement", "hostel"] as const).map((t) => <option key={t} value={t}>{humanize(t)}</option>)}
          </Select>
        </Field>
        {issuerType === "department" && <Field label="Department" required><OrgSelect kind="department" value={issuerId} onChange={setIssuerId} placeholder="Choose department" /></Field>}
        {issuerType === "club" && <Field label="Club" required><ClubSelect value={issuerId} onChange={setIssuerId} /></Field>}
        <Field label="Label" hint="Shown on verification pages" required><Input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Registrar, NIT Kurukshetra (2026)" maxLength={80} /></Field>
      </div>
    </Dialog>
  );
}
