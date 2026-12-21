"use client";

import { api, type NoticeView } from "@nav/contracts";
import { BadgeCheck, Megaphone, PenSquare } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { DataTable, type Column } from "@/components/data-table";
import { SearchInput, useDebounced } from "@/components/pickers";
import { Button, EmptyState, PageHeader, Pill, Segmented, Select, StatusPill, Toolbar } from "@/components/ui";
import { fmtDateTime, humanize } from "@/lib/format";
import { NOTICE_CATEGORIES } from "@/lib/constants";
import { useApi } from "@/lib/query";

type Category = (typeof NOTICE_CATEGORIES)[number];

export default function NoticesPage() {
  const router = useRouter();
  const [scope, setScope] = useState<"mine" | "all">("mine");
  const [category, setCategory] = useState<Category | "">("");
  const [q, setQ] = useState("");
  const [cursors, setCursors] = useState<(string | undefined)[]>([undefined]);
  const dq = useDebounced(q.trim(), 300);
  const list = useApi(api.notices.list, {
    limit: 40,
    cursor: cursors[cursors.length - 1],
    mine: scope === "mine" ? true : undefined,
    category: category || undefined,
    q: dq || undefined,
  });

  const cols: Column<NoticeView>[] = [
    {
      key: "title",
      header: "Notice",
      cell: (n) => (
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            {n.pinned && <Pill tone="accent">Pinned</Pill>}
            <span className="truncate font-medium">{n.title}</span>
          </div>
          <div className="max-w-xl truncate text-xs text-muted">{n.preview}</div>
        </div>
      ),
    },
    { key: "cat", header: "Category", cell: (n) => <Pill tone={n.category === "urgent" ? "danger" : "neutral"}>{humanize(n.category)}</Pill> },
    { key: "issuer", header: "Issued as", cell: (n) => <span className="whitespace-nowrap">{n.issuer.label}</span> },
    {
      key: "aud",
      header: "Audience",
      cell: (n) => <span className="text-muted">{n.audiences.length === 0 ? "Everyone" : n.audiences.map((a) => a.label).slice(0, 2).join(", ") + (n.audiences.length > 2 ? ` +${n.audiences.length - 2}` : "")}</span>,
    },
    { key: "date", header: "Published", cell: (n) => <span className="whitespace-nowrap text-muted">{fmtDateTime(n.publishedAt)}</span> },
    {
      key: "status",
      header: "Status",
      cell: (n) =>
        n.withdrawnAt ? (
          <StatusPill status="withdrawn" tone="danger" />
        ) : (
          <span className="inline-flex items-center gap-1.5">
            <StatusPill status="published" />
            {n.signed && <BadgeCheck className="size-4 text-success" aria-label="Signed" />}
          </span>
        ),
    },
  ];

  return (
    <>
      <PageHeader
        title="Notices"
        description="Signed, verifiable announcements. Each one is pushed to its audience and can be checked by anyone from its QR code."
        actions={
          <Link href="/notices/new">
            <Button variant="primary" icon={PenSquare}>
              New notice
            </Button>
          </Link>
        }
      />
      <Toolbar>
        <Segmented
          value={scope}
          onChange={(v) => {
            setScope(v);
            setCursors([undefined]);
          }}
          options={[
            { value: "mine", label: "Published by me" },
            { value: "all", label: "All I can see" },
          ]}
        />
        <SearchInput
          value={q}
          onChange={(v) => {
            setQ(v);
            setCursors([undefined]);
          }}
          placeholder="Search notices"
        />
        <Select
          className="w-40"
          value={category}
          onChange={(e) => {
            setCategory(e.target.value as Category | "");
            setCursors([undefined]);
          }}
          aria-label="Category"
        >
          <option value="">All categories</option>
          {NOTICE_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {humanize(c)}
            </option>
          ))}
        </Select>
      </Toolbar>
      <DataTable
        rows={list.data?.items}
        columns={cols}
        rowKey={(n) => n.id}
        loading={list.isPending}
        error={list.error}
        onRetry={() => void list.refetch()}
        onRowClick={(n) => router.push(`/notices/${n.id}`)}
        empty={
          <EmptyState
            icon={Megaphone}
            title={scope === "mine" && !dq && !category ? "You haven’t published a notice yet" : "No notices match"}
            body={scope === "mine" && !dq && !category ? "Write one and choose who should receive it." : "Try another search or category."}
            compact
            action={
              <Link href="/notices/new">
                <Button variant="primary" icon={PenSquare}>
                  New notice
                </Button>
              </Link>
            }
          />
        }
        footer={
          list.data && (cursors.length > 1 || list.data.nextCursor) ? (
            <>
              <span className="flex-1" />
              <Button size="sm" variant="ghost" disabled={cursors.length === 1} onClick={() => setCursors((c) => c.slice(0, -1))}>
                Newer
              </Button>
              <Button size="sm" variant="ghost" disabled={!list.data.nextCursor} onClick={() => setCursors((c) => [...c, list.data!.nextCursor ?? undefined])}>
                Older
              </Button>
            </>
          ) : undefined
        }
      />
    </>
  );
}
