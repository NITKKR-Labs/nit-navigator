"use client";

import type { Role } from "@nav/contracts";
import { ROLE_LABELS, ROLES } from "@nav/core";
import { Plus, X, Users } from "lucide-react";
import { useState } from "react";
import { useClubs, useOrg } from "@/lib/org";
import { ClubSelect, HostelSelect, OrgSelect } from "./pickers";
import { Button, Select } from "./ui";

export type AudienceScope = "institute" | "department" | "program" | "batch" | "section" | "club" | "hostel" | "role";
export type AudienceValue = { scopeType: AudienceScope; scopeId: string | null; scopeKey: string | null };

const SCOPE_LABELS: Record<AudienceScope, string> = {
  institute: "Whole institute",
  department: "Department",
  program: "Programme",
  batch: "Batch",
  section: "Section",
  club: "Club members",
  hostel: "Hostel residents",
  role: "Everyone with a role",
};

/** Human label for an audience entry, using the org tree and clubs list. */
export function useAudienceLabel() {
  const { org } = useOrg();
  const clubs = useClubs();
  return (a: AudienceValue): string => {
    switch (a.scopeType) {
      case "institute":
        return "Whole institute";
      case "club":
        return clubs.data?.find((c) => c.id === a.scopeId)?.name ?? "Club";
      case "hostel":
        return a.scopeKey ?? "Hostel";
      case "role":
        return `All ${ROLE_LABELS[a.scopeKey as Role] ?? a.scopeKey}s`.replace(/ss$/, "s");
      default:
        return org?.labelFor(a.scopeType, a.scopeId) ?? SCOPE_LABELS[a.scopeType];
    }
  };
}

/**
 * Builds a list of audience scopes. An empty list means everyone. Each row picks a scope type and
 * then the matching department / programme / batch / section / club / hostel / role.
 */
export function AudienceBuilder({ value, onChange }: { value: AudienceValue[]; onChange: (v: AudienceValue[]) => void }) {
  const [type, setType] = useState<AudienceScope>("department");
  const [scopeId, setScopeId] = useState<string | null>(null);
  const [scopeKey, setScopeKey] = useState<string | null>(null);
  const [dept, setDept] = useState<string | null>(null);
  const label = useAudienceLabel();

  const needsId = ["department", "program", "batch", "section", "club"].includes(type);
  const needsKey = type === "hostel" || type === "role";
  const ready = type === "institute" || (needsId && !!scopeId) || (needsKey && !!scopeKey);

  const add = () => {
    if (!ready) return;
    const entry: AudienceValue = { scopeType: type, scopeId: needsId ? scopeId : null, scopeKey: needsKey ? scopeKey : null };
    const dup = value.some((v) => v.scopeType === entry.scopeType && v.scopeId === entry.scopeId && v.scopeKey === entry.scopeKey);
    if (!dup) onChange(type === "institute" ? [entry] : [...value.filter((v) => v.scopeType !== "institute"), entry]);
    setScopeId(null);
    setScopeKey(null);
  };

  return (
    <div className="rounded-[10px] border border-border bg-bg/60 p-3">
      <div className="mb-2.5 flex flex-wrap gap-1.5">
        {value.length === 0 ? (
          <span className="inline-flex items-center gap-1.5 text-[13px] text-muted">
            <Users className="size-4" /> No audience chosen: visible to everyone on campus.
          </span>
        ) : (
          value.map((a, i) => (
            <span key={i} className="inline-flex h-7 items-center gap-1.5 rounded-full border border-brand/30 bg-brand/[0.07] pr-1 pl-2.5 text-[12.5px] font-medium text-brand-text">
              <span className="text-[11px] font-normal opacity-75">{SCOPE_LABELS[a.scopeType]}</span>
              {a.scopeType !== "institute" && label(a)}
              <button type="button" aria-label="Remove audience" onClick={() => onChange(value.filter((_, j) => j !== i))} className="rounded-full p-0.5 hover:bg-brand/15">
                <X className="size-3.5" />
              </button>
            </span>
          ))
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Select
          className="w-44"
          value={type}
          onChange={(e) => {
            setType(e.target.value as AudienceScope);
            setScopeId(null);
            setScopeKey(null);
          }}
          aria-label="Audience type"
        >
          {(Object.keys(SCOPE_LABELS) as AudienceScope[]).map((k) => (
            <option key={k} value={k}>
              {SCOPE_LABELS[k]}
            </option>
          ))}
        </Select>
        {(type === "program" || type === "batch" || type === "section") && (
          <OrgSelect kind="department" value={dept} onChange={setDept} className="w-40" placeholder="All departments" />
        )}
        {type === "department" && <OrgSelect kind="department" value={scopeId} onChange={setScopeId} className="w-64" placeholder="Choose department" />}
        {type === "program" && <OrgSelect kind="program" departmentId={dept} value={scopeId} onChange={setScopeId} className="w-64" placeholder="Choose programme" />}
        {type === "batch" && <OrgSelect kind="batch" departmentId={dept} value={scopeId} onChange={setScopeId} className="w-64" placeholder="Choose batch" />}
        {type === "section" && <OrgSelect kind="section" departmentId={dept} value={scopeId} onChange={setScopeId} className="w-72" placeholder="Choose section" />}
        {type === "club" && <ClubSelect value={scopeId} onChange={setScopeId} className="w-64" />}
        {type === "hostel" && <HostelSelect value={scopeKey} onChange={setScopeKey} className="w-52" />}
        {type === "role" && (
          <Select className="w-56" value={scopeKey ?? ""} onChange={(e) => setScopeKey(e.target.value || null)}>
            <option value="">Choose role</option>
            {ROLES.map((r) => (
              <option key={r} value={r}>
                {ROLE_LABELS[r]}
              </option>
            ))}
          </Select>
        )}
        <Button size="md" icon={Plus} onClick={add} disabled={!ready}>
          Add
        </Button>
      </div>
    </div>
  );
}
