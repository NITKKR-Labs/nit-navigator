"use client";

import { api, type OrgTree } from "@nav/contracts";
import { useMemo } from "react";
import { useApi } from "./query";

export type FlatSection = {
  id: string;
  name: string;
  /** "CSE · B.Tech 2027 · A" */
  label: string;
  batchId: string;
  programId: string;
  departmentId: string;
};

export type OrgIndex = {
  tree: OrgTree;
  departments: { id: string; code: string; name: string }[];
  programs: { id: string; code: string; name: string; departmentId: string; label: string }[];
  batches: { id: string; name: string; programId: string; departmentId: string; graduationYear: number; label: string }[];
  sections: FlatSection[];
  graduationYears: number[];
  labelFor: (type: string, id: string | null | undefined) => string | null;
};

export function indexOrg(tree: OrgTree): OrgIndex {
  const departments: OrgIndex["departments"] = [];
  const programs: OrgIndex["programs"] = [];
  const batches: OrgIndex["batches"] = [];
  const sections: FlatSection[] = [];
  const years = new Set<number>();
  for (const d of tree.departments) {
    departments.push({ id: d.id, code: d.code, name: d.name });
    for (const p of d.programs) {
      programs.push({ id: p.id, code: p.code, name: p.name, departmentId: d.id, label: `${d.code} · ${p.name}` });
      for (const b of p.batches) {
        years.add(b.graduationYear);
        const bLabel = `${d.code} · ${p.code} · ${b.name}`;
        batches.push({ id: b.id, name: b.name, programId: p.id, departmentId: d.id, graduationYear: b.graduationYear, label: bLabel });
        for (const s of b.sections) {
          sections.push({ id: s.id, name: s.name, label: `${bLabel} · ${s.name}`, batchId: b.id, programId: p.id, departmentId: d.id });
        }
      }
    }
  }
  const byId = new Map<string, string>();
  for (const d of departments) byId.set(d.id, `${d.code} — ${d.name}`);
  for (const p of programs) byId.set(p.id, p.label);
  for (const b of batches) byId.set(b.id, b.label);
  for (const s of sections) byId.set(s.id, s.label);
  return {
    tree,
    departments,
    programs,
    batches,
    sections,
    graduationYears: [...years].sort(),
    labelFor: (_type, id) => (id ? (byId.get(id) ?? null) : null),
  };
}

/** The org tree, indexed for pickers. Cached for 10 minutes. */
export function useOrg() {
  const q = useApi(api.org.tree, undefined, { staleTime: 600_000 });
  const index = useMemo(() => (q.data ? indexOrg(q.data) : null), [q.data]);
  return { ...q, org: index };
}

export function useClubs() {
  return useApi(api.clubs.list, undefined, { staleTime: 300_000 });
}

export function useHostels() {
  return useApi(api.hostel.hostels, undefined, { staleTime: 600_000 });
}
