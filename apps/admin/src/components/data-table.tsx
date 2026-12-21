"use client";

import clsx from "clsx";
import { ArrowDown, ArrowUp } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import { EmptyState, ErrorState, LoadingBlock } from "./ui";

export type Column<T> = {
  key: string;
  header: ReactNode;
  cell: (row: T) => ReactNode;
  /** Provide to make the column sortable client-side. */
  sort?: (row: T) => string | number | null | undefined;
  className?: string;
  headerClassName?: string;
  align?: "left" | "right" | "center";
  width?: number | string;
};

type Selection = {
  selected: Set<string>;
  onChange: (next: Set<string>) => void;
  /** Rows that can't be selected (e.g. withdrawn applications). */
  isSelectable?: (id: string) => boolean;
};

/**
 * Dense, sticky-header table with loading / error / empty states, optional client-side sorting,
 * row click and multi-select. Pass `rows` undefined while loading.
 */
export function DataTable<T>({
  rows,
  columns,
  rowKey,
  loading,
  error,
  onRetry,
  empty,
  onRowClick,
  activeKey,
  selection,
  maxHeight = "calc(100vh - 230px)",
  footer,
  dense,
}: {
  rows: T[] | undefined;
  columns: Column<T>[];
  rowKey: (row: T) => string;
  loading?: boolean;
  error?: unknown;
  onRetry?: () => void;
  empty?: ReactNode;
  onRowClick?: (row: T) => void;
  activeKey?: string | null;
  selection?: Selection;
  maxHeight?: string | number;
  footer?: ReactNode;
  dense?: boolean;
}) {
  const [sort, setSort] = useState<{ key: string; dir: 1 | -1 } | null>(null);

  const sorted = useMemo(() => {
    if (!rows || !sort) return rows;
    const col = columns.find((c) => c.key === sort.key);
    if (!col?.sort) return rows;
    const get = col.sort;
    return [...rows].sort((a, b) => {
      const va = get(a);
      const vb = get(b);
      if (va == null && vb == null) return 0;
      if (va == null) return 1;
      if (vb == null) return -1;
      if (typeof va === "number" && typeof vb === "number") return (va - vb) * sort.dir;
      return String(va).localeCompare(String(vb), "en", { numeric: true }) * sort.dir;
    });
  }, [rows, sort, columns]);

  const selectableIds = useMemo(
    () => (selection && rows ? rows.map(rowKey).filter((id) => selection.isSelectable?.(id) ?? true) : []),
    [selection, rows, rowKey],
  );
  const allSelected = selection && selectableIds.length > 0 && selectableIds.every((id) => selection.selected.has(id));

  const pad = dense ? "px-3 py-1.5" : "px-3 py-2.5";

  return (
    <div className="overflow-hidden rounded-[10px] border border-border bg-surface">
      <div className="overflow-auto" style={{ maxHeight }}>
        <table className="w-full border-separate border-spacing-0 text-[13px]">
          <thead>
            <tr>
              {selection && (
                <th className="sticky top-0 z-10 w-9 border-b border-border bg-surface px-3 py-2 text-left">
                  <input
                    type="checkbox"
                    aria-label="Select all"
                    className="size-4 accent-[var(--nav-brand)]"
                    checked={!!allSelected}
                    disabled={!rows?.length}
                    onChange={(e) => selection.onChange(e.target.checked ? new Set(selectableIds) : new Set())}
                  />
                </th>
              )}
              {columns.map((c) => {
                const active = sort?.key === c.key;
                return (
                  <th
                    key={c.key}
                    style={{ width: c.width }}
                    className={clsx(
                      "sticky top-0 z-10 border-b border-border bg-surface px-3 py-2 text-[12px] font-medium whitespace-nowrap text-muted",
                      c.align === "right" ? "text-right" : c.align === "center" ? "text-center" : "text-left",
                      c.headerClassName,
                    )}
                    aria-sort={active ? (sort!.dir === 1 ? "ascending" : "descending") : undefined}
                  >
                    {c.sort ? (
                      <button
                        type="button"
                        className={clsx("inline-flex items-center gap-1 hover:text-fg", active && "text-fg")}
                        onClick={() => setSort((s) => (s?.key === c.key ? (s.dir === 1 ? { key: c.key, dir: -1 } : null) : { key: c.key, dir: 1 }))}
                      >
                        {c.header}
                        {active && (sort!.dir === 1 ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" />)}
                      </button>
                    ) : (
                      c.header
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {sorted?.map((row) => {
              const id = rowKey(row);
              const isSel = selection?.selected.has(id);
              return (
                <tr
                  key={id}
                  onClick={onRowClick ? () => onRowClick(row) : undefined}
                  className={clsx(
                    "group",
                    onRowClick && "cursor-pointer",
                    activeKey === id ? "bg-brand/[0.06]" : isSel ? "bg-accent/[0.08]" : onRowClick && "hover:bg-fg/[0.025]",
                  )}
                >
                  {selection && (
                    <td className={clsx("border-b border-border/70", pad)} onClick={(e) => e.stopPropagation()}>
                      <input
                        type="checkbox"
                        aria-label="Select row"
                        className="size-4 accent-[var(--nav-brand)]"
                        checked={!!isSel}
                        disabled={selection.isSelectable ? !selection.isSelectable(id) : false}
                        onChange={(e) => {
                          const next = new Set(selection.selected);
                          if (e.target.checked) next.add(id);
                          else next.delete(id);
                          selection.onChange(next);
                        }}
                      />
                    </td>
                  )}
                  {columns.map((c) => (
                    <td
                      key={c.key}
                      className={clsx(
                        "border-b border-border/70 align-middle",
                        pad,
                        c.align === "right" ? "text-right tabular-nums" : c.align === "center" ? "text-center" : "text-left",
                        c.className,
                      )}
                    >
                      {c.cell(row)}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
        {loading || (!rows && !error) ? (
          <LoadingBlock />
        ) : error ? (
          <ErrorState error={error} onRetry={onRetry} compact />
        ) : rows && rows.length === 0 ? (
          (empty ?? <EmptyState title="Nothing here yet" compact />)
        ) : null}
      </div>
      {footer && <div className="flex items-center gap-3 border-t border-border px-3 py-2 text-[13px] text-muted">{footer}</div>}
    </div>
  );
}
