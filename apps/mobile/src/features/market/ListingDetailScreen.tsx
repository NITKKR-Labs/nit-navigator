import { alert } from "@/lib/dialog";
import { useState } from "react";
import { ScrollView, View, useWindowDimensions } from "react-native";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { Image } from "expo-image";
import { api, client, errorMessage, fixUrl } from "@/lib/api";
import { invalidate, useApi, useApiMutation } from "@/lib/query";
import { formatDateTime, formatInr, timeAgo } from "@/lib/format";
import { radius, space, useColors } from "@/lib/theme";
import { Avatar, Button, Card, ErrorState, InlineError, ListRow, Pill, Screen, SkeletonList, Text } from "@/components";
import { KIND_LABEL } from "./MarketScreen";
import { firstName } from "@nav/core";

export default function ListingDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const c = useColors();
  const { width } = useWindowDimensions();
  const q = useApi(api.listings.get, { id });
  const [contacting, setContacting] = useState(false);
  const [contactError, setContactError] = useState<unknown>(null);
  const close = useApiMutation(api.listings.close, {
    onSuccess: () => void invalidate(api.listings.get, api.listings.list),
  });
  if (q.isPending) return <SkeletonList rows={3} />;
  if (q.isError && !q.data) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;
  const l = q.data!;
  const contact = async () => {
    setContacting(true);
    setContactError(null);
    try {
      const ch = await client.call(api.channels.dm, { userId: l.author.id });
      void invalidate(api.channels.mine);
      router.push({ pathname: "/chat/[id]", params: { id: ch.id, draft: `Hi! Is "${l.title}" still available?` } });
    } catch (e) {
      setContactError(e);
    } finally {
      setContacting(false);
    }
  };
  const report = () =>
    alert("Report this listing?", "Moderators will review it.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Report",
        style: "destructive",
        onPress: () =>
          void client
            .call(api.reports.create, { targetType: "listing", targetId: l.id, reason: "Reported from the app" })
            .then(() => alert("Thanks", "We'll take a look."))
            .catch((e) => alert("Couldn't report", errorMessage(e))),
      },
    ]);
  const w = width - space.lg * 2;
  return (
    <>
      <Stack.Screen options={{ title: KIND_LABEL[l.kind] }} />
      <Screen refreshing={q.isRefetching} onRefresh={() => void q.refetch()}>
        {l.photos.length ? (
          <ScrollView horizontal pagingEnabled showsHorizontalScrollIndicator={false} style={{ borderRadius: radius.card }}>
            {l.photos.map((p) => (
              <Image key={p.fileId} source={{ uri: fixUrl(p.url) }} style={{ width: w, height: w * 0.75, backgroundColor: c.skeleton }} contentFit="cover" accessibilityLabel="Listing photo" />
            ))}
          </ScrollView>
        ) : null}
        <View style={{ flexDirection: "row", gap: 6 }}>
          <Pill label={KIND_LABEL[l.kind]} tone="brand" />
          {l.status === "closed" ? <Pill label="Closed" /> : null}
        </View>
        <Text variant="h2">{l.title}</Text>
        {l.price != null ? (
          <Text variant="h3" color={c.brandText}>
            {formatInr(l.price)}
            {l.kind === "ride" ? " per seat" : ""}
          </Text>
        ) : null}
        <Card padded={false}>
          {l.kind === "ride" ? (
            <>
              <ListRow icon="navigate-outline" title={`${l.rideFrom ?? "?"} → ${l.rideTo ?? "?"}`} subtitle={l.rideAt ? formatDateTime(l.rideAt) : null} />
              {l.seats ? <ListRow icon="people-outline" title={`${l.seats} seats`} /> : null}
            </>
          ) : null}
          {l.location ? <ListRow icon="location-outline" title={l.location} /> : null}
          <ListRow left={<Avatar name={l.author.name} url={l.author.avatarUrl} size={36} />} title={l.author.name} subtitle={`${l.author.subtitle ?? ""} · posted ${timeAgo(l.createdAt)}`} divider={false} />
        </Card>
        {l.description ? <Text>{l.description}</Text> : null}
        <InlineError error={contactError ?? close.error} />
        {l.mine ? (
          l.status === "open" ? (
            <Button title="Mark as closed" variant="secondary" loading={close.isPending} onPress={() => close.mutate({ id: l.id })} />
          ) : null
        ) : l.status === "open" ? (
          <Button title={`Message ${firstName(l.author.name)}`} icon="chatbubble-outline" loading={contacting} onPress={() => void contact()} />
        ) : null}
        {!l.mine ? <Button title="Report listing" variant="ghost" icon="flag-outline" onPress={report} /> : null}
        <Text variant="small" muted center>
          Expires {formatDateTime(l.expiresAt)}
        </Text>
      </Screen>
    </>
  );
}
