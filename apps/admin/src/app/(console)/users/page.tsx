"use client";

import { api, type AdminUserView, type Role } from "@nav/contracts";
import { ROLE_LABELS, ROLES } from "@nav/core";
import { ChevronLeft, ChevronRight, FileSpreadsheet, GraduationCap, UserPlus, Users } from "lucide-react";
import { useSearchParams, useRouter } from "next/navigation";
import { Suspense, useState } from "react";
import { CsvImportDialog } from "@/components/csv-import";
import { DataTable, type Column } from "@/components/data-table";
import { OrgSelect, SearchInput, useDebounced } from "@/components/pickers";
import { Button, EmptyState, PageHeader, Pill, Select, StatusPill, Toolbar, UserCell } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { fmtRelative } from "@/lib/format";
import { useApi } from "@/lib/query";
import { useQueryClient } from "@tanstack/react-query";
import { CreateUserDialog, UserDrawer } from "./user-drawer";

export default function UsersPageWrapper() {
  return (
    <Suspense>
      <UsersPage />
    </Suspense>
  );
}

function UsersPage() {
  const router = useRouter();
  const params = useSearchParams();
  const openId = params.get("id");
  const { client } = useAuth();
  const qc = useQueryClient();

  const [q, setQ] = useState("");
  const [role, setRole] = useState<Role | "">("");
  const [departmentId, setDepartmentId] = useState<string | null>(null);
  const [sectionId, setSectionId] = useState<string | null>(null);
  const [cursors, setCursors] = useState<(string | undefined)[]>([undefined]);
  const [creating, setCreating] = useState(false);
  const [importing, setImporting] = useState<"users" | "records" | null>(null);
  const dq = useDebounced(q.trim(), 300);

  const page = cursors.length - 1;
  const input = {
    limit: 50,
    cursor: cursors[page],
    q: dq || undefined,
    role: role || undefined,
    departmentId: departmentId ?? undefined,
    sectionId: sectionId ?? undefined,
  };
  const list = useApi(api.admin.users, input);
  const resetPaging = () => setCursors([undefined]);

  const setOpen = (id: string | null) => {
    const sp = new URLSearchParams(params.toString());
    if (id) sp.set("id", id);
    else sp.delete("id");
    router.replace(`/users${sp.toString() ? `?${sp}` : ""}`, { scroll: false });
  };

  const columns: Column<AdminUserView>[] = [
    {
      key: "name",
      header: "Name",
      cell: (u) => <UserCell name={u.name} sub={u.email} />,
      sort: (u) => u.name,
    },
    { key: "id", header: "Roll / employee no.", cell: (u) => <span className="tabular-nums">{u.rollNo ?? u.employeeId ?? "—"}</span>, sort: (u) => u.rollNo ?? u.employeeId },
    {
      key: "org",
      header: "Department · class",
      cell: (u) => (
        <span className="whitespace-nowrap text-muted">
          <span className="text-fg">{u.department?.code ?? "—"}</span>
          {u.program && ` · ${u.program.code}`}
          {u.batch && ` · ${u.batch.name}`}
          {u.section && ` · ${u.section.name}`}
        </span>
      ),
      sort: (u) => `${u.department?.code ?? ""}${u.batch?.name ?? ""}${u.section?.name ?? ""}`,
    },
    {
      key: "roles",
      header: "Roles",
      cell: (u) => (
        <div className="flex flex-wrap gap-1">
          {u.roles.length === 0 ? (
            <span className="text-muted">—</span>
          ) : (
            u.roles.slice(0, 3).map((r) => (
              <Pill key={r.id} tone={r.role === "student" ? "neutral" : r.role === "super_admin" ? "accent" : "brand"}>
                {ROLE_LABELS[r.role]}
                {r.scopeLabel && r.scopeType !== "institute" ? ` · ${r.scopeLabel}` : ""}
              </Pill>
            ))
          )}
          {u.roles.length > 3 && <Pill>+{u.roles.length - 3}</Pill>}
        </div>
      ),
    },
    { key: "hostel", header: "Hostel", cell: (u) => <span className="whitespace-nowrap">{u.hostel ?? "—"}</span>, sort: (u) => u.hostel },
    { key: "status", header: "Status", cell: (u) => <StatusPill status={u.status} /> },
    { key: "seen", header: "Last seen", cell: (u) => <span className="whitespace-nowrap text-muted">{u.lastSeenAt ? fmtRelative(u.lastSeenAt) : "Never"}</span>, sort: (u) => u.lastSeenAt ?? "" },
  ];

  const filtered = !!(dq || role || departmentId || sectionId);

  return (
    <>
      <PageHeader
        title="People"
        description="Students, faculty and staff. Click a person to edit their details or change their roles."
        actions={
          <>
            <Button icon={GraduationCap} onClick={() => setImporting("records")}>
              Import academic records
            </Button>
            <Button icon={FileSpreadsheet} onClick={() => setImporting("users")}>
              Import CSV
            </Button>
            <Button variant="primary" icon={UserPlus} onClick={() => setCreating(true)}>
              Add person
            </Button>
          </>
        }
      />
      <Toolbar>
        <SearchInput
          value={q}
          onChange={(v) => {
            setQ(v);
            resetPaging();
          }}
          placeholder="Name, email or roll no."
          className="w-72"
        />
        <Select
          className="w-48"
          value={role}
          onChange={(e) => {
            setRole(e.target.value as Role | "");
            resetPaging();
          }}
          aria-label="Role"
        >
          <option value="">Any role</option>
          {ROLES.map((r) => (
            <option key={r} value={r}>
              {ROLE_LABELS[r]}
            </option>
          ))}
        </Select>
        <OrgSelect
          kind="department"
          className="w-52"
          value={departmentId}
          onChange={(v) => {
            setDepartmentId(v);
            setSectionId(null);
            resetPaging();
          }}
        />
        <OrgSelect
          kind="section"
          className="w-64"
          departmentId={departmentId}
          value={sectionId}
          onChange={(v) => {
            setSectionId(v);
            resetPaging();
          }}
        />
        {filtered && (
          <Button
            variant="ghost"
            onClick={() => {
              setQ("");
              setRole("");
              setDepartmentId(null);
              setSectionId(null);
              resetPaging();
            }}
          >
            Clear filters
          </Button>
        )}
      </Toolbar>

      <DataTable
        rows={list.data?.items}
        columns={columns}
        rowKey={(u) => u.id}
        loading={list.isPending}
        error={list.error}
        onRetry={() => void list.refetch()}
        onRowClick={(u) => setOpen(u.id)}
        activeKey={openId}
        empty={
          filtered ? (
            <EmptyState icon={Users} title="No one matches these filters" body="Try a shorter search or clear a filter." compact />
          ) : (
            <EmptyState
              icon={Users}
              title="No people yet"
              body="Import the student list from a CSV, or add people one at a time."
              action={
                <Button variant="primary" icon={FileSpreadsheet} onClick={() => setImporting("users")}>
                  Import CSV
                </Button>
              }
            />
          )
        }
        footer={
          list.data && (
            <>
              <span className="tabular-nums">
                {list.data.total.toLocaleString("en-IN")} {list.data.total === 1 ? "person" : "people"}
                {page > 0 && ` · page ${page + 1}`}
              </span>
              <span className="flex-1" />
              <Button size="sm" variant="ghost" icon={ChevronLeft} disabled={page === 0} onClick={() => setCursors((c) => c.slice(0, -1))}>
                Previous
              </Button>
              <Button size="sm" variant="ghost" disabled={!list.data.nextCursor} onClick={() => setCursors((c) => [...c, list.data!.nextCursor ?? undefined])}>
                Next <ChevronRight className="size-3.5" />
              </Button>
            </>
          )
        }
      />

      <UserDrawer id={openId} onClose={() => setOpen(null)} />
      <CreateUserDialog open={creating} onClose={() => setCreating(false)} onCreated={(u) => setOpen(u.id)} />

      <CsvImportDialog
        open={importing === "users"}
        onClose={() => setImporting(null)}
        title="Import people from CSV"
        description="Existing people (matched by email) are updated; new emails are created. Role defaults to student."
        columns={["email", "name", "roll_no", "department", "program", "batch_year", "section", "hostel?", "role?"]}
        sample={"email,name,roll_no,department,program,batch_year,section,hostel,role\n99311001@nitkkr.ac.in,Ananya Gupta,99311001,CSE,BTECH-CSE,2027,A,Hostel 4,student"}
        run={(csv, dryRun) => client.call(api.admin.importUsers, { csv, dryRun })}
        onDone={() => void qc.invalidateQueries({ queryKey: [api.admin.users.method, api.admin.users.path] })}
      />
      <CsvImportDialog
        open={importing === "records"}
        onClose={() => setImporting(null)}
        title="Import academic records"
        description="Updates each student's CGPA, active backlogs and credits. Used for placement eligibility."
        columns={["roll_no", "cgpa", "active_backlogs", "credits_earned"]}
        sample={"roll_no,cgpa,active_backlogs,credits_earned\n99311001,8.42,0,96"}
        run={(csv, dryRun) => client.call(api.admin.importRecords, { csv, dryRun })}
      />
    </>
  );
}
