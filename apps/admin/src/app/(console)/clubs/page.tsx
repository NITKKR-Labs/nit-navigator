"use client";

import { api, type ClubSummary, type UserMini } from "@nav/contracts";
import { slugify } from "@nav/core";
import { Plus, UsersRound } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { DataTable, type Column } from "@/components/data-table";
import { Dialog } from "@/components/overlay";
import { MultiUserPicker, OrgSelect, SearchInput, UserPicker } from "@/components/pickers";
import { Avatar, Button, EmptyState, Field, InlineError, Input, PageHeader, Pill, Select, StatusPill, Textarea, Toolbar } from "@/components/ui";
import { humanize } from "@/lib/format";
import { CLUB_CATEGORIES } from "@/lib/constants";
import { useApi, useApiMutation } from "@/lib/query";


export default function ClubsPage() {
  const router = useRouter();
  const list = useApi(api.clubs.list, undefined);
  const [q, setQ] = useState("");
  const [creating, setCreating] = useState(false);
  const t = q.trim().toLowerCase();
  const rows = useMemo(() => list.data?.filter((c) => !t || `${c.name} ${c.tagline ?? ""} ${c.category}`.toLowerCase().includes(t)), [list.data, t]);

  const cols: Column<ClubSummary>[] = [
    {
      key: "name",
      header: "Club",
      cell: (c) => (
        <div className="flex items-center gap-2.5">
          <Avatar name={c.name} url={c.logoUrl} size={30} />
          <div className="min-w-0">
            <div className="truncate font-medium">{c.name}</div>
            {c.tagline && <div className="max-w-md truncate text-xs text-muted">{c.tagline}</div>}
          </div>
        </div>
      ),
      sort: (c) => c.name,
    },
    { key: "cat", header: "Category", cell: (c) => <Pill>{humanize(c.category)}</Pill>, sort: (c) => c.category },
    { key: "members", header: "Members", cell: (c) => c.memberCount, sort: (c) => c.memberCount, align: "right" },
    { key: "rec", header: "Recruiting", cell: (c) => (c.isRecruiting ? <StatusPill status="open" label="Recruiting" /> : <span className="text-muted">—</span>) },
    { key: "role", header: "Your role", cell: (c) => (c.myRole ? <Pill tone="brand">{humanize(c.myRole)}</Pill> : <span className="text-muted">—</span>) },
  ];

  return (
    <>
      <PageHeader
        title="Clubs"
        description="Student clubs and societies. Coordinators manage members, events and recruitment."
        actions={
          <Button variant="primary" icon={Plus} onClick={() => setCreating(true)}>
            New club
          </Button>
        }
      />
      <Toolbar>
        <SearchInput value={q} onChange={setQ} placeholder="Search clubs" />
      </Toolbar>
      <DataTable
        rows={rows}
        columns={cols}
        rowKey={(c) => c.id}
        loading={list.isPending}
        error={list.error}
        onRetry={() => void list.refetch()}
        onRowClick={(c) => router.push(`/clubs/${c.slug}`)}
        empty={<EmptyState icon={UsersRound} title={t ? "No clubs match" : "No clubs yet"} body={t ? undefined : "Create a club and name its coordinators."} compact />}
      />
      <CreateClubDialog open={creating} onClose={() => setCreating(false)} onCreated={(c) => router.push(`/clubs/${c.slug}`)} />
    </>
  );
}

function CreateClubDialog({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: (c: ClubSummary) => void }) {
  const [f, setF] = useState({ name: "", slug: "", tagline: "", description: "", category: "technical", departmentId: null as string | null });
  const [advisor, setAdvisor] = useState<UserMini | null>(null);
  const [coords, setCoords] = useState<UserMini[]>([]);
  const create = useApiMutation(api.clubs.create, {
    invalidate: [api.clubs.list],
    success: (c) => `Created ${c.name}`,
    silent: true,
    onSuccess: (c) => {
      onClose();
      onCreated(c);
    },
  });
  const slug = f.slug || slugify(f.name).slice(0, 40);
  const slugOk = /^[a-z0-9-]{2,40}$/.test(slug);
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="New club"
      size="lg"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button
            variant="primary"
            pending={create.isPending}
            disabled={!f.name.trim() || !slugOk}
            onClick={() =>
              create.mutate({
                name: f.name.trim(),
                slug,
                tagline: f.tagline.trim() || null,
                description: f.description.trim() || null,
                category: f.category,
                departmentId: f.departmentId,
                facultyAdvisorId: advisor?.id ?? null,
                coordinatorIds: coords.map((c) => c.id),
              })
            }
          >
            Create club
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-2 gap-3">
        <div className="col-span-2"><InlineError error={create.error} /></div>
        <Field label="Name" required><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Coding Club" /></Field>
        <Field label="URL slug" hint={`navigator/clubs/${slug || "…"}`} error={f.name && !slugOk ? "2–40 lowercase letters, digits or dashes" : null}>
          <Input value={f.slug} onChange={(e) => setF({ ...f, slug: e.target.value.toLowerCase() })} placeholder={slugify(f.name).slice(0, 40) || "coding-club"} />
        </Field>
        <Field label="Tagline" className="col-span-2"><Input value={f.tagline} onChange={(e) => setF({ ...f, tagline: e.target.value })} maxLength={140} /></Field>
        <Field label="Category">
          <Select value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>
            {CLUB_CATEGORIES.map((c) => <option key={c} value={c}>{humanize(c)}</option>)}
          </Select>
        </Field>
        <Field label="Department" hint="For departmental societies"><OrgSelect kind="department" value={f.departmentId} onChange={(v) => setF({ ...f, departmentId: v })} placeholder="Institute-wide" /></Field>
        <Field label="Description" className="col-span-2"><Textarea value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
        <Field label="Faculty advisor" className="col-span-2"><UserPicker value={advisor} onPick={setAdvisor} onClear={() => setAdvisor(null)} placeholder="Search faculty" /></Field>
        <Field label="Student coordinators" className="col-span-2" hint="They get the club coordinator role for this club."><MultiUserPicker value={coords} onChange={setCoords} placeholder="Search students" /></Field>
      </div>
    </Dialog>
  );
}
