"use client";

import { api, type AttendeeView, type EventView } from "@nav/contracts";
import { Award, Ban, ChevronLeft, Download, Pencil, QrCode, ScanLine, Users } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useRef, useState } from "react";
import { DataTable, type Column } from "@/components/data-table";
import { downloadCsv } from "@/components/csv-import";
import { ConfirmButton } from "@/components/overlay";
import { SearchInput } from "@/components/pickers";
import { Button, Card, CardHeader, EmptyState, Input, KeyValue, PageHeader, Pill, QueryState, Segmented, StatusPill, UserCell } from "@/components/ui";
import { TICKET_QR_PREFIX } from "@/lib/constants";
import { fmtDateTime, fmtRelative, humanize } from "@/lib/format";
import { errorMessage, useApi, useApiMutation } from "@/lib/query";
import { EventFormDialog } from "../event-form";
import { CheckinScreen } from "./checkin-screen";

export default function EventDetailPage() {
  const { id } = useParams<{ id: string }>();
  const q = useApi(api.events.get, { id });
  const [editing, setEditing] = useState(false);
  const [screen, setScreen] = useState(false);
  const cancel = useApiMutation(api.events.cancel, { invalidate: [api.events.get, api.events.list], success: "Event cancelled. Attendees have been notified." });
  const certs = useApiMutation(api.events.issueCertificates, { success: (r) => (r.queued ? `Issuing ${r.queued} certificates. Students get them in the app shortly.` : "No one is checked in yet, so there’s nothing to issue.") });

  return (
    <QueryState query={q}>
      {(e) => (
        <>
          <PageHeader
            back={
              <Link href="/events" className="inline-flex items-center gap-1 text-muted hover:text-fg">
                <ChevronLeft className="size-4" /> Events
              </Link>
            }
            title={e.title}
            description={`${fmtDateTime(e.startsAt)} – ${fmtDateTime(e.endsAt)} · ${e.venue ?? e.room?.code ?? e.building?.name ?? "venue not set"}`}
            actions={
              e.canManage && (
                <>
                  <Button icon={Pencil} onClick={() => setEditing(true)} disabled={e.status === "cancelled"}>
                    Edit
                  </Button>
                  <ConfirmButton
                    variant="secondary"
                    icon={Award}
                    pending={certs.isPending}
                    disabled={e.status === "cancelled"}
                    message={`Issue signed participation certificates to the ${e.counts.checkedIn} people checked in? Run it again after late check-ins; existing holders aren’t duplicated.`}
                    confirmLabel="Issue"
                    onConfirm={() => certs.mutate({ id: e.id })}
                  >
                    Issue certificates
                  </ConfirmButton>
                  <Button variant="primary" icon={QrCode} onClick={() => setScreen(true)} disabled={e.status !== "published"}>
                    Check-in QR
                  </Button>
                </>
              )
            }
          />
          {!e.canManage && <p className="mb-4 rounded-[8px] bg-warning/10 px-3 py-2 text-[13px] text-warning">You can view this event but not manage it.</p>}
          <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
            <div className="flex flex-col gap-5">
              <Stats e={e} />
              {e.canManage && e.status === "published" && <Scanner eventId={e.id} />}
              {e.canManage && <Attendees e={e} />}
            </div>
            <div className="flex flex-col gap-4">
              <Card>
                <CardHeader title="Details" />
                <div className="p-4">
                  <KeyValue
                    items={[
                      ["Status", <StatusPill key="s" status={e.status} />],
                      ["Category", humanize(e.category)],
                      ["Club", e.club?.name ?? "—"],
                      ["Organiser", e.organizer.name],
                      ["Capacity", e.capacity ?? "No limit"],
                      ["RSVP", e.rsvpRequired ? "Required (ticketed)" : "Optional"],
                      ["Visibility", e.isPublic ? "Everyone" : "Club members"],
                    ]}
                  />
                </div>
              </Card>
              {e.description && (
                <Card>
                  <CardHeader title="Description" />
                  <p className="p-4 text-[13px] whitespace-pre-wrap">{e.description}</p>
                </Card>
              )}
              {e.canManage && e.status !== "cancelled" && (
                <ConfirmButton icon={Ban} message="Cancel this event? Everyone who RSVP’d is notified. This can’t be undone." confirmLabel="Cancel event" pending={cancel.isPending} onConfirm={() => cancel.mutate({ id: e.id })}>
                  Cancel event
                </ConfirmButton>
              )}
            </div>
          </div>
          <EventFormDialog event={e} open={editing} onClose={() => setEditing(false)} />
          {screen && <CheckinScreen event={e} onClose={() => setScreen(false)} />}
        </>
      )}
    </QueryState>
  );
}

function Stats({ e }: { e: EventView }) {
  const items: [string, number, string?][] = [
    ["Going", e.counts.going, e.capacity ? `of ${e.capacity}` : undefined],
    ["Interested", e.counts.interested],
    ["Checked in", e.counts.checkedIn, e.counts.going ? `${Math.round((e.counts.checkedIn / e.counts.going) * 100)}% of going` : undefined],
  ];
  return (
    <div className="grid grid-cols-3 gap-px overflow-hidden rounded-[10px] border border-border bg-border">
      {items.map(([l, v, s]) => (
        <div key={l} className="bg-surface px-4 py-3">
          <div className="text-[12px] text-muted">{l}</div>
          <div className="text-2xl font-semibold tabular-nums">{v}</div>
          {s && <div className="text-[11.5px] text-muted">{s}</div>}
        </div>
      ))}
    </div>
  );
}

type ScanResult = { ok: true; name: string; sub: string | null; again: boolean; at: number } | { ok: false; message: string; at: number };

/** Ticket scanner: a USB/Bluetooth QR scanner types into this field and presses Enter. */
function Scanner({ eventId }: { eventId: string }) {
  const [code, setCode] = useState("");
  const [log, setLog] = useState<ScanResult[]>([]);
  const input = useRef<HTMLInputElement>(null);
  const scan = useApiMutation(api.events.scanTicket, { invalidate: [api.events.attendees, api.events.get], silent: true });

  const submit = () => {
    const raw = code.trim();
    if (!raw) return;
    const ticketCode = raw.startsWith(TICKET_QR_PREFIX) ? raw.slice(TICKET_QR_PREFIX.length) : raw;
    setCode("");
    scan.mutate(
      { id: eventId, ticketCode },
      {
        onSuccess: (r) => setLog((l) => [{ ok: true as const, name: r.user.name, sub: r.user.subtitle, again: r.alreadyCheckedIn, at: Date.now() }, ...l].slice(0, 8)),
        onError: (err) => setLog((l) => [{ ok: false as const, message: errorMessage(err), at: Date.now() }, ...l].slice(0, 8)),
        onSettled: () => input.current?.focus(),
      },
    );
  };
  const last = log[0];

  return (
    <Card>
      <CardHeader title={<span className="inline-flex items-center gap-2"><ScanLine className="size-4 text-muted" /> Scan tickets</span>} sub="Point a QR scanner at the attendee’s ticket, or type the code." />
      <div className="flex flex-col gap-3 p-4">
        <form
          className="flex gap-2"
          onSubmit={(ev) => {
            ev.preventDefault();
            submit();
          }}
        >
          <Input ref={input} value={code} onChange={(ev) => setCode(ev.target.value)} placeholder="Ticket code" className="font-mono" autoComplete="off" aria-label="Ticket code" />
          <Button type="submit" variant="primary" pending={scan.isPending} disabled={!code.trim()}>
            Check in
          </Button>
        </form>
        {last && (
          <div
            role="status"
            className={
              last.ok
                ? last.again
                  ? "rounded-[10px] border border-warning/40 bg-warning/[0.08] px-4 py-3"
                  : "rounded-[10px] border border-success/40 bg-success/[0.08] px-4 py-3"
                : "rounded-[10px] border border-danger/40 bg-danger/[0.06] px-4 py-3"
            }
          >
            {last.ok ? (
              <>
                <div className="text-[15px] font-semibold">{last.again ? `${last.name} was already checked in` : `${last.name} is in`}</div>
                {last.sub && <div className="text-[13px] text-muted">{last.sub}</div>}
              </>
            ) : (
              <div className="text-[14px] font-medium text-danger">{last.message}</div>
            )}
          </div>
        )}
        {log.length > 1 && (
          <ul className="text-[12.5px] text-muted">
            {log.slice(1).map((r) => (
              <li key={r.at} className="flex gap-2 py-0.5">
                <span className="w-16 tabular-nums">{fmtRelative(new Date(r.at).toISOString())}</span>
                <span>{r.ok ? `${r.name}${r.again ? " (repeat)" : ""}` : r.message}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Card>
  );
}

function Attendees({ e }: { e: EventView }) {
  const q = useApi(api.events.attendees, { id: e.id }, { refetchInterval: 20_000 });
  const [filter, setFilter] = useState<"all" | "going" | "in" | "not_in">("all");
  const [search, setSearch] = useState("");
  const t = search.trim().toLowerCase();
  const rows = q.data?.filter(
    (a) =>
      (filter === "all" || (filter === "going" && a.status === "going") || (filter === "in" && a.checkedInAt) || (filter === "not_in" && a.status === "going" && !a.checkedInAt)) &&
      (!t || `${a.user.name} ${a.user.rollNo ?? ""} ${a.ticketCode}`.toLowerCase().includes(t)),
  );

  const cols: Column<AttendeeView>[] = [
    { key: "user", header: "Attendee", cell: (a) => <UserCell name={a.user.name} sub={a.user.rollNo ?? a.user.subtitle} url={a.user.avatarUrl} />, sort: (a) => a.user.name },
    { key: "status", header: "RSVP", cell: (a) => <StatusPill status={a.status} /> },
    { key: "ticket", header: "Ticket", cell: (a) => <code className="text-[12px]">{a.ticketCode}</code> },
    { key: "in", header: "Checked in", cell: (a) => (a.checkedInAt ? <Pill tone="success">{fmtDateTime(a.checkedInAt)}</Pill> : <span className="text-muted">—</span>), sort: (a) => a.checkedInAt ?? "" },
  ];

  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <h2 className="mr-2 text-sm font-semibold">Attendees</h2>
        <Segmented
          size="sm"
          value={filter}
          onChange={setFilter}
          options={[
            { value: "all", label: "All", count: q.data?.length },
            { value: "going", label: "Going" },
            { value: "in", label: "Checked in" },
            { value: "not_in", label: "Not yet in" },
          ]}
        />
        <SearchInput value={search} onChange={setSearch} placeholder="Name, roll or ticket" className="w-56" />
        <span className="flex-1" />
        <Button
          size="sm"
          icon={Download}
          disabled={!q.data?.length}
          onClick={() =>
            downloadCsv(
              `${e.title.replace(/[^\w]+/g, "-").toLowerCase()}-attendees.csv`,
              (q.data ?? []).map((a) => ({ name: a.user.name, roll_no: a.user.rollNo ?? "", rsvp: a.status, ticket: a.ticketCode, checked_in_at: a.checkedInAt ?? "" })),
            )
          }
        >
          Export CSV
        </Button>
      </div>
      <DataTable
        rows={rows}
        columns={cols}
        rowKey={(a) => a.user.id}
        loading={q.isPending}
        error={q.error}
        onRetry={() => void q.refetch()}
        dense
        maxHeight={520}
        empty={<EmptyState icon={Users} title="No RSVPs yet" body="People who RSVP in the app appear here with their ticket code." compact />}
      />
    </div>
  );
}
