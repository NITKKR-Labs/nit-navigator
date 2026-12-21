"use client";

import { api, type EventView } from "@nav/contracts";
import { CalendarDays, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { DataTable, type Column } from "@/components/data-table";
import { ClubSelect } from "@/components/pickers";
import { Button, EmptyState, PageHeader, Pill, Segmented, Select, StatusPill, Toolbar } from "@/components/ui";
import { EVENT_CATEGORIES } from "@/lib/constants";
import { fmtDateTime, humanize } from "@/lib/format";
import { useApi } from "@/lib/query";
import { EventFormDialog } from "./event-form";

export default function EventsPage() {
  const router = useRouter();
  const [when, setWhen] = useState<"upcoming" | "past">("upcoming");
  const [mine, setMine] = useState(false);
  const [category, setCategory] = useState<(typeof EVENT_CATEGORIES)[number] | "">("");
  const [clubId, setClubId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [now] = useState(() => new Date().toISOString());
  const list = useApi(api.events.list, {
    from: when === "upcoming" ? now : undefined,
    to: when === "past" ? now : undefined,
    mine: mine || undefined,
    category: category || undefined,
    clubId: clubId ?? undefined,
    limit: 200,
  });
  const rows = list.data ? [...list.data].sort((a, b) => (when === "upcoming" ? a.startsAt.localeCompare(b.startsAt) : b.startsAt.localeCompare(a.startsAt))) : undefined;

  const cols: Column<EventView>[] = [
    {
      key: "title",
      header: "Event",
      cell: (e) => (
        <div className="min-w-0">
          <div className="truncate font-medium">{e.title}</div>
          <div className="truncate text-xs text-muted">{e.club?.name ?? e.organizer.name}</div>
        </div>
      ),
    },
    { key: "when", header: "When", cell: (e) => <span className="whitespace-nowrap">{fmtDateTime(e.startsAt)}</span>, sort: (e) => e.startsAt },
    { key: "where", header: "Where", cell: (e) => <span className="text-muted">{e.venue ?? e.room?.code ?? e.building?.name ?? "—"}</span> },
    { key: "cat", header: "Category", cell: (e) => <Pill>{humanize(e.category)}</Pill> },
    {
      key: "rsvp",
      header: "Going",
      cell: (e) => (
        <span className="tabular-nums">
          {e.counts.going}
          {e.capacity ? <span className="text-muted"> / {e.capacity}</span> : null}
        </span>
      ),
      sort: (e) => e.counts.going,
      align: "right",
    },
    { key: "in", header: "Checked in", cell: (e) => e.counts.checkedIn, sort: (e) => e.counts.checkedIn, align: "right" },
    { key: "status", header: "Status", cell: (e) => <StatusPill status={e.status} /> },
  ];

  return (
    <>
      <PageHeader
        title="Events"
        description="Talks, fests, workshops and club meet-ups. Run check-in from an event’s page."
        actions={
          <Button variant="primary" icon={Plus} onClick={() => setCreating(true)}>
            New event
          </Button>
        }
      />
      <Toolbar>
        <Segmented value={when} onChange={setWhen} options={[{ value: "upcoming", label: "Upcoming" }, { value: "past", label: "Past" }]} />
        <Segmented value={mine ? "mine" : "all"} onChange={(v) => setMine(v === "mine")} options={[{ value: "mine", label: "I manage" }, { value: "all", label: "All" }]} />
        <Select className="w-40" value={category} onChange={(e) => setCategory(e.target.value as typeof category)} aria-label="Category">
          <option value="">All categories</option>
          {EVENT_CATEGORIES.map((c) => <option key={c} value={c}>{humanize(c)}</option>)}
        </Select>
        <ClubSelect value={clubId} onChange={setClubId} placeholder="All clubs" className="w-52" />
      </Toolbar>
      <DataTable
        rows={rows}
        columns={cols}
        rowKey={(e) => e.id}
        loading={list.isPending}
        error={list.error}
        onRetry={() => void list.refetch()}
        onRowClick={(e) => router.push(`/events/${e.id}`)}
        empty={<EmptyState icon={CalendarDays} title={when === "upcoming" ? "No upcoming events" : "No past events"} body={when === "upcoming" ? "Create one and it shows up in students’ event feed." : undefined} compact action={when === "upcoming" ? <Button variant="primary" icon={Plus} onClick={() => setCreating(true)}>New event</Button> : undefined} />}
      />
      <EventFormDialog open={creating} onClose={() => setCreating(false)} onSaved={(e) => router.push(`/events/${e.id}`)} />
    </>
  );
}
