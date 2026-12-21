"use client";

import { api, type OfferingDetail } from "@nav/contracts";
import { GRADE_SCALE } from "@nav/core";
import { ClipboardPaste, Send } from "lucide-react";
import Papa from "papaparse";
import { useMemo, useState } from "react";
import { ImportSummary } from "@/components/csv-import";
import { ConfirmButton } from "@/components/overlay";
import { Button, Card, CardHeader, InlineError, QueryState, Select, Textarea } from "@/components/ui";
import { useApi, useApiMutation } from "@/lib/query";

const GRADES = Object.keys(GRADE_SCALE);

/**
 * Final grade entry. The API has no staff read-back of published grades, so the grid starts empty;
 * publishing again supersedes the previous version.
 */
export function GradesPanel({ offering }: { offering: OfferingDetail }) {
  const roster = useApi(api.offerings.roster, { id: offering.offeringId });
  const [grades, setGrades] = useState<Record<string, string>>({});
  const [paste, setPaste] = useState("");
  const [pasteOpen, setPasteOpen] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const publish = useApiMutation(api.offerings.publishGrades, { silent: true, success: (r) => `Published grades for ${r.created + r.updated} students` });

  const students = roster.data ?? [];
  const filled = students.filter((s) => grades[s.student.id]).length;
  const distribution = useMemo(() => {
    const d: Record<string, number> = {};
    for (const g of Object.values(grades)) if (g) d[g] = (d[g] ?? 0) + 1;
    return d;
  }, [grades]);

  const applyPaste = () => {
    const rows = Papa.parse<string[]>(paste.trim(), { skipEmptyLines: true }).data;
    const byRoll = new Map(students.map((s) => [(s.student.rollNo ?? "").toLowerCase(), s.student.id]));
    const next = { ...grades };
    const bad: string[] = [];
    let n = 0;
    for (const r of rows) {
      const roll = r[0]?.trim() ?? "";
      const g = (r[1] ?? "").trim().toUpperCase();
      if (!roll || roll.toLowerCase() === "roll_no") continue;
      const id = byRoll.get(roll.toLowerCase());
      if (!id || !GRADES.includes(g)) {
        bad.push(`${roll}${g ? ` (${g})` : ""}`);
        continue;
      }
      next[id] = g;
      n++;
    }
    setGrades(next);
    setMsg(`Filled ${n} grade${n === 1 ? "" : "s"}.${bad.length ? ` Skipped: ${bad.slice(0, 8).join(", ")}${bad.length > 8 ? "…" : ""}` : ""}`);
    setPaste("");
    setPasteOpen(false);
  };

  const entries = students.filter((s) => grades[s.student.id]).map((s) => ({ studentId: s.student.id, grade: grades[s.student.id]! }));

  return (
    <Card>
      <CardHeader
        title="Final grades"
        sub={`Scale: ${GRADES.join(", ")}. Publishing notifies students and updates their SGPA/CGPA. Republishing replaces the earlier version.`}
        actions={
          offering.canManage && (
            <div className="flex gap-2">
              <Button size="sm" icon={ClipboardPaste} onClick={() => setPasteOpen((o) => !o)}>
                Paste
              </Button>
              <ConfirmButton
                size="sm"
                variant="primary"
                icon={Send}
                pending={publish.isPending}
                disabled={entries.length === 0}
                message={`Publish ${entries.length} grade${entries.length === 1 ? "" : "s"} for ${offering.course.code}? Students are notified right away.${filled < students.length ? ` ${students.length - filled} students have no grade yet.` : ""}`}
                confirmLabel="Publish"
                onConfirm={() => publish.mutate({ id: offering.offeringId, entries })}
              >
                Publish {entries.length || ""} grades
              </ConfirmButton>
            </div>
          )
        }
      />
      <div className="flex flex-col gap-3 p-4">
        {pasteOpen && (
          <div className="rounded-[10px] border border-border bg-bg/60 p-3">
            <p className="mb-2 text-[13px] text-muted">Paste <code>roll_no, grade</code> rows.</p>
            <Textarea value={paste} onChange={(e) => setPaste(e.target.value)} className="min-h-28 font-mono text-[12px]" placeholder={"99311001,A+\n99311002,B"} />
            <div className="mt-2 flex justify-end">
              <Button variant="primary" disabled={!paste.trim()} onClick={applyPaste}>Fill grid</Button>
            </div>
          </div>
        )}
        {msg && <p className="rounded-[8px] bg-brand/[0.06] px-3 py-2 text-[13px]">{msg}</p>}
        <InlineError error={publish.error} />
        {publish.data && <ImportSummary result={publish.data} final />}
        {Object.keys(distribution).length > 0 && (
          <div className="flex flex-wrap gap-3 text-[12.5px] text-muted">
            {GRADES.filter((g) => distribution[g]).map((g) => (
              <span key={g}>
                <b className="text-fg">{g}</b> {distribution[g]}
              </span>
            ))}
          </div>
        )}
        <QueryState query={roster} compact>
          {(list) =>
            list.length === 0 ? (
              <p className="py-6 text-center text-[13px] text-muted">No students enrolled.</p>
            ) : (
              <div className="grid gap-x-6 gap-y-1 sm:grid-cols-2 xl:grid-cols-3">
                {list.map((s) => (
                  <div key={s.student.id} className="flex items-center gap-2 border-b border-border/60 py-1.5 text-[13px]">
                    <span className="w-24 text-muted tabular-nums">{s.student.rollNo ?? "—"}</span>
                    <span className="min-w-0 flex-1 truncate">{s.student.name}</span>
                    <Select
                      className="h-8 w-20"
                      value={grades[s.student.id] ?? ""}
                      disabled={!offering.canManage}
                      onChange={(e) => setGrades({ ...grades, [s.student.id]: e.target.value })}
                      aria-label={`Grade for ${s.student.name}`}
                    >
                      <option value="">—</option>
                      {GRADES.map((g) => (
                        <option key={g} value={g}>{g}</option>
                      ))}
                    </Select>
                  </div>
                ))}
              </div>
            )
          }
        </QueryState>
      </div>
    </Card>
  );
}
