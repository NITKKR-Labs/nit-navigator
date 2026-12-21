"use client";

import { api, type CompanyView } from "@nav/contracts";
import { ExternalLink, Factory, Plus } from "lucide-react";
import { useState } from "react";
import { DataTable, type Column } from "@/components/data-table";
import { SearchInput, useDebounced } from "@/components/pickers";
import { Avatar, Button, EmptyState, PageHeader, Toolbar } from "@/components/ui";
import { useApi } from "@/lib/query";
import { CompanyDialog } from "./company-dialog";

export default function CompaniesPage() {
  const [q, setQ] = useState("");
  const [creating, setCreating] = useState(false);
  const dq = useDebounced(q.trim(), 250);
  const list = useApi(api.placement.companies, { q: dq || undefined });
  const cols: Column<CompanyView>[] = [
    {
      key: "name",
      header: "Company",
      cell: (c) => (
        <div className="flex items-center gap-2.5">
          <Avatar name={c.name} url={c.logoUrl} size={30} />
          <div className="min-w-0">
            <div className="font-medium">{c.name}</div>
            {c.description && <div className="max-w-lg truncate text-xs text-muted">{c.description}</div>}
          </div>
        </div>
      ),
      sort: (c) => c.name,
    },
    { key: "sector", header: "Sector", cell: (c) => c.sector ?? <span className="text-muted">—</span>, sort: (c) => c.sector },
    {
      key: "web",
      header: "Website",
      cell: (c) =>
        c.website ? (
          <a href={c.website} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()} className="inline-flex items-center gap-1 text-brand-text hover:underline">
            {c.website.replace(/^https?:\/\//, "").replace(/\/$/, "")}
            <ExternalLink className="size-3" />
          </a>
        ) : (
          <span className="text-muted">—</span>
        ),
    },
    { key: "drives", header: "Drives", cell: (c) => c.driveCount, sort: (c) => c.driveCount, align: "right" },
  ];
  return (
    <>
      <PageHeader
        title="Companies"
        description="Recruiters that have visited or are scheduled to visit campus."
        actions={<Button variant="primary" icon={Plus} onClick={() => setCreating(true)}>New company</Button>}
      />
      <Toolbar>
        <SearchInput value={q} onChange={setQ} placeholder="Search companies" />
      </Toolbar>
      <DataTable
        rows={list.data}
        columns={cols}
        rowKey={(c) => c.id}
        loading={list.isPending}
        error={list.error}
        onRetry={() => void list.refetch()}
        empty={<EmptyState icon={Factory} title={dq ? "No companies match" : "No companies yet"} body={dq ? undefined : "Add a company before creating its drive."} compact />}
      />
      <CompanyDialog open={creating} onClose={() => setCreating(false)} />
    </>
  );
}
