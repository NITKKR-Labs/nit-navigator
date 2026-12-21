import { useMemo, useState } from "react";
import { FlatList, RefreshControl, View } from "react-native";
import { Stack, useRouter } from "expo-router";
import { Image } from "expo-image";
import type { EventView } from "@nav/contracts";
import { api, fixUrl } from "@/lib/api";
import { useApi } from "@/lib/query";
import { useT } from "@/lib/i18n";
import { formatDateTime, formatTimeOf, titleCase } from "@/lib/format";
import { radius, space, useColors } from "@/lib/theme";
import { Card, Chips, EmptyState, ErrorState, Page, Pill, SkeletonList, Text } from "@/components";

const CATS = ["all", "mine", "technical", "cultural", "workshop", "sports", "placement", "academic", "club", "other"] as const;
type Cat = (typeof CATS)[number];

export default function EventsScreen() {
  const t = useT();
  const c = useColors();
  const router = useRouter();
  const [cat, setCat] = useState<Cat>("all");
  const from = useMemo(() => new Date(Date.now() - 6 * 3600_000).toISOString(), []);
  const q = useApi(api.events.list, {
    from,
    category: cat === "all" || cat === "mine" ? undefined : cat,
    mine: cat === "mine" ? true : undefined,
    limit: 60,
  });
  return (
    <Page>
      <Stack.Screen options={{ title: t("h.events") }} />
      <Chips options={CATS.map((x) => ({ value: x, label: x === "all" ? "Upcoming" : x === "mine" ? "My RSVPs" : titleCase(x) }))} value={cat} onChange={setCat} />
      {q.isPending ? (
        <SkeletonList rows={4} />
      ) : q.isError && !q.data ? (
        <ErrorState error={q.error} onRetry={() => void q.refetch()} />
      ) : (
        <FlatList
          data={q.data}
          keyExtractor={(e) => e.id}
          contentContainerStyle={{ padding: space.lg, paddingTop: space.sm, gap: space.md }}
          refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} tintColor={c.brand} />}
          ListEmptyComponent={<EmptyState icon="calendar-outline" title="No upcoming events" body={cat === "mine" ? "Events you RSVP to show up here." : "Try another category, or check back after the next club meeting."} />}
          renderItem={({ item }) => <EventCard e={item} onPress={() => router.push(`/events/${item.id}`)} />}
        />
      )}
    </Page>
  );
}

export function EventCard({ e, onPress }: { e: EventView; onPress: () => void }) {
  const c = useColors();
  const d = new Date(e.startsAt);
  const month = new Intl.DateTimeFormat("en-IN", { month: "short", timeZone: "Asia/Kolkata" }).format(d);
  const day = new Intl.DateTimeFormat("en-IN", { day: "numeric", timeZone: "Asia/Kolkata" }).format(d);
  return (
    <Card onPress={onPress} padded={false} accessibilityLabel={`${e.title}, ${formatDateTime(e.startsAt)}`}>
      {e.coverUrl ? <Image source={{ uri: fixUrl(e.coverUrl) }} style={{ height: 120, backgroundColor: c.skeleton }} contentFit="cover" /> : null}
      <View style={{ flexDirection: "row", gap: space.md, padding: space.lg }}>
        <View style={{ width: 48, alignItems: "center", paddingVertical: 4, borderRadius: radius.control, backgroundColor: c.brandSoft }}>
          <Text variant="small" weight="700" color={c.brandText}>
            {month}
          </Text>
          <Text variant="h2" color={c.brandText}>
            {day}
          </Text>
        </View>
        <View style={{ flex: 1, gap: 4 }}>
          <Text weight="700" numberOfLines={2}>
            {e.title}
          </Text>
          <Text variant="small" muted numberOfLines={1}>
            {formatTimeOf(e.startsAt)} · {e.venue ?? e.room?.code ?? e.building?.name ?? "Venue TBA"}
          </Text>
          <View style={{ flexDirection: "row", gap: 6, flexWrap: "wrap" }}>
            <Pill label={e.club?.name ?? titleCase(e.category)} />
            {e.status === "cancelled" ? <Pill label="Cancelled" tone="danger" /> : null}
            {e.myRsvp?.status === "going" ? <Pill label="Going" tone="success" icon="checkmark" /> : e.myRsvp?.status === "interested" ? <Pill label="Interested" tone="brand" /> : null}
            {e.counts.going ? <Pill label={`${e.counts.going} going`} /> : null}
          </View>
        </View>
      </View>
    </Card>
  );
}
