"use client";

import type { ImportResult } from "@nav/contracts";
import clsx from "clsx";
import { CheckCircle2, FileUp, AlertTriangle } from "lucide-react";
import Papa from "papaparse";
import { useMemo, useState, type ReactNode } from "react";
import { errorMessage } from "@/lib/query";
import { Dialog } from "./overlay";
import { Button, InlineError, Textarea } from "./ui";

/**
 * Two-step CSV import: paste or upload → dry run (server validates, nothing is written) → import.
 * `run(csv, dryRun)` performs the call; extra fields (term, year…) go in `extra`.
 */
export function CsvImportDialog({
  open,
  onClose,
  title,
  description,
  columns,
  sample,
  run,
  extra,
  canRun = true,
  onDone,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: ReactNode;
  columns: string[];
  sample?: string;
  run: (csv: string, dryRun: boolean) => Promise<ImportResult>;
  extra?: ReactNode;
  canRun?: boolean;
  onDone?: (r: ImportResult) => void;
}) {
  const [csv, setCsv] = useState("");
  const [dry, setDry] = useState<ImportResult | null>(null);
  const [final, setFinal] = useState<ImportResult | null>(null);
  const [pending, setPending] = useState<"dry" | "run" | null>(null);
  const [error, setError] = useState<unknown>(null);

  const parsed = useMemo(() => {
    if (!csv.trim()) return null;
    const r = Papa.parse<string[]>(csv.trim(), { skipEmptyLines: true });
    const header = (r.data[0] ?? []).map((h) => h.trim().toLowerCase());
    const missing = columns.filter((c) => !c.endsWith("?") && !header.includes(c));
    return { header, rows: r.data.length - 1, preview: r.data.slice(1, 6), missing };
  }, [csv, columns]);

  const reset = () => {
    setCsv("");
    setDry(null);
    setFinal(null);
    setError(null);
  };

  const exec = async (dryRun: boolean) => {
    setPending(dryRun ? "dry" : "run");
    setError(null);
    try {
      const r = await run(csv.trim(), dryRun);
      if (dryRun) setDry(r);
      else {
        setFinal(r);
        onDone?.(r);
      }
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setPending(null);
    }
  };

  const result = final ?? dry;

  return (
    <Dialog
      open={open}
      onClose={() => {
        onClose();
        reset();
      }}
      title={title}
      description={description}
      size="lg"
      footer={
        final ? (
          <Button
            variant="primary"
            onClick={() => {
              onClose();
              reset();
            }}
          >
            Done
          </Button>
        ) : (
          <>
            <Button variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button onClick={() => exec(true)} pending={pending === "dry"} disabled={!csv.trim() || !canRun || !!pending}>
              Check file
            </Button>
            <Button
              variant="primary"
              onClick={() => exec(false)}
              pending={pending === "run"}
              disabled={!dry || dry.errors.length > 0 || !canRun || !!pending}
              title={!dry ? "Run a check first" : undefined}
            >
              Import {dry ? `${dry.created + dry.updated} rows` : ""}
            </Button>
          </>
        )
      }
    >
      <div className="flex flex-col gap-3">
        {extra}
        <div className="text-[13px]">
          <span className="text-muted">Columns: </span>
          {columns.map((c, i) => (
            <code key={c} className={clsx("rounded bg-fg/5 px-1 py-0.5 text-[12px]", parsed?.missing.includes(c) && "bg-danger/10 text-danger")}>
              {c.replace(/\?$/, "")}
              {c.endsWith("?") ? " (optional)" : ""}
              {i < columns.length - 1 ? "" : ""}
            </code>
          )).reduce<ReactNode[]>((acc, el, i) => (i ? [...acc, " ", el] : [el]), [])}
        </div>
        {!final && (
          <>
            <Textarea
              value={csv}
              onChange={(e) => {
                setCsv(e.target.value);
                setDry(null);
              }}
              placeholder={sample ?? columns.join(",")}
              className="min-h-44 font-mono text-[12px]"
              spellCheck={false}
            />
            <div className="flex items-center gap-3 text-[13px]">
              <label className="inline-flex cursor-pointer items-center gap-1.5 font-medium text-brand-text hover:underline">
                <FileUp className="size-4" />
                Choose a .csv file
                <input
                  type="file"
                  accept=".csv,text/csv"
                  className="sr-only"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (f) {
                      setCsv(await f.text());
                      setDry(null);
                    }
                    e.target.value = "";
                  }}
                />
              </label>
              {parsed && (
                <span className="text-muted">
                  {parsed.rows} data row{parsed.rows === 1 ? "" : "s"}
                  {parsed.missing.length > 0 && <span className="text-danger"> · missing column{parsed.missing.length > 1 ? "s" : ""}: {parsed.missing.join(", ")}</span>}
                </span>
              )}
            </div>
          </>
        )}
        <InlineError error={error} />
        {result && <ImportSummary result={result} final={!!final} />}
      </div>
    </Dialog>
  );
}

export function ImportSummary({ result, final }: { result: ImportResult; final: boolean }) {
  const ok = result.errors.length === 0;
  return (
    <div className={clsx("rounded-[10px] border p-3", ok ? "border-success/30 bg-success/[0.05]" : "border-danger/30 bg-danger/[0.04]")}>
      <div className="flex items-center gap-2 text-[13px] font-medium">
        {ok ? <CheckCircle2 className="size-4 text-success" /> : <AlertTriangle className="size-4 text-danger" />}
        {final ? "Imported" : ok ? "Check passed. Nothing has been written yet." : "Fix these rows and check again."}
      </div>
      <div className="mt-2 flex gap-5 text-[13px] tabular-nums">
        <span>
          <b>{result.created}</b> <span className="text-muted">{final ? "created" : "to create"}</span>
        </span>
        <span>
          <b>{result.updated}</b> <span className="text-muted">{final ? "updated" : "to update"}</span>
        </span>
        <span>
          <b>{result.skipped}</b> <span className="text-muted">skipped</span>
        </span>
        <span className={result.errors.length ? "text-danger" : ""}>
          <b>{result.errors.length}</b> <span className={result.errors.length ? "" : "text-muted"}>errors</span>
        </span>
      </div>
      {result.errors.length > 0 && (
        <div className="mt-2 max-h-56 overflow-y-auto rounded-[8px] border border-border bg-surface">
          <table className="w-full text-[12.5px]">
            <tbody>
              {result.errors.map((e, i) => (
                <tr key={i} className="border-b border-border/70 last:border-0">
                  <td className="w-16 px-2.5 py-1.5 text-muted tabular-nums">Row {e.row}</td>
                  <td className="px-2.5 py-1.5">{e.message}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

/** Client-side CSV download. */
export function downloadCsv(filename: string, rows: Record<string, unknown>[]) {
  const csv = Papa.unparse(rows);
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
