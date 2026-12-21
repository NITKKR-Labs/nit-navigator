"use client";

import { api, type MealView } from "@nav/contracts";
import { addDays, campusDate, isoWeekday } from "@nav/core";
import clsx from "clsx";
import { ChevronLeft, ChevronRight, Copy, Save, Soup, Star } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { HostelSelect } from "@/components/pickers";
import { Button, Card, EmptyState, ErrorState, InlineError, LoadingBlock, PageHeader, Toolbar } from "@/components/ui";
import { MEALS } from "@/lib/constants";
import { fmtDay, humanize } from "@/lib/format";
import { useHostels } from "@/lib/org";
import { useApi, useApiMutation } from "@/lib/query";

type Meal = (typeof MEALS)[number];
type Grid = Record<string, string>; // key `${date}|${meal}` → items, one per line

const key = (d: string, m: Meal) => `${d}|${m}`;
const mondayOf = (d: string) => addDays(d, 1 - isoWeekday(d));

export default function MessPage() {
  const hostels = useHostels();
  const [hostel, setHostel] = useState<string | null>(null);
  const [start, setStart] = useState(() => mondayOf(campusDate()));
  useEffect(() => {
    if (!hostel && hostels.data?.[0]) setHostel(hostels.data[0]);
  }, [hostels.data, hostel]);

  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(start, i)), [start]);
  const menu = useApi(api.hostel.menu, hostel ? { hostel, date: start, days: 7 } : null);

  return (
    <>
      <PageHeader title="Mess menu" description="Plan the week’s meals per hostel. Students see today’s menu on their home screen and can rate each meal." />
      <Toolbar>
        <HostelSelect value={hostel} onChange={setHostel} className="w-52" />
        <div className="inline-flex items-center gap-1">
          <Button size="sm" variant="ghost" icon={ChevronLeft} onClick={() => setStart(addDays(start, -7))} aria-label="Previous week" />
          <span className="min-w-44 text-center text-[13px] font-medium">
            {fmtDay(days[0]!)} – {fmtDay(days[6]!)}
          </span>
          <Button size="sm" variant="ghost" icon={ChevronRight} onClick={() => setStart(addDays(start, 7))} aria-label="Next week" />
        </div>
        {start !== mondayOf(campusDate()) && (
          <Button size="sm" variant="ghost" onClick={() => setStart(mondayOf(campusDate()))}>
            This week
          </Button>
        )}
      </Toolbar>
      {!hostel ? (
        <Card>
          {hostels.isPending ? <LoadingBlock /> : hostels.isError ? <ErrorState error={hostels.error} /> : <EmptyState icon={Soup} title="Choose a hostel" body="Each hostel mess has its own menu." />}
        </Card>
      ) : menu.isPending ? (
        <Card><LoadingBlock /></Card>
      ) : menu.isError ? (
        <Card><ErrorState error={menu.error} onRetry={() => void menu.refetch()} /></Card>
      ) : (
        <MenuEditor key={`${hostel}|${start}`} hostel={hostel} days={days} meals={menu.data} />
      )}
    </>
  );
}

function toGrid(meals: MealView[]): Grid {
  const g: Grid = {};
  for (const m of meals) g[key(m.date, m.meal)] = m.items.join("\n");
  return g;
}

function MenuEditor({ hostel, days, meals }: { hostel: string; days: string[]; meals: MealView[] }) {
  const initial = useMemo(() => toGrid(meals), [meals]);
  const [grid, setGrid] = useState<Grid>(initial);
  const byKey = useMemo(() => new Map(meals.map((m) => [key(m.date, m.meal), m])), [meals]);
  const today = campusDate();
  const save = useApiMutation(api.hostel.setMenu, { invalidate: [api.hostel.menu], success: (r) => `Saved ${r.saved} meal${r.saved === 1 ? "" : "s"} for ${hostel}` });

  const items = (s: string | undefined) => (s ?? "").split(/\n|,/).map((x) => x.trim()).filter(Boolean);
  const changed = days.flatMap((d) => MEALS.filter((m) => (grid[key(d, m)] ?? "") !== (initial[key(d, m)] ?? "")).map((m) => ({ date: d, meal: m })));
  const entries = changed.filter((c) => items(grid[key(c.date, c.meal)]).length > 0).map((c) => ({ ...c, items: items(grid[key(c.date, c.meal)]).slice(0, 20) }));
  const cleared = changed.length - entries.length;

  const copyPrevDay = (i: number) => {
    if (i === 0) return;
    const next = { ...grid };
    for (const m of MEALS) next[key(days[i]!, m)] = grid[key(days[i - 1]!, m)] ?? "";
    setGrid(next);
  };

  return (
    <>
      <Card className="overflow-x-auto">
        <table className="w-full min-w-[980px] table-fixed border-separate border-spacing-0 text-[13px]">
          <thead>
            <tr>
              <th className="w-24 border-b border-border px-3 py-2" />
              {days.map((d, i) => (
                <th key={d} className={clsx("border-b border-l border-border px-2 py-2 text-left font-medium", d === today ? "text-brand-text" : "text-muted")}>
                  <div className="flex items-center gap-1">
                    <span className="flex-1">{fmtDay(d)}</span>
                    {i > 0 && (
                      <button className="rounded p-0.5 text-muted hover:bg-fg/5 hover:text-fg" title="Copy the previous day" onClick={() => copyPrevDay(i)}>
                        <Copy className="size-3.5" />
                      </button>
                    )}
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {MEALS.map((m) => (
              <tr key={m}>
                <th className="border-b border-border px-3 py-2 text-left align-top text-[12.5px] font-medium">{humanize(m)}</th>
                {days.map((d) => {
                  const k = key(d, m);
                  const mv = byKey.get(k);
                  const dirty = (grid[k] ?? "") !== (initial[k] ?? "");
                  return (
                    <td key={k} className={clsx("border-b border-l border-border p-1 align-top", dirty && "bg-accent/[0.07]", d === today && !dirty && "bg-brand/[0.03]")}>
                      <textarea
                        value={grid[k] ?? ""}
                        onChange={(e) => setGrid({ ...grid, [k]: e.target.value })}
                        rows={4}
                        placeholder="One item per line"
                        aria-label={`${humanize(m)} on ${fmtDay(d)}`}
                        className="block w-full resize-none rounded-[6px] bg-transparent px-1.5 py-1 text-[12.5px] leading-snug placeholder:text-muted/50 focus:bg-surface focus:ring-2 focus:ring-brand/20 focus:outline-none"
                      />
                      {mv && mv.ratingCount > 0 && (
                        <div className="flex items-center gap-1 px-1.5 pb-0.5 text-[11.5px] text-muted" title={`${mv.ratingCount} ratings`}>
                          <Star className={clsx("size-3", (mv.avgRating ?? 0) < 3 ? "fill-danger text-danger" : "fill-accent text-accent")} />
                          <span className="tabular-nums">{mv.avgRating?.toFixed(1)}</span>
                          <span>· {mv.ratingCount}</span>
                        </div>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <Button variant="primary" icon={Save} pending={save.isPending} disabled={entries.length === 0} onClick={() => save.mutate({ hostel, entries })}>
          Save {entries.length || ""} meal{entries.length === 1 ? "" : "s"}
        </Button>
        {changed.length > 0 && (
          <Button variant="ghost" onClick={() => setGrid(initial)}>
            Discard changes
          </Button>
        )}
        {cleared > 0 && <span className="text-[12.5px] text-warning">{cleared} cleared cell{cleared === 1 ? "" : "s"} can’t be saved empty; the previous menu stays.</span>}
        <span className="text-[12.5px] text-muted">Items can be separated by new lines or commas.</span>
      </div>
      <div className="mt-2"><InlineError error={save.error} /></div>
    </>
  );
}
