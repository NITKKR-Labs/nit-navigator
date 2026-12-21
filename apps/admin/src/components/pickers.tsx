"use client";

import { api, type UserMini } from "@nav/contracts";
import clsx from "clsx";
import { Search, X } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useApi } from "@/lib/query";
import { useClubs, useHostels, useOrg } from "@/lib/org";
import { Avatar, Input, Select, Spinner } from "./ui";

export function useDebounced<T>(value: T, ms = 250): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = window.setTimeout(() => setV(value), ms);
    return () => window.clearTimeout(t);
  }, [value, ms]);
  return v;
}

export function SearchInput({
  value,
  onChange,
  placeholder = "Search",
  className,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  className?: string;
}) {
  return (
    <div className={clsx("relative", className ?? "w-64")}>
      <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted" />
      <Input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className="pl-8" type="search" />
    </div>
  );
}

// ───────────── Org selects ─────────────

type OrgSelectProps = {
  value: string | null | undefined;
  onChange: (id: string | null) => void;
  placeholder?: string;
  className?: string;
  required?: boolean;
  disabled?: boolean;
  /** Restrict options to this department / program / batch. */
  departmentId?: string | null;
  programId?: string | null;
  batchId?: string | null;
};

function useOrgOptions(kind: "department" | "program" | "batch" | "section", p: OrgSelectProps) {
  const { org, isPending } = useOrg();
  let options: { id: string; label: string }[] = [];
  if (org) {
    if (kind === "department") options = org.departments.map((d) => ({ id: d.id, label: `${d.code} — ${d.name}` }));
    if (kind === "program")
      options = org.programs.filter((x) => !p.departmentId || x.departmentId === p.departmentId).map((x) => ({ id: x.id, label: x.label }));
    if (kind === "batch")
      options = org.batches
        .filter((x) => (!p.departmentId || x.departmentId === p.departmentId) && (!p.programId || x.programId === p.programId))
        .map((x) => ({ id: x.id, label: x.label }));
    if (kind === "section")
      options = org.sections
        .filter(
          (x) =>
            (!p.departmentId || x.departmentId === p.departmentId) &&
            (!p.programId || x.programId === p.programId) &&
            (!p.batchId || x.batchId === p.batchId),
        )
        .map((x) => ({ id: x.id, label: x.label }));
  }
  return { options, isPending };
}

export function OrgSelect({ kind, ...p }: OrgSelectProps & { kind: "department" | "program" | "batch" | "section" }) {
  const { options, isPending } = useOrgOptions(kind, p);
  const ph = p.placeholder ?? { department: "Any department", program: "Any programme", batch: "Any batch", section: "Any section" }[kind];
  return (
    <Select
      value={p.value ?? ""}
      onChange={(e) => p.onChange(e.target.value || null)}
      className={p.className}
      required={p.required}
      disabled={p.disabled || isPending}
    >
      <option value="">{isPending ? "Loading…" : ph}</option>
      {options.map((o) => (
        <option key={o.id} value={o.id}>
          {o.label}
        </option>
      ))}
    </Select>
  );
}

export function ClubSelect({ value, onChange, placeholder = "Select a club", className }: { value: string | null | undefined; onChange: (id: string | null) => void; placeholder?: string; className?: string }) {
  const q = useClubs();
  return (
    <Select value={value ?? ""} onChange={(e) => onChange(e.target.value || null)} className={className} disabled={q.isPending}>
      <option value="">{q.isPending ? "Loading…" : placeholder}</option>
      {q.data?.map((c) => (
        <option key={c.id} value={c.id}>
          {c.name}
        </option>
      ))}
    </Select>
  );
}

export function HostelSelect({
  value,
  onChange,
  placeholder = "Select a hostel",
  className,
}: {
  value: string | null | undefined;
  onChange: (v: string | null) => void;
  placeholder?: string;
  className?: string;
}) {
  const q = useHostels();
  const list = q.data ?? [];
  return (
    <Select value={value ?? ""} onChange={(e) => onChange(e.target.value || null)} className={className} disabled={q.isPending}>
      <option value="">{q.isPending ? "Loading…" : placeholder}</option>
      {value && !list.includes(value) && <option value={value}>{value}</option>}
      {list.map((h) => (
        <option key={h} value={h}>
          {h}
        </option>
      ))}
    </Select>
  );
}

/** Multi-select as a wrap of toggle chips. Best for ≤ 30 options. */
export function ChipMultiSelect<T extends string | number>({
  options,
  value,
  onChange,
  empty = "Nothing to choose from",
}: {
  options: { value: T; label: ReactNode }[];
  value: T[];
  onChange: (v: T[]) => void;
  empty?: string;
}) {
  if (options.length === 0) return <p className="text-xs text-muted">{empty}</p>;
  return (
    <div className="flex flex-wrap gap-1.5">
      {options.map((o) => {
        const on = value.includes(o.value);
        return (
          <button
            type="button"
            key={String(o.value)}
            aria-pressed={on}
            onClick={() => onChange(on ? value.filter((v) => v !== o.value) : [...value, o.value])}
            className={clsx(
              "h-7 rounded-full border px-2.5 text-[12.5px] font-medium transition-colors",
              on ? "border-brand bg-brand text-white" : "border-border bg-surface text-muted hover:text-fg",
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

// ───────────── User picker ─────────────

/**
 * Type-ahead over `api.users.search`. Calls `onPick` with the chosen user.
 * Show the chosen user yourself (or use `value` for a single-select display).
 */
export function UserPicker({
  onPick,
  placeholder = "Search people by name, email or roll no.",
  value,
  onClear,
  exclude = [],
  autoFocus,
}: {
  onPick: (u: UserMini) => void;
  placeholder?: string;
  value?: UserMini | null;
  onClear?: () => void;
  exclude?: string[];
  autoFocus?: boolean;
}) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(0);
  const dq = useDebounced(q.trim(), 220);
  const wrap = useRef<HTMLDivElement>(null);
  const res = useApi(api.users.search, dq.length >= 2 ? { q: dq, limit: 12 } : null);
  const items = (res.data ?? []).filter((u) => !exclude.includes(u.id));

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (wrap.current && !wrap.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, []);

  if (value) {
    return (
      <div className="flex h-9 items-center gap-2 rounded-[8px] border border-border bg-surface px-2">
        <Avatar name={value.name} url={value.avatarUrl} size={22} />
        <span className="min-w-0 flex-1 truncate text-sm">
          {value.name}
          {value.subtitle && <span className="ml-1.5 text-xs text-muted">{value.subtitle}</span>}
        </span>
        {onClear && (
          <button type="button" onClick={onClear} aria-label="Clear" className="text-muted hover:text-fg">
            <X className="size-4" />
          </button>
        )}
      </div>
    );
  }

  const pick = (u: UserMini) => {
    onPick(u);
    setQ("");
    setOpen(false);
  };

  return (
    <div ref={wrap} className="relative">
      <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted" />
      <Input
        value={q}
        autoFocus={autoFocus}
        placeholder={placeholder}
        className="pl-8"
        role="combobox"
        aria-expanded={open}
        onChange={(e) => {
          setQ(e.target.value);
          setOpen(true);
          setHi(0);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setHi((h) => Math.min(h + 1, items.length - 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setHi((h) => Math.max(h - 1, 0));
          } else if (e.key === "Enter" && items[hi]) {
            e.preventDefault();
            pick(items[hi]);
          }
        }}
      />
      {open && dq.length >= 2 && (
        <div className="anim-pop absolute top-full right-0 left-0 z-[75] mt-1 max-h-72 overflow-y-auto rounded-[10px] border border-border bg-surface p-1 shadow-xl shadow-black/15" role="listbox">
          {res.isPending ? (
            <div className="flex items-center gap-2 px-3 py-2 text-[13px] text-muted">
              <Spinner /> Searching…
            </div>
          ) : res.isError ? (
            <div className="px-3 py-2 text-[13px] text-danger">{res.error.message}</div>
          ) : items.length === 0 ? (
            <div className="px-3 py-2 text-[13px] text-muted">No one matches “{dq}”.</div>
          ) : (
            items.map((u, i) => (
              <button
                type="button"
                key={u.id}
                role="option"
                aria-selected={i === hi}
                onMouseEnter={() => setHi(i)}
                onClick={() => pick(u)}
                className={clsx("flex w-full items-center gap-2.5 rounded-[6px] px-2 py-1.5 text-left", i === hi && "bg-fg/5")}
              >
                <Avatar name={u.name} url={u.avatarUrl} size={24} />
                <span className="min-w-0">
                  <span className="block truncate text-[13px] font-medium">{u.name}</span>
                  {u.subtitle && <span className="block truncate text-xs text-muted">{u.subtitle}</span>}
                </span>
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}

/** Multiple users as removable chips plus a picker. */
export function MultiUserPicker({ value, onChange, placeholder }: { value: UserMini[]; onChange: (v: UserMini[]) => void; placeholder?: string }) {
  return (
    <div className="flex flex-col gap-2">
      {value.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {value.map((u) => (
            <span key={u.id} className="inline-flex h-7 items-center gap-1.5 rounded-full border border-border bg-bg pr-1 pl-1">
              <Avatar name={u.name} url={u.avatarUrl} size={20} />
              <span className="text-[12.5px]">{u.name}</span>
              <button type="button" aria-label={`Remove ${u.name}`} onClick={() => onChange(value.filter((x) => x.id !== u.id))} className="rounded-full p-0.5 text-muted hover:text-fg">
                <X className="size-3.5" />
              </button>
            </span>
          ))}
        </div>
      )}
      <UserPicker placeholder={placeholder} exclude={value.map((u) => u.id)} onPick={(u) => onChange([...value, u])} />
    </div>
  );
}

// ───────────── Map pickers ─────────────

export function BuildingSelect({ value, onChange, placeholder = "Select a building", className }: { value: string | null | undefined; onChange: (id: string | null) => void; placeholder?: string; className?: string }) {
  const q = useApi(api.map.buildings, undefined, { staleTime: 600_000 });
  return (
    <Select value={value ?? ""} onChange={(e) => onChange(e.target.value || null)} className={className} disabled={q.isPending}>
      <option value="">{q.isPending ? "Loading…" : placeholder}</option>
      {q.data?.map((b) => (
        <option key={b.id} value={b.id}>
          {b.code} — {b.name}
        </option>
      ))}
    </Select>
  );
}

export function RoomSelect({
  value,
  onChange,
  buildingId,
  placeholder = "No room",
  className,
}: {
  value: string | null | undefined;
  onChange: (id: string | null) => void;
  buildingId?: string | null;
  placeholder?: string;
  className?: string;
}) {
  const q = useApi(api.map.rooms, buildingId ? { buildingId } : {}, { staleTime: 600_000 });
  return (
    <Select value={value ?? ""} onChange={(e) => onChange(e.target.value || null)} className={className} disabled={q.isPending}>
      <option value="">{q.isPending ? "Loading…" : placeholder}</option>
      {q.data?.map((r) => (
        <option key={r.id} value={r.id}>
          {r.building.code} · {r.code}
          {r.name ? ` — ${r.name}` : ""}
          {r.capacity ? ` (${r.capacity})` : ""}
        </option>
      ))}
    </Select>
  );
}
