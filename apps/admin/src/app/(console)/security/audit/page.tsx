"use client";

import { api, type AuditEntry, type UserMini } from "@nav/contracts";
import { ScrollText } from "lucide-react";
import { useState } from "react";
import { DataTable, type Column } from "@/components/data-table";
import { Drawer } from "@/components/overlay";
import { UserPicker } from "@/components/pickers";
import { Button, EmptyState, Field, Input, KeyValue, PageHeader, Pill, Toolbar, UserCell } from "@/components/ui";
import { fmtDateTime } from "@/lib/format";
import { useApi } from "@/lib/query";
import { useDebounced } from "@/components/pickers";

const COMMON_ENTITIES = ["user", "role", "notice", "offering", "assessment", "marks", "grades", "slot", "event", "club", "drive", "application", "request", "signing_key", "report"];

export default function AuditPage() {
  const [entity, setEntity] = useState("");
  const [actor, setActor] = useState<UserMini | null>(null);
  const [cursors, setCursors] = useState<(string | undefined)[]>([undefined]);
  const [open, setOpen] = useState<AuditEntry | null>(null);
  const de = useDebounced(entity.trim(), 300);
  const list = useApi(api.admin.audit, { limit: 60, cursor: cursors[cursors.length - 1], entity: de || undefined, actorId: actor?.id });
  const reset = () => setCursors([undefined]);

  const cols: Column<AuditEntry>[] = [
    { key: "at", header: "When", cell: (a) => <span className="whitespace-nowrap tabular-nums">{fmtDateTime(a.at)}</span>, width: 160 },
    { key: "actor", header: "Who", cell: (a) => (a.actor ? <UserCell name={a.actor.name} sub={a.actor.subtitle} url={a.actor.avatarUrl} /> : <span className="text-muted">System</span>) },
    { key: "action", header: "Action", cell: (a) => <code className="text-[12px]">{a.action}</code> },
    { key: "entity", header: "Entity", cell: (a) => <Pill>{a.entity}</Pill> },
    { key: "id", header: "Entity id", cell: (a) => <code className="text-[11.5px] text-muted">{a.entityId ? `${a.entityId.slice(0, 8)}…` : "—"}</code> },
    { key: "data", header: "Details", cell: (a) => <span className="line-clamp-1 max-w-sm font-mono text-[11.5px] text-muted">{a.data ? JSON.stringify(a.data) : "—"}</span> },
  ];

  return (
    <>
      <PageHeader title="Audit log" description="Every change made by staff, newest first. Entries can’t be edited or deleted." />
      <Toolbar className="items-end">
        <Field label="Entity" className="w-52">
          <Input
            list="audit-entities"
            value={entity}
            onChange={(e) => {
              setEntity(e.target.value);
              reset();
            }}
            placeholder="Any"
          />
          <datalist id="audit-entities">
            {COMMON_ENTITIES.map((e) => <option key={e} value={e} />)}
          </datalist>
        </Field>
        <Field label="Done by" className="w-72">
          <UserPicker value={actor} onPick={(u) => { setActor(u); reset(); }} onClear={() => { setActor(null); reset(); }} placeholder="Anyone" />
        </Field>
      </Toolbar>
      <DataTable
        rows={list.data?.items}
        columns={cols}
        rowKey={(a) => String(a.id)}
        loading={list.isPending}
        error={list.error}
        onRetry={() => void list.refetch()}
        onRowClick={setOpen}
        activeKey={open ? String(open.id) : null}
        dense
        empty={<EmptyState icon={ScrollText} title="No matching entries" compact />}
        footer={
          list.data && (
            <>
              <span className="flex-1" />
              <Button size="sm" variant="ghost" disabled={cursors.length === 1} onClick={() => setCursors((c) => c.slice(0, -1))}>Newer</Button>
              <Button size="sm" variant="ghost" disabled={!list.data.nextCursor} onClick={() => setCursors((c) => [...c, list.data!.nextCursor ?? undefined])}>Older</Button>
            </>
          )
        }
      />
      <Drawer open={!!open} onClose={() => setOpen(null)} title={open?.action ?? ""} sub={open ? fmtDateTime(open.at) : undefined} width={560}>
        {open && (
          <div className="flex flex-col gap-4">
            <KeyValue items={[["Who", open.actor?.name ?? "System"], ["Entity", open.entity], ["Entity id", open.entityId ? <code key="e" className="text-[12px] break-all">{open.entityId}</code> : "—"], ["Entry", `#${open.id}`]]} />
            <pre className="overflow-x-auto rounded-[8px] bg-bg p-3 text-[12px] leading-relaxed">{open.data ? JSON.stringify(open.data, null, 2) : "No details recorded."}</pre>
          </div>
        )}
      </Drawer>
    </>
  );
}
