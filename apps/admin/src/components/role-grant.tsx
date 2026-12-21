"use client";

import type { Role, ScopeType } from "@nav/contracts";
import { ROLE_LABELS, ROLES } from "@nav/core";
import { Plus } from "lucide-react";
import { useState } from "react";
import { ClubSelect, HostelSelect, OrgSelect } from "./pickers";
import { Button, Field, Select } from "./ui";

export type GrantDraft = { role: Role; scopeType: ScopeType; scopeId: string | null; scopeKey: string | null };

const SCOPE_LABEL: Record<ScopeType, string> = {
  institute: "Whole institute",
  department: "Department",
  program: "Programme",
  batch: "Batch",
  section: "Section",
  club: "Club",
  placement: "Placement cell",
  hostel: "Hostel",
};

/** Sensible scope choices for each role, first one is the default. */
const SCOPES_FOR: Record<Role, ScopeType[]> = {
  super_admin: ["institute"],
  dept_admin: ["department", "institute"],
  faculty: ["department", "institute"],
  placement_coordinator: ["placement", "institute", "department"],
  club_coordinator: ["club"],
  class_rep: ["section", "batch"],
  hostel_warden: ["hostel"],
  student: ["institute"],
};

/** Role + scope picker. Scope options come from the org tree, clubs and hostels. */
export function RoleGrantForm({ onSubmit, pending, submitLabel = "Grant role" }: { onSubmit: (g: GrantDraft) => void; pending?: boolean; submitLabel?: string }) {
  const [role, setRole] = useState<Role>("faculty");
  const [scopeType, setScopeType] = useState<ScopeType>("department");
  const [scopeId, setScopeId] = useState<string | null>(null);
  const [scopeKey, setScopeKey] = useState<string | null>(null);

  const needsId = ["department", "program", "batch", "section", "club"].includes(scopeType);
  const needsKey = scopeType === "hostel";
  const ready = (!needsId || !!scopeId) && (!needsKey || !!scopeKey);

  return (
    <div className="flex flex-wrap items-end gap-2">
      <Field label="Role" className="w-48">
        <Select
          value={role}
          onChange={(e) => {
            const r = e.target.value as Role;
            setRole(r);
            setScopeType(SCOPES_FOR[r][0]!);
            setScopeId(null);
            setScopeKey(null);
          }}
        >
          {ROLES.map((r) => (
            <option key={r} value={r}>
              {ROLE_LABELS[r]}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Scope" className="w-40">
        <Select
          value={scopeType}
          onChange={(e) => {
            setScopeType(e.target.value as ScopeType);
            setScopeId(null);
            setScopeKey(null);
          }}
        >
          {SCOPES_FOR[role].map((s) => (
            <option key={s} value={s}>
              {SCOPE_LABEL[s]}
            </option>
          ))}
        </Select>
      </Field>
      {needsId && (
        <Field label={SCOPE_LABEL[scopeType]} className="min-w-56 flex-1">
          {scopeType === "club" ? (
            <ClubSelect value={scopeId} onChange={setScopeId} />
          ) : (
            <OrgSelect kind={scopeType as "department" | "program" | "batch" | "section"} value={scopeId} onChange={setScopeId} placeholder={`Choose ${SCOPE_LABEL[scopeType].toLowerCase()}`} />
          )}
        </Field>
      )}
      {needsKey && (
        <Field label="Hostel" className="min-w-44 flex-1">
          <HostelSelect value={scopeKey} onChange={setScopeKey} />
        </Field>
      )}
      <Button
        variant="primary"
        icon={Plus}
        pending={pending}
        disabled={!ready}
        onClick={() => onSubmit({ role, scopeType, scopeId: needsId ? scopeId : null, scopeKey: needsKey ? scopeKey : null })}
      >
        {submitLabel}
      </Button>
    </div>
  );
}

export function scopeText(g: { scopeType: string; scopeLabel?: string | null; scopeKey?: string | null }): string {
  if (g.scopeType === "institute") return "Whole institute";
  return g.scopeLabel ?? g.scopeKey ?? SCOPE_LABEL[g.scopeType as ScopeType] ?? g.scopeType;
}
