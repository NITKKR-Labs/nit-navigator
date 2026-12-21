"use client";

import { api, type EventView } from "@nav/contracts";
import { useState } from "react";
import { Dialog } from "@/components/overlay";
import { BuildingSelect, ClubSelect, RoomSelect } from "@/components/pickers";
import { FileUploader, type UploadedFile } from "@/components/file-upload";
import { Button, Checkbox, Field, InlineError, Input, Select, Textarea } from "@/components/ui";
import { EVENT_CATEGORIES } from "@/lib/constants";
import { fromLocalInput, humanize, toLocalInput } from "@/lib/format";
import { useApiMutation } from "@/lib/query";

type F = {
  title: string;
  description: string;
  category: (typeof EVENT_CATEGORIES)[number];
  clubId: string | null;
  startsAt: string;
  endsAt: string;
  venue: string;
  buildingId: string | null;
  roomId: string | null;
  capacity: string;
  rsvpRequired: boolean;
  isPublic: boolean;
  cover: UploadedFile[];
  status: "draft" | "published";
};

function initial(e?: EventView | null): F {
  return {
    title: e?.title ?? "",
    description: e?.description ?? "",
    category: (e?.category as F["category"]) ?? "technical",
    clubId: e?.club?.id ?? null,
    startsAt: toLocalInput(e?.startsAt),
    endsAt: toLocalInput(e?.endsAt),
    venue: e?.venue ?? "",
    buildingId: e?.building?.id ?? null,
    roomId: e?.room?.id ?? null,
    capacity: e?.capacity ? String(e.capacity) : "",
    rsvpRequired: e?.rsvpRequired ?? false,
    isPublic: e?.isPublic ?? true,
    cover: [],
    status: e?.status === "draft" ? "draft" : "published",
  };
}

export function EventFormDialog({ event, open, onClose, onSaved }: { event?: EventView | null; open: boolean; onClose: () => void; onSaved?: (e: EventView) => void }) {
  return open ? <EventForm key={event?.id ?? "new"} event={event} onClose={onClose} onSaved={onSaved} /> : null;
}

function EventForm({ event, onClose, onSaved }: { event?: EventView | null; onClose: () => void; onSaved?: (e: EventView) => void }) {
  const [f, setF] = useState<F>(() => initial(event));
  const opts = {
    invalidate: [api.events.list, api.events.get],
    silent: true,
    onSuccess: (e: EventView) => {
      onClose();
      onSaved?.(e);
    },
  };
  const create = useApiMutation(api.events.create, { ...opts, success: (e) => (e.status === "draft" ? "Draft saved" : "Event published") });
  const update = useApiMutation(api.events.update, { ...opts, success: "Event updated" });
  const startIso = fromLocalInput(f.startsAt);
  const endIso = fromLocalInput(f.endsAt);
  const timeErr = startIso && endIso && endIso <= startIso ? "Must end after it starts" : null;
  const valid = f.title.trim() && startIso && endIso && !timeErr;

  const submit = () => {
    if (!startIso || !endIso) return;
    const body = {
      title: f.title.trim(),
      description: f.description,
      category: f.category,
      clubId: f.clubId,
      startsAt: startIso,
      endsAt: endIso,
      venue: f.venue.trim() || null,
      buildingId: f.buildingId,
      roomId: f.roomId,
      capacity: f.capacity ? Number(f.capacity) : null,
      rsvpRequired: f.rsvpRequired,
      isPublic: f.isPublic,
      status: f.status,
      ...(f.cover[0] ? { coverFileId: f.cover[0].fileId } : {}),
    };
    if (event) update.mutate({ id: event.id, ...body });
    else create.mutate(body);
  };

  return (
    <Dialog
      open
      onClose={onClose}
      title={event ? `Edit ${event.title}` : "New event"}
      size="lg"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button variant="primary" pending={create.isPending || update.isPending} disabled={!valid} onClick={submit}>
            {event ? "Save event" : f.status === "draft" ? "Save draft" : "Publish event"}
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-2 gap-3">
        <div className="col-span-2"><InlineError error={create.error ?? update.error} /></div>
        <Field label="Title" className="col-span-2" required><Input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} maxLength={140} /></Field>
        <Field label="Category">
          <Select value={f.category} onChange={(e) => setF({ ...f, category: e.target.value as F["category"] })}>
            {EVENT_CATEGORIES.map((c) => <option key={c} value={c}>{humanize(c)}</option>)}
          </Select>
        </Field>
        <Field label="Organised by club"><ClubSelect value={f.clubId} onChange={(v) => setF({ ...f, clubId: v })} placeholder="No club (institute event)" /></Field>
        <Field label="Starts (IST)" required><Input type="datetime-local" value={f.startsAt} onChange={(e) => setF({ ...f, startsAt: e.target.value, endsAt: f.endsAt || e.target.value })} /></Field>
        <Field label="Ends (IST)" required error={timeErr}><Input type="datetime-local" value={f.endsAt} onChange={(e) => setF({ ...f, endsAt: e.target.value })} /></Field>
        <Field label="Building"><BuildingSelect value={f.buildingId} onChange={(v) => setF({ ...f, buildingId: v, roomId: null })} placeholder="No building" /></Field>
        <Field label="Room"><RoomSelect buildingId={f.buildingId} value={f.roomId} onChange={(v) => setF({ ...f, roomId: v })} /></Field>
        <Field label="Venue text" hint="Shown to students, e.g. “OAT, near the library”" className="col-span-2"><Input value={f.venue} onChange={(e) => setF({ ...f, venue: e.target.value })} maxLength={140} /></Field>
        <Field label="Capacity" hint="Leave empty for no limit"><Input type="number" min={1} value={f.capacity} onChange={(e) => setF({ ...f, capacity: e.target.value })} /></Field>
        <Field label="Status">
          <Select value={f.status} onChange={(e) => setF({ ...f, status: e.target.value as F["status"] })}>
            <option value="published">Published</option>
            <option value="draft">Draft (only organisers see it)</option>
          </Select>
        </Field>
        <Field label="Description" className="col-span-2" hint="Markdown supported"><Textarea value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} className="min-h-28" /></Field>
        <div className="col-span-2 flex flex-wrap gap-6">
          <Checkbox checked={f.rsvpRequired} onChange={(v) => setF({ ...f, rsvpRequired: v })} label="RSVP required" hint="Attendees get a ticket QR to show at the door." />
          <Checkbox checked={f.isPublic} onChange={(v) => setF({ ...f, isPublic: v })} label="Open to everyone" hint="Off: only club members see it." />
        </div>
        <Field label="Cover image" className="col-span-2" hint={event?.coverUrl ? "Uploading replaces the current cover." : undefined}>
          <FileUploader value={f.cover} onChange={(c) => setF({ ...f, cover: c })} purpose="cover" multiple={false} accept="image/*" visibility="public" label="Upload cover" />
        </Field>
      </div>
    </Dialog>
  );
}
