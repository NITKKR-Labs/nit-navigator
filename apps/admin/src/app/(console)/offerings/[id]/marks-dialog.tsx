"use client";

import { api, type AssessmentView, type MarkEntryView } from "@nav/contracts";
import clsx from "clsx";
import { ClipboardPaste, Save } from "lucide-react";
import Papa from "papaparse";
import { useEffect, useMemo, useState } from "react";
import { ImportSummary } from "@/components/csv-import";
import { Dialog } from "@/components/overlay";
import { Button, InlineError, Input, QueryState, Textarea } from "@/components/ui";
import { fmtNumber, fmtRelative } from "@/lib/format";
import { useApi, useApiMutation } from "@/lib/query";

type Row = { marks: string; absent: boolean; remarks: string };

function rowOf(m: MarkEntryView): Row {
  return { marks: m.marks == null ? "" : String(m.marks), absent: m.absent, remarks: m.remarks ?? "" };
}

/** Spreadsheet-style marks entry for one assessment. Only changed rows are sent. */
export function MarksDialog({
  assessment,
  offeringId,
  canManage,
  onClose,
}: {
  assessment: AssessmentView | null;
  offeringId: string;
  canManage: boolean;
  onClose: () => void;
}) {
  const q = useApi(api.assessments.marks, assessment ? { id: assessment.id } : null);
  return (
    <Dialog open={!!assessment} onClose={onClose} title={assessment ? `Marks · ${assessment.name}` : "Marks"} description={assessment ? `Out of ${fmtNumber(assessment.maxMarks, 2)}. Every change is versioned; earlier values stay in history.` : undefined} size="xl">
      {assessment && (
        <QueryState query={q}>
          {(entries) => <MarksGrid key={assessment.id} assessment={assessment} entries={entries} canManage={canManage} offeringId={offeringId} />}
        </QueryState>
      )}
    </Dialog>
  );
}

function MarksGrid({ assessment, entries, canManage }: { assessment: AssessmentView; entries: MarkEntryView[]; canManage: boolean; offeringId: string }) {
  const initial = useMemo(() => Object.fromEntries(entries.map((e) => [e.student.id, rowOf(e)])) as Record<string, Row>, [entries]);
  const [rows, setRows] = useState<Record<string, Row>>(initial);
  const [pasteOpen, setPasteOpen] = useState(false);
  const [paste, setPaste] = useState("");
  const [pasteMsg, setPasteMsg] = useState<string | null>(null);
  useEffect(() => setRows(initial), [initial]);

  const save = useApiMutation(api.assessments.enterMarks, { invalidate: [api.assessments.marks, api.offerings.get], silent: true });

  const max = assessment.maxMarks;
  const changed = entries.filter((e) => {
    const a = rows[e.student.id];
    const b = initial[e.student.id];
    return a && b && (a.marks !== b.marks || a.absent !== b.absent || a.remarks !== b.remarks);
  });
  const invalid = entries.filter((e) => {
    const r = rows[e.student.id];
    if (!r || r.absent || r.marks === "") return false;
    const n = Number(r.marks);
    return !Number.isFinite(n) || n < 0 || n > max;
  });

  const set = (id: string, patch: Partial<Row>) => setRows((r) => ({ ...r, [id]: { ...r[id]!, ...patch } }));

  const applyPaste = () => {
    const parsed = Papa.parse<string[]>(paste.trim(), { skipEmptyLines: true }).data;
    const byRoll = new Map(entries.map((e) => [(e.student.rollNo ?? "").toLowerCase(), e.student.id]));
    let applied = 0;
    const unknown: string[] = [];
    const next = { ...rows };
    for (const r of parsed) {
      const [roll, marks, remarks] = r.map((c) => c.trim());
      if (!roll || roll.toLowerCase() === "roll_no") continue;
      const id = byRoll.get(roll.toLowerCase());
      if (!id) {
        unknown.push(roll);
        continue;
      }
      const ab = /^(ab|absent|a)$/i.test(marks ?? "");
      next[id] = { marks: ab ? "" : (marks ?? ""), absent: ab, remarks: remarks ?? next[id]?.remarks ?? "" };
      applied++;
    }
    setRows(next);
    setPasteMsg(`Filled ${applied} row${applied === 1 ? "" : "s"}.${unknown.length ? ` Not on the roster: ${unknown.slice(0, 8).join(", ")}${unknown.length > 8 ? "…" : ""}` : ""} Review, then save.`);
    setPasteOpen(false);
    setPaste("");
  };

  const submit = () => {
    if (changed.length === 0) return;
    save.mutate({
      id: assessment.id,
      entries: changed.map((e) => {
        const r = rows[e.student.id]!;
        return { studentId: e.student.id, marks: r.absent || r.marks === "" ? null : Number(r.marks), absent: r.absent, remarks: r.remarks.trim() || null };
      }),
    });
  };

  const filled = entries.filter((e) => rows[e.student.id]?.marks !== "" || rows[e.student.id]?.absent).length;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[13px] text-muted tabular-nums">
          {filled} of {entries.length} entered
          {changed.length > 0 && <span className="text-fg"> · {changed.length} unsaved</span>}
          {invalid.length > 0 && <span className="text-danger"> · {invalid.length} out of range</span>}
        </span>
        <span className="flex-1" />
        {canManage && (
          <>
            <Button icon={ClipboardPaste} onClick={() => setPasteOpen((o) => !o)}>
              Paste from spreadsheet
            </Button>
            <Button variant="primary" icon={Save} pending={save.isPending} disabled={!changed.length || invalid.length > 0} onClick={submit}>
              Save {changed.length || ""} change{changed.length === 1 ? "" : "s"}
            </Button>
          </>
        )}
      </div>
      {pasteOpen && (
        <div className="rounded-[10px] border border-border bg-bg/60 p-3">
          <p className="mb-2 text-[13px] text-muted">
            Paste columns <code>roll_no, marks, remarks</code> (remarks optional). Use <code>AB</code> for absent. Tabs from Excel/Sheets work too.
          </p>
          <Textarea value={paste} onChange={(e) => setPaste(e.target.value)} className="min-h-32 font-mono text-[12px]" placeholder={"99311001,18\n99311002,AB"} />
          <div className="mt-2 flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setPasteOpen(false)}>Cancel</Button>
            <Button variant="primary" disabled={!paste.trim()} onClick={applyPaste}>Fill grid</Button>
          </div>
        </div>
      )}
      {pasteMsg && <p className="rounded-[8px] bg-brand/[0.06] px-3 py-2 text-[13px]">{pasteMsg}</p>}
      <InlineError error={save.error} />
      {save.data && <ImportSummary result={save.data} final />}
      <div className="max-h-[52vh] overflow-auto rounded-[10px] border border-border">
        <table className="w-full border-separate border-spacing-0 text-[13px]">
          <thead>
            <tr className="text-left text-[12px] text-muted">
              {["Roll no.", "Student", `Marks / ${fmtNumber(max, 2)}`, "Absent", "Remarks", "Last change"].map((h) => (
                <th key={h} className="sticky top-0 z-10 border-b border-border bg-surface px-3 py-2 font-medium">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {entries.map((e) => {
              const r = rows[e.student.id]!;
              const init = initial[e.student.id]!;
              const dirty = r.marks !== init.marks || r.absent !== init.absent || r.remarks !== init.remarks;
              const bad = invalid.includes(e);
              return (
                <tr key={e.student.id} className={clsx(dirty && "bg-accent/[0.07]")}>
                  <td className="border-b border-border/70 px-3 py-1 tabular-nums">{e.student.rollNo ?? "—"}</td>
                  <td className="border-b border-border/70 px-3 py-1">{e.student.name}</td>
                  <td className="w-32 border-b border-border/70 px-3 py-1">
                    <Input
                      inputMode="decimal"
                      value={r.marks}
                      disabled={!canManage || r.absent}
                      onChange={(ev) => set(e.student.id, { marks: ev.target.value })}
                      onKeyDown={(ev) => {
                        if (ev.key === "Enter" || ev.key === "ArrowDown" || ev.key === "ArrowUp") {
                          ev.preventDefault();
                          const inputs = Array.from(document.querySelectorAll<HTMLInputElement>("[data-marks-input]"));
                          const i = inputs.indexOf(ev.currentTarget);
                          inputs[ev.key === "ArrowUp" ? i - 1 : i + 1]?.focus();
                        }
                      }}
                      data-marks-input
                      className={clsx("h-8 text-right tabular-nums", bad && "border-danger text-danger")}
                      aria-label={`Marks for ${e.student.name}`}
                    />
                  </td>
                  <td className="border-b border-border/70 px-3 py-1 text-center">
                    <input type="checkbox" className="size-4 accent-[var(--nav-brand)]" checked={r.absent} disabled={!canManage} onChange={(ev) => set(e.student.id, { absent: ev.target.checked, marks: ev.target.checked ? "" : r.marks })} aria-label="Absent" />
                  </td>
                  <td className="border-b border-border/70 px-3 py-1">
                    <Input value={r.remarks} disabled={!canManage} onChange={(ev) => set(e.student.id, { remarks: ev.target.value })} className="h-8" maxLength={300} />
                  </td>
                  <td className="border-b border-border/70 px-3 py-1 text-xs whitespace-nowrap text-muted">
                    {e.enteredAt ? `v${e.version} · ${fmtRelative(e.enteredAt)}` : "—"}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {entries.length === 0 && <p className="px-4 py-8 text-center text-[13px] text-muted">No students enrolled in this offering.</p>}
      </div>
    </div>
  );
}
