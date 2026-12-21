import { Linking, View } from "react-native";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { Image } from "expo-image";
import type { EventView } from "@nav/contracts";
import { api, qk, fixUrl } from "@/lib/api";
import { invalidate, queryClient, useApi, useApiMutation } from "@/lib/query";
import { useTopic } from "@/lib/realtime";
import { ticketPayload } from "@/lib/scan";
import { formatDateTime, formatTimeOf, titleCase } from "@/lib/format";
import { haptic } from "@/lib/haptics";
import { space, useColors } from "@/lib/theme";
import { Button, Card, ErrorState, InlineError, ListRow, MarkdownText, Pill, QR, Screen, Segmented, SectionHeader, SkeletonList, Stat, StatRow, Text } from "@/components";

export default function EventDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const c = useColors();
  const q = useApi(api.events.get, { id });
  const rsvp = useApiMutation(api.events.rsvp, {
    onSuccess: (e) => {
      haptic.success();
      queryClient.setQueryData(qk(api.events.get, { id }), e);
      void invalidate(api.events.list, api.dashboard.get);
    },
    onError: () => haptic.error(),
  });
  useTopic(`event:${id}`, (ev) => {
    if (ev.type === "event.checkin")
      queryClient.setQueryData<EventView>(qk(api.events.get, { id }), (e) => (e ? { ...e, counts: { ...e.counts, checkedIn: (ev.data as { checkedIn: number }).checkedIn } } : e));
  });

  if (q.isPending) return <SkeletonList rows={3} />;
  if (q.isError && !q.data) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;
  const e = q.data!;
  const past = new Date(e.endsAt).getTime() < Date.now();
  const status = e.myRsvp?.status ?? "not_going";
  return (
    <>
      <Stack.Screen options={{ title: e.club?.name ?? "Event" }} />
      <Screen refreshing={q.isRefetching} onRefresh={() => void q.refetch()}>
        {e.coverUrl ? <Image source={{ uri: fixUrl(e.coverUrl) }} style={{ height: 180, borderRadius: 14, backgroundColor: c.skeleton }} contentFit="cover" /> : null}
        <View style={{ flexDirection: "row", gap: 6, flexWrap: "wrap" }}>
          <Pill label={titleCase(e.category)} tone="brand" />
          {e.status === "cancelled" ? <Pill label="Cancelled" tone="danger" /> : null}
          {e.myCheckedIn ? <Pill label="Checked in" tone="success" icon="checkmark" /> : null}
        </View>
        <Text variant="h2">{e.title}</Text>
        <Card padded={false}>
          <ListRow icon="time-outline" title={formatDateTime(e.startsAt)} subtitle={`until ${formatTimeOf(e.endsAt)}`} />
          <ListRow
            icon="location-outline"
            title={e.venue ?? e.room?.code ?? e.building?.name ?? "Venue TBA"}
            subtitle={e.building ? `${e.building.name} · tap for directions` : null}
            divider={false}
            onPress={e.building ? () => void Linking.openURL(`https://www.google.com/maps/dir/?api=1&destination=${e.building!.lat},${e.building!.lng}`) : undefined}
          />
        </Card>
        <Card>
          <StatRow>
            <Stat label="Going" value={String(e.counts.going)} />
            <Stat label="Interested" value={String(e.counts.interested)} />
            <Stat label="Checked in" value={String(e.counts.checkedIn)} />
            {e.capacity ? <Stat label="Capacity" value={String(e.capacity)} /> : null}
          </StatRow>
        </Card>
        {e.status !== "cancelled" && !past ? (
          <>
            <SectionHeader title="Are you going?" />
            <Segmented
              options={[
                { value: "going", label: "Going" },
                { value: "interested", label: "Interested" },
                { value: "not_going", label: "Not going" },
              ]}
              value={status}
              onChange={(s) => rsvp.mutate({ id, status: s })}
            />
            <InlineError error={rsvp.error} />
          </>
        ) : null}
        {e.myRsvp && e.myRsvp.status === "going" ? (
          <Card style={{ alignItems: "center", gap: space.md }}>
            <Text variant="h3">Your ticket</Text>
            <QR value={ticketPayload(e.myRsvp.ticketCode)} size={200} />
            <Text variant="small" muted selectable>
              {e.myRsvp.ticketCode}
            </Text>
            <Text variant="small" muted center>
              Show this at the entry, or scan the venue's check-in code yourself.
            </Text>
            {!e.myCheckedIn ? <Button title="Check in at venue" icon="qr-code-outline" variant="secondary" onPress={() => router.push("/scan")} /> : null}
          </Card>
        ) : null}
        {e.description ? (
          <Card>
            <MarkdownText>{e.description}</MarkdownText>
          </Card>
        ) : null}
        <Text variant="small" muted>
          Organised by {e.organizer.name}
        </Text>
      </Screen>
    </>
  );
}
