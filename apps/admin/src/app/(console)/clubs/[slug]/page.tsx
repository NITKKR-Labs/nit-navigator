"use client";

import { api, type ClubDetail, type ClubMemberView, type RecruitmentFormView, type UserMini } from "@nav/contracts";
import { ChevronLeft, ClipboardList, Plus, Save, UserMinus, UserPlus, Users } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { DataTable, type Column } from "@/components/data-table";
import { ConfirmButton, Dialog } from "@/components/overlay";
import { UserPicker } from "@/components/pickers";
import { Button, Card, CardHeader, Checkbox, EmptyState, Field, InlineError, Input, PageHeader, Pill, QueryState, Segmented, Select, StatusPill, Textarea, UserCell } from "@/components/ui";
import { fmtDate, fmtDateTime, humanize } from "@/lib/format";
import { CLUB_CATEGORIES } from "@/lib/constants";
import { useApi, useApiMutation } from "@/lib/query";
import { FormBuilderDialog } from "./form-builder";
import { ResponsesPanel } from "./responses";


export default function ClubPage() {
  const { slug } = useParams<{ slug: string }>();
  const q = useApi(api.clubs.get, { slug });
  const [tab, setTab] = useState<"members" | "recruitment" | "profile">("members");
  return (
    <QueryState query={q}>
      {(c) => (
        <>
          <PageHeader
            back={
              <Link href="/clubs" className="inline-flex items-center gap-1 text-muted hover:text-fg">
                <ChevronLeft className="size-4" /> Clubs
              </Link>
            }
            title={c.name}
            description={[c.tagline, `${c.memberCount} members`, c.facultyAdvisor ? `Advisor: ${c.facultyAdvisor.name}` : null].filter(Boolean).join(" · ")}
            actions={c.isRecruiting ? <StatusPill status="open" label="Recruiting" /> : undefined}
          />
          <div className="mb-4 flex items-center gap-3">
            <Segmented
              value={tab}
              onChange={setTab}
              options={[
                { value: "members", label: "Members", count: c.memberCount },
                { value: "recruitment", label: "Recruitment", count: c.forms.length },
                { value: "profile", label: "Profile" },
              ]}
            />
            {!c.canManage && <Pill tone="warning">View only</Pill>}
          </div>
          {tab === "members" && <Members club={c} />}
          {tab === "recruitment" && <Recruitment club={c} />}
          {tab === "profile" && <Profile club={c} />}
        </>
      )}
    </QueryState>
  );
}

function Members({ club }: { club: ClubDetail }) {
  const q = useApi(api.clubs.members, { id: club.id });
  const [adding, setAdding] = useState(false);
  const [filter, setFilter] = useState<"all" | "core">("all");
  const remove = useApiMutation(api.clubs.removeMember, { invalidate: [api.clubs.members, api.clubs.get], success: "Member removed" });
  const change = useApiMutation(api.clubs.addMember, { invalidate: [api.clubs.members, api.clubs.get], success: "Role updated" });
  const rows = q.data?.filter((m) => filter === "all" || m.role !== "member");

  const cols: Column<ClubMemberView>[] = [
    { key: "user", header: "Member", cell: (m) => <UserCell name={m.user.name} sub={m.user.email} url={m.user.avatarUrl} />, sort: (m) => m.user.name },
    {
      key: "role",
      header: "Role",
      cell: (m) =>
        club.canManage ? (
          <Select
            className="h-8 w-36"
            value={m.role}
            disabled={change.isPending}
            onChange={(e) => change.mutate({ id: club.id, userId: m.user.id, role: e.target.value as ClubMemberView["role"], title: m.title })}
            aria-label={`Role of ${m.user.name}`}
          >
            <option value="member">Member</option>
            <option value="core">Core team</option>
            <option value="coordinator">Coordinator</option>
          </Select>
        ) : (
          <Pill tone={m.role === "member" ? "neutral" : "brand"}>{humanize(m.role)}</Pill>
        ),
      sort: (m) => ["coordinator", "core", "member"].indexOf(m.role),
    },
    { key: "title", header: "Title", cell: (m) => m.title ?? <span className="text-muted">—</span> },
    { key: "joined", header: "Joined", cell: (m) => <span className="text-muted">{fmtDate(m.joinedAt)}</span>, sort: (m) => m.joinedAt },
    ...(club.canManage
      ? [
          {
            key: "x",
            header: "",
            align: "right" as const,
            cell: (m: ClubMemberView) => (
              <ConfirmButton size="sm" variant="ghost" icon={UserMinus} message={`Remove ${m.user.name} from ${club.name}?`} confirmLabel="Remove" onConfirm={() => remove.mutate({ id: club.id, userId: m.user.id })}>
                Remove
              </ConfirmButton>
            ),
          },
        ]
      : []),
  ];

  return (
    <>
      <div className="mb-3 flex items-center gap-2">
        <Segmented size="sm" value={filter} onChange={setFilter} options={[{ value: "all", label: "Everyone" }, { value: "core", label: "Core & coordinators" }]} />
        <span className="flex-1" />
        {club.canManage && (
          <Button variant="primary" icon={UserPlus} onClick={() => setAdding(true)}>
            Add member
          </Button>
        )}
      </div>
      <DataTable rows={rows} columns={cols} rowKey={(m) => m.user.id} loading={q.isPending} error={q.error} onRetry={() => void q.refetch()} dense empty={<EmptyState icon={Users} title="No members yet" body="Add members directly, or select them from recruitment responses." compact />} />
      <AddMemberDialog clubId={club.id} open={adding} onClose={() => setAdding(false)} exclude={q.data?.map((m) => m.user.id) ?? []} />
    </>
  );
}

function AddMemberDialog({ clubId, open, onClose, exclude }: { clubId: string; open: boolean; onClose: () => void; exclude: string[] }) {
  const [user, setUser] = useState<UserMini | null>(null);
  const [role, setRole] = useState<"member" | "core" | "coordinator">("member");
  const [title, setTitle] = useState("");
  const add = useApiMutation(api.clubs.addMember, {
    invalidate: [api.clubs.members, api.clubs.get],
    success: "Member added",
    silent: true,
    onSuccess: () => {
      setUser(null);
      setTitle("");
      onClose();
    },
  });
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Add a member"
      size="sm"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button variant="primary" pending={add.isPending} disabled={!user} onClick={() => user && add.mutate({ id: clubId, userId: user.id, role, title: title.trim() || null })}>
            Add member
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <InlineError error={add.error} />
        <Field label="Person" required><UserPicker value={user} onPick={setUser} onClear={() => setUser(null)} exclude={exclude} autoFocus /></Field>
        <Field label="Role">
          <Select value={role} onChange={(e) => setRole(e.target.value as typeof role)}>
            <option value="member">Member</option>
            <option value="core">Core team</option>
            <option value="coordinator">Coordinator (can manage the club)</option>
          </Select>
        </Field>
        <Field label="Title" hint="Optional, e.g. “Design lead”"><Input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={60} /></Field>
      </div>
    </Dialog>
  );
}

function Recruitment({ club }: { club: ClubDetail }) {
  const [building, setBuilding] = useState(false);
  const [open, setOpen] = useState<RecruitmentFormView | null>(club.forms[0] ?? null);
  return (
    <div className="grid gap-5 xl:grid-cols-[300px_minmax(0,1fr)]">
      <Card>
        <CardHeader title="Forms" actions={club.canManage && <Button size="sm" variant="primary" icon={Plus} onClick={() => setBuilding(true)}>New form</Button>} />
        {club.forms.length === 0 ? (
          <EmptyState compact icon={ClipboardList} title="No recruitment forms" body="Build a form with your questions; students apply from the app." />
        ) : (
          <ul>
            {club.forms.map((f) => (
              <li key={f.id}>
                <button onClick={() => setOpen(f)} className={`flex w-full flex-col gap-0.5 border-b border-border/70 px-4 py-2.5 text-left last:border-0 ${open?.id === f.id ? "bg-brand/[0.06]" : "hover:bg-fg/[0.025]"}`}>
                  <span className="flex items-center gap-2 text-[13px] font-medium">
                    <span className="flex-1 truncate">{f.title}</span>
                    <StatusPill status={f.isOpen ? "open" : "closed"} />
                  </span>
                  <span className="text-xs text-muted">
                    {fmtDate(f.opensAt)} – {fmtDate(f.closesAt)} · {f.responseCount ?? 0} responses
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </Card>
      {open ? <ResponsesPanel key={open.id} form={open} canManage={club.canManage} /> : <Card><EmptyState compact title="Select a form" body="Its responses appear here." /></Card>}
      <FormBuilderDialog clubId={club.id} open={building} onClose={() => setBuilding(false)} />
    </div>
  );
}

function Profile({ club }: { club: ClubDetail }) {
  const [f, setF] = useState({
    name: club.name,
    tagline: club.tagline ?? "",
    description: club.description ?? "",
    category: club.category,
    isRecruiting: club.isRecruiting,
    links: Object.entries(club.links).map(([k, v]) => ({ k, v })),
  });
  const [advisor, setAdvisor] = useState<UserMini | null>(club.facultyAdvisor);
  const update = useApiMutation(api.clubs.update, { invalidate: [api.clubs.get, api.clubs.list], success: "Club profile saved" });
  const linksValid = f.links.every((l) => (!l.k && !l.v) || (l.k.trim() && /^https?:\/\/\S+$/.test(l.v)));

  return (
    <Card className="max-w-3xl p-5">
      <div className="grid grid-cols-2 gap-3">
        <div className="col-span-2"><InlineError error={update.error} /></div>
        <Field label="Name" required><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} disabled={!club.canManage} /></Field>
        <Field label="Category">
          <Select value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })} disabled={!club.canManage}>
            {[...new Set([...CLUB_CATEGORIES, club.category])].map((c) => <option key={c} value={c}>{humanize(c)}</option>)}
          </Select>
        </Field>
        <Field label="Tagline" className="col-span-2"><Input value={f.tagline} onChange={(e) => setF({ ...f, tagline: e.target.value })} disabled={!club.canManage} maxLength={140} /></Field>
        <Field label="Description" className="col-span-2"><Textarea value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} disabled={!club.canManage} className="min-h-32" /></Field>
        <Field label="Faculty advisor" className="col-span-2"><UserPicker value={advisor} onPick={setAdvisor} onClear={club.canManage ? () => setAdvisor(null) : undefined} /></Field>
        <div className="col-span-2">
          <div className="mb-1 text-[13px] font-medium">Links</div>
          <div className="flex flex-col gap-2">
            {f.links.map((l, i) => (
              <div key={i} className="flex gap-2">
                <Input className="w-40" value={l.k} placeholder="Instagram" onChange={(e) => setF({ ...f, links: f.links.map((x, j) => (j === i ? { ...x, k: e.target.value } : x)) })} disabled={!club.canManage} />
                <Input value={l.v} placeholder="https://…" onChange={(e) => setF({ ...f, links: f.links.map((x, j) => (j === i ? { ...x, v: e.target.value } : x)) })} disabled={!club.canManage} />
                <Button variant="ghost" onClick={() => setF({ ...f, links: f.links.filter((_, j) => j !== i) })} disabled={!club.canManage}>Remove</Button>
              </div>
            ))}
            {club.canManage && (
              <Button className="w-fit" size="sm" icon={Plus} onClick={() => setF({ ...f, links: [...f.links, { k: "", v: "" }] })}>
                Add link
              </Button>
            )}
            {!linksValid && <p className="text-xs text-danger">Each link needs a label and a full URL starting with https://</p>}
          </div>
        </div>
        <div className="col-span-2">
          <Checkbox checked={f.isRecruiting} onChange={(v) => setF({ ...f, isRecruiting: v })} disabled={!club.canManage} label="Recruiting now" hint="Shows a “Recruiting” badge on the club in the app." />
        </div>
      </div>
      {club.canManage && (
        <Button
          className="mt-4"
          variant="primary"
          icon={Save}
          pending={update.isPending}
          disabled={!f.name.trim() || !linksValid}
          onClick={() =>
            update.mutate({
              id: club.id,
              name: f.name.trim(),
              tagline: f.tagline.trim() || null,
              description: f.description.trim() || null,
              category: f.category,
              isRecruiting: f.isRecruiting,
              facultyAdvisorId: advisor?.id ?? null,
              links: Object.fromEntries(f.links.filter((l) => l.k.trim() && l.v.trim()).map((l) => [l.k.trim(), l.v.trim()])),
            })
          }
        >
          Save profile
        </Button>
      )}
      {club.upcomingEvents.length > 0 && (
        <div className="mt-6 border-t border-border pt-4">
          <div className="mb-2 text-[13px] font-medium">Upcoming events</div>
          <ul className="flex flex-col gap-1 text-[13px]">
            {club.upcomingEvents.map((e) => (
              <li key={e.id}>
                <Link className="text-brand-text hover:underline" href={`/events/${e.id}`}>{e.title}</Link> <span className="text-muted">· {fmtDateTime(e.startsAt)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Card>
  );
}
