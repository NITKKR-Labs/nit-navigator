"use client";

import { api, type BuildingView, type RoomView } from "@nav/contracts";
import { Building2, DoorOpen, Plus } from "lucide-react";
import { useMemo, useState } from "react";
import { DataTable, type Column } from "@/components/data-table";
import { Dialog } from "@/components/overlay";
import { BuildingSelect, SearchInput } from "@/components/pickers";
import { Button, EmptyState, Field, InlineError, Input, PageHeader, Pill, Segmented, Select, Textarea, Toolbar } from "@/components/ui";
import { humanize } from "@/lib/format";
import { useApi, useApiMutation } from "@/lib/query";

const BUILDING_CATS = ["academic", "admin", "hostel", "food", "sports", "library", "medical", "other"] as const;
const ROOM_KINDS = ["classroom", "lab", "hall", "office", "library", "hostel", "other"] as const;

export default function MapPage() {
  const [tab, setTab] = useState<"buildings" | "rooms">("buildings");
  const [q, setQ] = useState("");
  const [buildingId, setBuildingId] = useState<string | null>(null);
  const [creating, setCreating] = useState<"building" | "room" | null>(null);
  const buildings = useApi(api.map.buildings, undefined);
  const rooms = useApi(api.map.rooms, tab === "rooms" ? (buildingId ? { buildingId } : {}) : null);

  const t = q.trim().toLowerCase();
  const bRows = useMemo(() => buildings.data?.filter((b) => !t || `${b.code} ${b.name}`.toLowerCase().includes(t)), [buildings.data, t]);
  const rRows = useMemo(() => rooms.data?.filter((r) => !t || `${r.code} ${r.name ?? ""} ${r.building.code}`.toLowerCase().includes(t)), [rooms.data, t]);

  const bCols: Column<BuildingView>[] = [
    { key: "code", header: "Code", cell: (b) => <span className="font-semibold">{b.code}</span>, sort: (b) => b.code, width: 110 },
    { key: "name", header: "Name", cell: (b) => <div><div className="font-medium">{b.name}</div>{b.description && <div className="max-w-md truncate text-xs text-muted">{b.description}</div>}</div>, sort: (b) => b.name },
    { key: "cat", header: "Category", cell: (b) => <Pill>{humanize(b.category)}</Pill>, sort: (b) => b.category },
    { key: "rooms", header: "Rooms", cell: (b) => b.roomCount, sort: (b) => b.roomCount, align: "right" },
    { key: "geo", header: "Coordinates", cell: (b) => <span className="text-xs text-muted tabular-nums">{b.lat.toFixed(5)}, {b.lng.toFixed(5)}</span> },
    { key: "mapxy", header: "Campus map x,y", cell: (b) => <span className="text-xs text-muted tabular-nums">{b.mapX != null ? `${b.mapX}, ${b.mapY}` : "—"}</span> },
  ];
  const rCols: Column<RoomView>[] = [
    { key: "code", header: "Room", cell: (r) => <span className="font-semibold">{r.code}</span>, sort: (r) => r.code },
    { key: "name", header: "Name", cell: (r) => r.name ?? <span className="text-muted">—</span>, sort: (r) => r.name },
    { key: "b", header: "Building", cell: (r) => `${r.building.code} — ${r.building.name}`, sort: (r) => r.building.code },
    { key: "floor", header: "Floor", cell: (r) => (r.floor === 0 ? "Ground" : r.floor), sort: (r) => r.floor, align: "right" },
    { key: "kind", header: "Kind", cell: (r) => <Pill>{humanize(r.kind)}</Pill>, sort: (r) => r.kind },
    { key: "cap", header: "Capacity", cell: (r) => r.capacity ?? "—", sort: (r) => r.capacity, align: "right" },
  ];

  return (
    <>
      <PageHeader
        title="Buildings & rooms"
        description="Places students can search for on the campus map, and the rooms that timetables and events point to."
        actions={
          <>
            <Button icon={DoorOpen} onClick={() => setCreating("room")}>
              New room
            </Button>
            <Button variant="primary" icon={Plus} onClick={() => setCreating("building")}>
              New building
            </Button>
          </>
        }
      />
      <Toolbar>
        <Segmented value={tab} onChange={setTab} options={[{ value: "buildings", label: "Buildings", count: buildings.data?.length }, { value: "rooms", label: "Rooms" }]} />
        <SearchInput value={q} onChange={setQ} placeholder={tab === "buildings" ? "Search buildings" : "Search rooms"} />
        {tab === "rooms" && <BuildingSelect value={buildingId} onChange={setBuildingId} placeholder="All buildings" className="w-64" />}
      </Toolbar>
      {tab === "buildings" ? (
        <DataTable
          rows={bRows}
          columns={bCols}
          rowKey={(b) => b.id}
          loading={buildings.isPending}
          error={buildings.error}
          onRetry={() => void buildings.refetch()}
          onRowClick={(b) => {
            setBuildingId(b.id);
            setTab("rooms");
            setQ("");
          }}
          empty={<EmptyState icon={Building2} title={t ? "No buildings match" : "No buildings yet"} body={t ? undefined : "Add the academic blocks, hostels and other landmarks."} compact />}
        />
      ) : (
        <DataTable
          rows={rRows}
          columns={rCols}
          rowKey={(r) => r.id}
          loading={rooms.isPending}
          error={rooms.error}
          onRetry={() => void rooms.refetch()}
          empty={<EmptyState icon={DoorOpen} title="No rooms here" body="Add classrooms and labs so timetables and events can point to them." compact action={<Button icon={Plus} onClick={() => setCreating("room")}>New room</Button>} />}
        />
      )}
      <BuildingDialog open={creating === "building"} onClose={() => setCreating(null)} />
      <RoomDialog open={creating === "room"} onClose={() => setCreating(null)} defaultBuilding={buildingId} />
    </>
  );
}

function BuildingDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [f, setF] = useState({ code: "", name: "", category: "academic" as (typeof BUILDING_CATS)[number], description: "", lat: "29.9480", lng: "76.8160", mapX: "", mapY: "" });
  const create = useApiMutation(api.map.createBuilding, {
    invalidate: [api.map.buildings],
    success: (b) => `Added ${b.name}`,
    silent: true,
    onSuccess: () => {
      setF({ ...f, code: "", name: "", description: "", mapX: "", mapY: "" });
      onClose();
    },
  });
  const lat = Number(f.lat);
  const lng = Number(f.lng);
  const valid = f.code.trim() && f.name.trim() && Number.isFinite(lat) && Number.isFinite(lng) && f.lat !== "" && f.lng !== "";
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="New building"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button
            variant="primary"
            pending={create.isPending}
            disabled={!valid}
            onClick={() =>
              create.mutate({
                code: f.code.trim(),
                name: f.name.trim(),
                category: f.category,
                description: f.description.trim() || null,
                lat,
                lng,
                mapX: f.mapX ? Number(f.mapX) : null,
                mapY: f.mapY ? Number(f.mapY) : null,
              })
            }
          >
            Create building
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-2 gap-3">
        <div className="col-span-2"><InlineError error={create.error} /></div>
        <Field label="Code" required><Input value={f.code} onChange={(e) => setF({ ...f, code: e.target.value })} placeholder="LHC" /></Field>
        <Field label="Category">
          <Select value={f.category} onChange={(e) => setF({ ...f, category: e.target.value as typeof f.category })}>
            {BUILDING_CATS.map((c) => <option key={c} value={c}>{humanize(c)}</option>)}
          </Select>
        </Field>
        <Field label="Name" className="col-span-2" required><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Lecture Hall Complex" /></Field>
        <Field label="Description" className="col-span-2"><Textarea value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} className="min-h-16" /></Field>
        <Field label="Latitude" required><Input inputMode="decimal" value={f.lat} onChange={(e) => setF({ ...f, lat: e.target.value })} /></Field>
        <Field label="Longitude" required><Input inputMode="decimal" value={f.lng} onChange={(e) => setF({ ...f, lng: e.target.value })} /></Field>
        <Field label="Campus map X" hint="0–1000 on the illustrated map"><Input type="number" min={0} max={1000} value={f.mapX} onChange={(e) => setF({ ...f, mapX: e.target.value })} /></Field>
        <Field label="Campus map Y"><Input type="number" min={0} max={1000} value={f.mapY} onChange={(e) => setF({ ...f, mapY: e.target.value })} /></Field>
      </div>
    </Dialog>
  );
}

function RoomDialog({ open, onClose, defaultBuilding }: { open: boolean; onClose: () => void; defaultBuilding: string | null }) {
  const [f, setF] = useState({ buildingId: defaultBuilding, code: "", name: "", floor: "0", capacity: "", kind: "classroom" as (typeof ROOM_KINDS)[number] });
  const create = useApiMutation(api.map.createRoom, {
    invalidate: [api.map.rooms, api.map.buildings],
    success: (r) => `Added room ${r.code}`,
    silent: true,
    onSuccess: () => {
      setF({ ...f, code: "", name: "", capacity: "" });
      onClose();
    },
  });
  const buildingId = f.buildingId ?? defaultBuilding;
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="New room"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button
            variant="primary"
            pending={create.isPending}
            disabled={!buildingId || !f.code.trim()}
            onClick={() =>
              buildingId &&
              create.mutate({
                buildingId,
                code: f.code.trim(),
                name: f.name.trim() || null,
                floor: Number(f.floor) || 0,
                capacity: f.capacity ? Number(f.capacity) : null,
                kind: f.kind,
              })
            }
          >
            Create room
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-2 gap-3">
        <div className="col-span-2"><InlineError error={create.error} /></div>
        <Field label="Building" className="col-span-2" required><BuildingSelect value={buildingId} onChange={(v) => setF({ ...f, buildingId: v })} /></Field>
        <Field label="Room code" required><Input value={f.code} onChange={(e) => setF({ ...f, code: e.target.value })} placeholder="LHC-101" /></Field>
        <Field label="Kind">
          <Select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value as typeof f.kind })}>
            {ROOM_KINDS.map((k) => <option key={k} value={k}>{humanize(k)}</option>)}
          </Select>
        </Field>
        <Field label="Name" className="col-span-2"><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Optional, e.g. Seminar Hall" /></Field>
        <Field label="Floor" hint="0 is ground, negative for basements"><Input type="number" min={-2} max={20} value={f.floor} onChange={(e) => setF({ ...f, floor: e.target.value })} /></Field>
        <Field label="Capacity"><Input type="number" min={1} value={f.capacity} onChange={(e) => setF({ ...f, capacity: e.target.value })} /></Field>
      </div>
    </Dialog>
  );
}
