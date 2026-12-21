import { useEffect, useMemo, useState } from "react";
import { Linking, Platform, Pressable, ScrollView, View, useWindowDimensions } from "react-native";
import { Stack } from "expo-router";
import Svg, { Circle, G, Path, Rect, Text as SvgText } from "react-native-svg";
import type { BuildingView, RoomView } from "@nav/contracts";
import { api } from "@/lib/api";
import { useApi } from "@/lib/query";
import { useT } from "@/lib/i18n";
import { titleCase } from "@/lib/format";
import { haptic } from "@/lib/haptics";
import { categoryColor, radius, space, useColors } from "@/lib/theme";
import { Button, Card, EmptyState, ErrorState, ListRow, Page, Pill, SearchField, Sheet, Skeleton, Text } from "@/components";

const SVG_FONT = Platform.OS === "web" ? "system-ui, -apple-system, Segoe UI, Roboto, sans-serif" : undefined;

function directions(b: Pick<BuildingView, "lat" | "lng">) {
  void Linking.openURL(`https://www.google.com/maps/dir/?api=1&destination=${b.lat},${b.lng}`);
}

function useDebounced<T>(v: T, ms = 300) {
  const [d, setD] = useState(v);
  useEffect(() => {
    const id = setTimeout(() => setD(v), ms);
    return () => clearTimeout(id);
  }, [v, ms]);
  return d;
}

export default function MapScreen() {
  const t = useT();
  const c = useColors();
  const { width } = useWindowDimensions();
  const buildings = useApi(api.map.buildings, undefined, { staleTime: 60 * 60_000 });
  const [query, setQuery] = useState("");
  const dq = useDebounced(query.trim());
  const search = useApi(api.map.search, { q: dq }, { enabled: dq.length > 0 });
  const [selected, setSelected] = useState<BuildingView | null>(null);
  const [highlightRoom, setHighlightRoom] = useState<RoomView | null>(null);

  const placed = useMemo(() => (buildings.data ?? []).filter((b) => b.mapX != null && b.mapY != null), [buildings.data]);
  const categories = useMemo(() => [...new Set(placed.map((b) => b.category))], [placed]);
  const size = Math.min(width - space.lg * 2, 640);

  const select = (b: BuildingView | undefined, room?: RoomView) => {
    if (!b) return;
    haptic.tap();
    setHighlightRoom(room ?? null);
    setSelected(b);
  };

  return (
    <Page>
      <Stack.Screen options={{ title: t("h.map") }} />
      <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.md }} keyboardShouldPersistTaps="handled">
        <SearchField placeholder="Search a room (e.g. LH-101) or building" value={query} onChangeText={setQuery} />
        {dq ? (
          <Card padded={false}>
            {search.isPending ? (
              <View style={{ padding: space.lg, gap: 8 }}>
                <Skeleton width="60%" />
                <Skeleton width="40%" />
              </View>
            ) : search.isError ? (
              <ErrorState error={search.error} onRetry={() => void search.refetch()} compact />
            ) : search.data!.buildings.length + search.data!.rooms.length === 0 ? (
              <ListRow title="No matches" subtitle="Try the building's short code, or a room number like 201." divider={false} />
            ) : (
              <>
                {search.data!.rooms.slice(0, 8).map((r) => (
                  <ListRow
                    key={r.id}
                    icon="cube-outline"
                    title={`${r.code}${r.name ? ` · ${r.name}` : ""}`}
                    subtitle={`${r.building.name} · floor ${r.floor} · ${titleCase(r.kind)}`}
                    onPress={() => select((buildings.data ?? []).find((b) => b.id === r.building.id), r)}
                  />
                ))}
                {search.data!.buildings.slice(0, 6).map((b) => (
                  <ListRow key={b.id} icon="business-outline" iconColor={categoryColor[b.category]} title={b.name} subtitle={`${b.code} · ${titleCase(b.category)}`} onPress={() => select(b)} />
                ))}
              </>
            )}
          </Card>
        ) : null}
        {buildings.isPending ? (
          <Skeleton height={size} r={radius.card} />
        ) : buildings.isError && !buildings.data ? (
          <ErrorState error={buildings.error} onRetry={() => void buildings.refetch()} />
        ) : placed.length === 0 ? (
          <EmptyState icon="map-outline" title="Map not set up yet" body="Buildings appear here once the admin office places them on the campus plan." />
        ) : (
          <Card padded={false} style={{ alignSelf: "center" }}>
            <Svg width={size} height={size} viewBox="0 0 1000 1000" accessibilityLabel="Schematic campus map">
              <Rect x={0} y={0} width={1000} height={1000} fill={c.surface} />
              {/* A quiet grid suggests the survey plan without pretending to be a satellite map. */}
              {Array.from({ length: 9 }, (_, i) => (i + 1) * 100).map((v) => (
                <G key={v}>
                  <Path d={`M${v} 0 V1000`} stroke={c.border} strokeWidth={1} />
                  <Path d={`M0 ${v} H1000`} stroke={c.border} strokeWidth={1} />
                </G>
              ))}
              {placed.map((b) => {
                const active = selected?.id === b.id;
                const col = categoryColor[b.category] ?? categoryColor.other!;
                return (
                  <G key={b.id} onPress={() => select(b)}>
                    <Circle cx={b.mapX!} cy={b.mapY!} r={active ? 34 : 26} fill={col} fillOpacity={active ? 0.25 : 0.14} />
                    <Circle cx={b.mapX!} cy={b.mapY!} r={active ? 16 : 12} fill={col} stroke={c.surface} strokeWidth={4} />
                    <SvgText x={b.mapX!} y={b.mapY! + 46} fontSize={26} fontWeight="700" fill={c.text} textAnchor="middle" fontFamily={SVG_FONT}>
                      {b.code}
                    </SvgText>
                  </G>
                );
              })}
            </Svg>
          </Card>
        )}
        {categories.length ? (
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.sm }}>
            {categories.map((cat) => (
              <View key={cat} style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: categoryColor[cat] ?? categoryColor.other }} />
                <Text variant="small" muted>
                  {titleCase(cat)}
                </Text>
              </View>
            ))}
          </View>
        ) : null}
        {placed.length ? (
          <Card padded={false}>
            {(buildings.data ?? []).map((b, i, arr) => (
              <ListRow key={b.id} icon="business-outline" iconColor={categoryColor[b.category]} title={b.name} subtitle={`${b.code} · ${b.roomCount} rooms`} divider={i < arr.length - 1} onPress={() => select(b)} />
            ))}
          </Card>
        ) : null}
      </ScrollView>
      <BuildingSheet b={selected} room={highlightRoom} onClose={() => setSelected(null)} />
    </Page>
  );
}

function BuildingSheet({ b, room, onClose }: { b: BuildingView | null; room: RoomView | null; onClose: () => void }) {
  const rooms = useApi(api.map.rooms, { buildingId: b?.id }, { enabled: !!b });
  return (
    <Sheet visible={!!b} onClose={onClose} title={b?.name}>
      {b ? (
        <>
          <View style={{ flexDirection: "row", gap: 6 }}>
            <Pill label={b.code} />
            <Pill label={titleCase(b.category)} tone="brand" />
          </View>
          {room ? (
            <Card tone="accent">
              <Text weight="700">
                {room.code}
                {room.name ? ` · ${room.name}` : ""}
              </Text>
              <Text variant="small" muted>
                Floor {room.floor} · {titleCase(room.kind)}
                {room.capacity ? ` · seats ${room.capacity}` : ""}
              </Text>
            </Card>
          ) : null}
          {b.description ? <Text muted>{b.description}</Text> : null}
          <Button title={Platform.OS === "web" ? "Directions in Google Maps" : "Directions"} icon="navigate" onPress={() => directions(b)} />
          {rooms.data?.length ? (
            <Card padded={false}>
              {rooms.data.slice(0, 40).map((r, i, arr) => (
                <ListRow key={r.id} title={r.code} subtitle={`Floor ${r.floor} · ${titleCase(r.kind)}${r.name ? ` · ${r.name}` : ""}`} divider={i < arr.length - 1} />
              ))}
            </Card>
          ) : null}
        </>
      ) : null}
    </Sheet>
  );
}
