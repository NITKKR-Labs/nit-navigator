"use client";

import { api, type ImportResult } from "@nav/contracts";
import { ClipboardCheck, FileSpreadsheet } from "lucide-react";
import { useState } from "react";
import { CsvImportDialog, ImportSummary } from "@/components/csv-import";
import { Button, Card, CardHeader, EmptyState, PageHeader } from "@/components/ui";
import { useAuth } from "@/lib/auth";

export default function ExamsPage() {
  const { client } = useAuth();
  const [open, setOpen] = useState(false);
  const [last, setLast] = useState<ImportResult | null>(null);
  return (
    <>
      <PageHeader
        title="Exam seating"
        description="Upload the seating plan once per exam. Each student sees their room and seat in the app, with a reminder the evening before."
        actions={
          <Button variant="primary" icon={FileSpreadsheet} onClick={() => setOpen(true)}>
            Import seating CSV
          </Button>
        }
      />
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Card>
          <CardHeader title="File format" />
          <div className="p-4 text-[13px]">
            <p className="text-muted">One row per student per paper. Rooms are matched by room code; dates are YYYY-MM-DD, times 24-hour IST.</p>
            <pre className="mt-3 overflow-x-auto rounded-[8px] bg-bg p-3 text-[12px] leading-relaxed">
              {`exam_name,roll_no,course_code,date,start,end,room,seat
Mid-Sem Oct 2026,99311001,CSPC-301,2026-10-27,09:30,11:00,LHC-101,A-14
Mid-Sem Oct 2026,99311002,CSPC-301,2026-10-27,09:30,11:00,LHC-101,A-15`}
            </pre>
            <p className="mt-3 text-muted">Re-importing the same exam and roll number updates the seat instead of adding a duplicate.</p>
          </div>
        </Card>
        <Card>
          <CardHeader title="Last import" />
          <div className="p-4">
            {last ? (
              <ImportSummary result={last} final />
            ) : (
              <EmptyState compact icon={ClipboardCheck} title="Nothing imported in this session" body="Run a check first. Nothing is written until you confirm the import." />
            )}
          </div>
        </Card>
      </div>
      <CsvImportDialog
        open={open}
        onClose={() => setOpen(false)}
        title="Import exam seating"
        columns={["exam_name", "roll_no", "course_code", "date", "start", "end", "room", "seat"]}
        run={(csv, dryRun) => client.call(api.exams.importSeating, { csv, dryRun })}
        onDone={setLast}
      />
    </>
  );
}
