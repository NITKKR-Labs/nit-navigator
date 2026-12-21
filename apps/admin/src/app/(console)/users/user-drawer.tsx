"use client";

import { api, type AdminUserView } from "@nav/contracts";
import { ROLE_LABELS } from "@nav/core";
import { Save, ShieldPlus, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Dialog, Drawer, ConfirmButton } from "@/components/overlay";
import { HostelSelect, OrgSelect } from "@/components/pickers";
import { RoleGrantForm, scopeText, type GrantDraft } from "@/components/role-grant";
import { Avatar, Button, Field, InlineError, Input, KeyValue, Pill, QueryState, SectionTitle, Select, StatusPill } from "@/components/ui";
import { fmtDateTime, fmtRelative } from "@/lib/format";
import { useApi, useApiMutation } from "@/lib/query";

type Draft = {
  name: string;
  rollNo: string;
  employeeId: string;
  departmentId: string | null;
  programId: string | null;
  batchId: string | null;
  sectionId: string | null;
  hostel: string | null;
  status: "active" | "disabled";
};

function toDraft(u: AdminUserView): Draft {
  return {
    name: u.name,
    rollNo: u.rollNo ?? "",
    employeeId: u.employeeId ?? "",
    departmentId: u.department?.id ?? null,
    programId: u.program?.id ?? null,
    batchId: u.batch?.id ?? null,
    sectionId: u.section?.id ?? null,
    hostel: u.hostel,
    status: u.status,
  };
}

export function UserDrawer({ id, onClose }: { id: string | null; onClose: () => void }) {
  const q = useApi(api.admin.user, id ? { id } : null);
  return (
    <Drawer
      open={!!id}
      onClose={onClose}
      width={620}
      title={q.data?.name ?? "Person"}
      sub={q.data?.email}
    >
      <QueryState query={q}>{(u) => <UserDetail key={u.id + u.roles.length} user={u} />}</QueryState>
    </Drawer>
  );
}

function UserDetail({ user }: { user: AdminUserView }) {
  const [draft, setDraft] = useState<Draft>(() => toDraft(user));
  useEffect(() => setDraft(toDraft(user)), [user]);
  const dirty = JSON.stringify(draft) !== JSON.stringify(toDraft(user));
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setDraft((d) => ({ ...d, [k]: v }));

  const invalidate = [api.admin.user, api.admin.users];
  const update = useApiMutation(api.admin.updateUser, { invalidate, success: "Saved" });
  const grant = useApiMutation(api.admin.grantRole, { invalidate, success: (g) => `Granted ${ROLE_LABELS[g.role]}` });
  const revoke = useApiMutation(api.admin.revokeRole, { invalidate, success: "Role revoked" });

  const save = () =>
    update.mutate({
      id: user.id,
      name: draft.name.trim(),
      rollNo: draft.rollNo.trim() || null,
      employeeId: draft.employeeId.trim() || null,
      departmentId: draft.departmentId,
      programId: draft.programId,
      batchId: draft.batchId,
      sectionId: draft.sectionId,
      hostel: draft.hostel,
      status: draft.status,
    });

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center gap-3">
        <Avatar name={user.name} size={44} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="truncate text-base font-semibold">{user.name}</span>
            <StatusPill status={user.status} />
          </div>
          <div className="text-[13px] text-muted">
            Joined {fmtDateTime(user.createdAt)} · last seen {user.lastSeenAt ? fmtRelative(user.lastSeenAt) : "never"}
          </div>
        </div>
      </div>

      <section>
        <SectionTitle>Roles</SectionTitle>
        <div className="overflow-hidden rounded-[10px] border border-border">
          {user.roles.length === 0 ? (
            <p className="px-3 py-3 text-[13px] text-muted">No roles. Grant one below.</p>
          ) : (
            user.roles.map((r) => (
              <div key={r.id} className="flex items-center gap-3 border-b border-border/70 px-3 py-2 last:border-0">
                <Pill tone={r.role === "super_admin" ? "accent" : r.role === "student" ? "neutral" : "brand"}>{ROLE_LABELS[r.role]}</Pill>
                <span className="flex-1 truncate text-[13px] text-muted">{scopeText(r)}</span>
                <ConfirmButton
                  size="sm"
                  variant="ghost"
                  icon={X}
                  message={`Revoke ${ROLE_LABELS[r.role]} (${scopeText(r)}) from ${user.name}?`}
                  confirmLabel="Revoke"
                  pending={revoke.isPending && revoke.variables?.id === r.id}
                  onConfirm={() => revoke.mutate({ id: r.id })}
                >
                  Revoke
                </ConfirmButton>
              </div>
            ))
          )}
        </div>
        <div className="mt-3 rounded-[10px] border border-dashed border-border p-3">
          <div className="mb-2 flex items-center gap-1.5 text-[13px] font-medium">
            <ShieldPlus className="size-4 text-muted" /> Grant a role
          </div>
          <RoleGrantForm pending={grant.isPending} onSubmit={(g) => grant.mutate({ id: user.id, ...g })} />
        </div>
      </section>

      <section>
        <SectionTitle>Details</SectionTitle>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Full name" className="col-span-2" required>
            <Input value={draft.name} onChange={(e) => set("name", e.target.value)} />
          </Field>
          <Field label="Roll no.">
            <Input value={draft.rollNo} onChange={(e) => set("rollNo", e.target.value)} />
          </Field>
          <Field label="Employee ID">
            <Input value={draft.employeeId} onChange={(e) => set("employeeId", e.target.value)} />
          </Field>
          <Field label="Department">
            <OrgSelect kind="department" value={draft.departmentId} placeholder="None" onChange={(v) => setDraft((d) => ({ ...d, departmentId: v, programId: null, batchId: null, sectionId: null }))} />
          </Field>
          <Field label="Programme">
            <OrgSelect kind="program" departmentId={draft.departmentId} value={draft.programId} placeholder="None" onChange={(v) => setDraft((d) => ({ ...d, programId: v, batchId: null, sectionId: null }))} />
          </Field>
          <Field label="Batch">
            <OrgSelect kind="batch" departmentId={draft.departmentId} programId={draft.programId} value={draft.batchId} placeholder="None" onChange={(v) => setDraft((d) => ({ ...d, batchId: v, sectionId: null }))} />
          </Field>
          <Field label="Section">
            <OrgSelect kind="section" batchId={draft.batchId} programId={draft.programId} departmentId={draft.departmentId} value={draft.sectionId} placeholder="None" onChange={(v) => set("sectionId", v)} />
          </Field>
          <Field label="Hostel">
            <HostelSelect value={draft.hostel} onChange={(v) => set("hostel", v)} placeholder="Day scholar / none" />
          </Field>
          <Field label="Account status" hint={draft.status === "disabled" ? "Disabled accounts can't sign in." : undefined}>
            <Select value={draft.status} onChange={(e) => set("status", e.target.value as Draft["status"])}>
              <option value="active">Active</option>
              <option value="disabled">Disabled</option>
            </Select>
          </Field>
        </div>
        <div className="mt-3 flex items-center gap-2">
          <Button variant="primary" icon={Save} onClick={save} pending={update.isPending} disabled={!dirty || !draft.name.trim()}>
            Save changes
          </Button>
          {dirty && (
            <Button variant="ghost" onClick={() => setDraft(toDraft(user))}>
              Discard
            </Button>
          )}
        </div>
      </section>

      <section>
        <SectionTitle>Contact</SectionTitle>
        <KeyValue
          items={[
            ["Email", user.email],
            ["Phone", user.phone ?? "—"],
          ]}
        />
      </section>
    </div>
  );
}

export function CreateUserDialog({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: (u: AdminUserView) => void }) {
  const empty = { email: "", name: "", rollNo: "", employeeId: "", departmentId: null as string | null, programId: null as string | null, batchId: null as string | null, sectionId: null as string | null, hostel: null as string | null };
  const [d, setD] = useState(empty);
  const [roles, setRoles] = useState<GrantDraft[]>([]);
  const create = useApiMutation(api.admin.createUser, {
    invalidate: [api.admin.users],
    success: (u) => `Added ${u.name}`,
    silent: true,
    onSuccess: (u) => {
      setD(empty);
      setRoles([]);
      onClose();
      onCreated(u);
    },
  });
  const valid = /\S+@\S+\.\S+/.test(d.email) && d.name.trim();
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Add a person"
      description="They can sign in with this Google account straight away."
      size="lg"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="primary"
            pending={create.isPending}
            disabled={!valid}
            onClick={() =>
              create.mutate({
                email: d.email.trim(),
                name: d.name.trim(),
                rollNo: d.rollNo.trim() || null,
                employeeId: d.employeeId.trim() || null,
                departmentId: d.departmentId,
                programId: d.programId,
                batchId: d.batchId,
                sectionId: d.sectionId,
                hostel: d.hostel,
                roles,
              })
            }
          >
            Add person
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <InlineError error={create.error} />
        <div className="grid grid-cols-2 gap-3">
          <Field label="Institute email" required>
            <Input type="email" value={d.email} onChange={(e) => setD({ ...d, email: e.target.value })} placeholder="name@nitkkr.ac.in" />
          </Field>
          <Field label="Full name" required>
            <Input value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} />
          </Field>
          <Field label="Roll no." hint="Students">
            <Input value={d.rollNo} onChange={(e) => setD({ ...d, rollNo: e.target.value })} />
          </Field>
          <Field label="Employee ID" hint="Faculty and staff">
            <Input value={d.employeeId} onChange={(e) => setD({ ...d, employeeId: e.target.value })} />
          </Field>
          <Field label="Department">
            <OrgSelect kind="department" value={d.departmentId} placeholder="None" onChange={(v) => setD({ ...d, departmentId: v, programId: null, batchId: null, sectionId: null })} />
          </Field>
          <Field label="Programme">
            <OrgSelect kind="program" departmentId={d.departmentId} value={d.programId} placeholder="None" onChange={(v) => setD({ ...d, programId: v, batchId: null, sectionId: null })} />
          </Field>
          <Field label="Batch">
            <OrgSelect kind="batch" departmentId={d.departmentId} programId={d.programId} value={d.batchId} placeholder="None" onChange={(v) => setD({ ...d, batchId: v, sectionId: null })} />
          </Field>
          <Field label="Section">
            <OrgSelect kind="section" batchId={d.batchId} programId={d.programId} departmentId={d.departmentId} value={d.sectionId} placeholder="None" onChange={(v) => setD({ ...d, sectionId: v })} />
          </Field>
          <Field label="Hostel">
            <HostelSelect value={d.hostel} onChange={(v) => setD({ ...d, hostel: v })} placeholder="None" />
          </Field>
        </div>
        <div>
          <SectionTitle>Roles</SectionTitle>
          {roles.length > 0 && (
            <div className="mb-2 flex flex-wrap gap-1.5">
              {roles.map((r, i) => (
                <Pill key={i} tone="brand">
                  {ROLE_LABELS[r.role]} · {r.scopeType}
                  <button aria-label="Remove" onClick={() => setRoles(roles.filter((_, j) => j !== i))}>
                    <X className="size-3" />
                  </button>
                </Pill>
              ))}
            </div>
          )}
          <RoleGrantForm submitLabel="Add role" onSubmit={(g) => setRoles([...roles, g])} />
          <p className="mt-1.5 text-xs text-muted">Leave empty to add a student.</p>
        </div>
      </div>
    </Dialog>
  );
}
