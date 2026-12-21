"use client";

import { api, type CourseView, type OfferingAdminView, type UserMini } from "@nav/contracts";
import { GraduationCap, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { DataTable, type Column } from "@/components/data-table";
import { Dialog } from "@/components/overlay";
import { MultiUserPicker, OrgSelect, SearchInput, useDebounced } from "@/components/pickers";
import { Avatar, Button, Checkbox, EmptyState, Field, InlineError, Input, PageHeader, Select, StatusPill, Toolbar } from "@/components/ui";
import { currentAcademicYear, currentTerm, humanize } from "@/lib/format";
import { useApi, useApiMutation } from "@/lib/query";

export default function OfferingsPage() {
  const router = useRouter();
  const [sectionId, setSectionId] = useState<string | null>(null);
  const [year, setYear] = useState(currentAcademicYear());
  const [term, setTerm] = useState<"odd" | "even" | "summer" | "">(currentTerm());
  const [creating, setCreating] = useState(false);
  const list = useApi(api.offerings.list, {
    sectionId: sectionId ?? undefined,
    academicYear: /^\d{4}-\d{2}$/.test(year) ? year : undefined,
    term: term || undefined,
  });

  const cols: Column<OfferingAdminView>[] = [
    {
      key: "course",
      header: "Course",
      cell: (o) => (
        <div>
          <span className="font-semibold">{o.course.code}</span> <span>{o.course.name}</span>
        </div>
      ),
      sort: (o) => o.course.code,
    },
    { key: "section", header: "Section", cell: (o) => o.section.label, sort: (o) => o.section.label },
    { key: "sem", header: "Sem", cell: (o) => o.semester, sort: (o) => o.semester, align: "right", width: 60 },
    { key: "term", header: "Term", cell: (o) => `${o.academicYear} · ${humanize(o.term)}`, sort: (o) => o.academicYear + o.term },
    {
      key: "faculty",
      header: "Faculty",
      cell: (o) =>
        o.faculty.length === 0 ? (
          <span className="text-warning">Unassigned</span>
        ) : (
          <div className="flex items-center gap-1.5">
            <div className="flex -space-x-1.5">
              {o.faculty.slice(0, 3).map((f) => (
                <span key={f.id} className="rounded-full ring-2 ring-surface">
                  <Avatar name={f.name} url={f.avatarUrl} size={22} />
                </span>
              ))}
            </div>
            <span className="truncate text-[12.5px]">{o.faculty.map((f) => f.name).join(", ")}</span>
          </div>
        ),
    },
    { key: "students", header: "Students", cell: (o) => o.studentCount, sort: (o) => o.studentCount, align: "right" },
    { key: "min", header: "Min att.", cell: (o) => `${o.minAttendancePct}%`, align: "right" },
    { key: "active", header: "Status", cell: (o) => <StatusPill status={o.isActive ? "active" : "closed"} label={o.isActive ? "Active" : "Inactive"} /> },
  ];

  return (
    <>
      <PageHeader
        title="Offerings"
        description="A course taught to a section in a term. Open one to see its roster, assessments, marks and grades."
        actions={
          <Button variant="primary" icon={Plus} onClick={() => setCreating(true)}>
            New offering
          </Button>
        }
      />
      <Toolbar>
        <OrgSelect kind="section" value={sectionId} onChange={setSectionId} className="w-72" placeholder="All sections" />
        <Input className="w-28" value={year} onChange={(e) => setYear(e.target.value)} placeholder="2026-27" aria-label="Academic year" />
        <Select className="w-32" value={term} onChange={(e) => setTerm(e.target.value as typeof term)} aria-label="Term">
          <option value="">Any term</option>
          <option value="odd">Odd</option>
          <option value="even">Even</option>
          <option value="summer">Summer</option>
        </Select>
      </Toolbar>
      <DataTable
        rows={list.data}
        columns={cols}
        rowKey={(o) => o.id}
        loading={list.isPending}
        error={list.error}
        onRetry={() => void list.refetch()}
        onRowClick={(o) => router.push(`/offerings/${o.id}`)}
        empty={
          <EmptyState
            icon={GraduationCap}
            title="No offerings for these filters"
            body="Create an offering to attach a course to a section, assign faculty and enrol the class."
            compact
            action={
              <Button variant="primary" icon={Plus} onClick={() => setCreating(true)}>
                New offering
              </Button>
            }
          />
        }
      />
      <CreateOfferingDialog open={creating} onClose={() => setCreating(false)} onCreated={(id) => router.push(`/offerings/${id}`)} defaultSection={sectionId} />
    </>
  );
}

function CreateOfferingDialog({ open, onClose, onCreated, defaultSection }: { open: boolean; onClose: () => void; onCreated: (id: string) => void; defaultSection: string | null }) {
  const [courseQ, setCourseQ] = useState("");
  const [course, setCourse] = useState<CourseView | null>(null);
  const [sectionId, setSectionId] = useState<string | null>(defaultSection);
  const [semester, setSemester] = useState("5");
  const [year, setYear] = useState(currentAcademicYear());
  const [term, setTerm] = useState<"odd" | "even" | "summer">(currentTerm());
  const [minPct, setMinPct] = useState("75");
  const [enrollSection, setEnrollSection] = useState(true);
  const [faculty, setFaculty] = useState<UserMini[]>([]);
  const dq = useDebounced(courseQ.trim(), 250);
  const courses = useApi(api.courses.search, open && !course ? { q: dq || undefined, limit: 20 } : null);

  const create = useApiMutation(api.offerings.create, {
    invalidate: [api.offerings.list],
    success: (o) => `Created ${o.course.code} for ${o.section.label}`,
    silent: true,
    onSuccess: (o) => {
      onClose();
      onCreated(o.id);
    },
  });
  const sid = sectionId ?? defaultSection;
  const valid = course && sid && /^\d{4}-\d{2}$/.test(year) && Number(semester) >= 1;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="New offering"
      size="lg"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button
            variant="primary"
            pending={create.isPending}
            disabled={!valid}
            onClick={() =>
              course &&
              sid &&
              create.mutate({
                courseId: course.id,
                sectionId: sid,
                semester: Number(semester),
                academicYear: year,
                term,
                minAttendancePct: Number(minPct),
                enrollSection,
                facultyIds: faculty.map((f) => f.id),
              })
            }
          >
            Create offering
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-2 gap-3">
        <div className="col-span-2"><InlineError error={create.error} /></div>
        <Field label="Course" className="col-span-2" required>
          {course ? (
            <div className="flex h-9 items-center gap-2 rounded-[8px] border border-border px-2.5 text-sm">
              <span className="font-semibold">{course.code}</span>
              <span className="flex-1 truncate">{course.name}</span>
              <Button size="sm" variant="ghost" onClick={() => setCourse(null)}>Change</Button>
            </div>
          ) : (
            <div>
              <SearchInput value={courseQ} onChange={setCourseQ} placeholder="Search by code or name" className="w-full" />
              <div className="mt-1.5 max-h-44 overflow-y-auto rounded-[8px] border border-border">
                {courses.isPending ? (
                  <p className="px-3 py-2 text-[13px] text-muted">Loading courses…</p>
                ) : courses.isError ? (
                  <p className="px-3 py-2 text-[13px] text-danger">{courses.error.message}</p>
                ) : courses.data?.length === 0 ? (
                  <p className="px-3 py-2 text-[13px] text-muted">No courses match. Add it under Courses first.</p>
                ) : (
                  courses.data?.map((c) => (
                    <button key={c.id} type="button" onClick={() => setCourse(c)} className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-[13px] hover:bg-fg/5">
                      <span className="w-24 font-semibold">{c.code}</span>
                      <span className="flex-1 truncate">{c.name}</span>
                      <span className="text-xs text-muted">{c.department.code} · {c.credits} cr</span>
                    </button>
                  ))
                )}
              </div>
            </div>
          )}
        </Field>
        <Field label="Section" className="col-span-2" required>
          <OrgSelect kind="section" value={sid} onChange={setSectionId} placeholder="Choose section" />
        </Field>
        <Field label="Academic year" hint="Format 2026-27" required>
          <Input value={year} onChange={(e) => setYear(e.target.value)} />
        </Field>
        <Field label="Term">
          <Select value={term} onChange={(e) => setTerm(e.target.value as typeof term)}>
            <option value="odd">Odd (Jul–Dec)</option>
            <option value="even">Even (Jan–May)</option>
            <option value="summer">Summer</option>
          </Select>
        </Field>
        <Field label="Semester" required>
          <Input type="number" min={1} max={12} value={semester} onChange={(e) => setSemester(e.target.value)} />
        </Field>
        <Field label="Minimum attendance %">
          <Input type="number" min={0} max={100} value={minPct} onChange={(e) => setMinPct(e.target.value)} />
        </Field>
        <Field label="Faculty" className="col-span-2">
          <MultiUserPicker value={faculty} onChange={setFaculty} placeholder="Search faculty by name" />
        </Field>
        <div className="col-span-2">
          <Checkbox checked={enrollSection} onChange={setEnrollSection} label="Enrol every student in the section" hint="You can add or remove individual students later." />
        </div>
      </div>
    </Dialog>
  );
}
