import { useState } from "react";
import { FlatList, RefreshControl, View } from "react-native";
import { Stack, useRouter } from "expo-router";
import { Image } from "expo-image";
import type { ListingView } from "@nav/contracts";
import { api, fixUrl } from "@/lib/api";
import { useApi } from "@/lib/query";
import { useT } from "@/lib/i18n";
import { formatDateTime, formatInr, timeAgo } from "@/lib/format";
import { radius, space, useColors } from "@/lib/theme";
import { Button, Card, Chips, EmptyState, ErrorState, Icon, Page, Pill, SearchField, SkeletonList, Text } from "@/components";

export const KIND_LABEL: Record<ListingView["kind"], string> = { sell: "For sale", buy: "Wanted", lost: "Lost", found: "Found", ride: "Ride share" };
type Tab = "sell" | "buy" | "lostfound" | "ride" | "mine";

export default function MarketScreen() {
  const t = useT();
  const c = useColors();
  const router = useRouter();
  const [tab, setTab] = useState<Tab>("sell");
  const [search, setSearch] = useState("");
  const [submitted, setSubmitted] = useState("");
  const q = useApi(api.listings.list, {
    kind: tab === "lostfound" || tab === "mine" ? undefined : tab,
    mine: tab === "mine" ? true : undefined,
    q: submitted || undefined,
    limit: 50,
  });
  const data = (q.data ?? []).filter((l) => (tab === "lostfound" ? l.kind === "lost" || l.kind === "found" : true));
  return (
    <Page>
      <Stack.Screen options={{ title: t("h.market") }} />
      <Chips
        options={[
          { value: "sell", label: "Buy & sell" },
          { value: "buy", label: "Wanted" },
          { value: "lostfound", label: "Lost & found" },
          { value: "ride", label: "Rides" },
          { value: "mine", label: "My posts" },
        ]}
        value={tab}
        onChange={setTab}
      />
      <View style={{ paddingHorizontal: space.lg, flexDirection: "row", gap: space.sm, alignItems: "center" }}>
        <View style={{ flex: 1 }}>
          <SearchField placeholder="Search listings" value={search} onChangeText={setSearch} onSubmitEditing={() => setSubmitted(search.trim())} />
        </View>
        <Button title="Post" icon="add" small onPress={() => router.push(`/market/new?kind=${tab === "lostfound" ? "lost" : tab === "mine" ? "sell" : tab}`)} />
      </View>
      {q.isPending ? (
        <SkeletonList rows={4} />
      ) : q.isError && !q.data ? (
        <ErrorState error={q.error} onRetry={() => void q.refetch()} />
      ) : (
        <FlatList
          data={data}
          keyExtractor={(l) => l.id}
          numColumns={tab === "sell" || tab === "buy" ? 2 : 1}
          key={tab === "sell" || tab === "buy" ? "grid" : "list"}
          columnWrapperStyle={tab === "sell" || tab === "buy" ? { gap: space.md } : undefined}
          contentContainerStyle={{ padding: space.lg, gap: space.md }}
          refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} tintColor={c.brand} />}
          ListEmptyComponent={<EmptyState icon="pricetags-outline" title="Nothing posted yet" body="Post something to sell, report a lost item, or offer a ride." action="Create a post" onAction={() => router.push("/market/new")} />}
          renderItem={({ item }) => (tab === "sell" || tab === "buy" ? <GridCard l={item} /> : <RowCard l={item} />)}
        />
      )}
    </Page>
  );
}

function GridCard({ l }: { l: ListingView }) {
  const c = useColors();
  const router = useRouter();
  return (
    <Card padded={false} onPress={() => router.push(`/market/${l.id}`)} style={{ flex: 1 }} accessibilityLabel={`${l.title}${l.price != null ? `, ${formatInr(l.price)}` : ""}`}>
      {l.photos[0] ? (
        <Image source={{ uri: fixUrl(l.photos[0].url) }} style={{ aspectRatio: 1, backgroundColor: c.skeleton }} contentFit="cover" />
      ) : (
        <View style={{ aspectRatio: 1, backgroundColor: c.brandSoft, alignItems: "center", justifyContent: "center" }}>
          <Icon name="image-outline" size={28} color={c.brandText} />
        </View>
      )}
      <View style={{ padding: space.md, gap: 2 }}>
        <Text weight="700" color={c.brandText}>
          {l.price != null ? formatInr(l.price) : KIND_LABEL[l.kind]}
        </Text>
        <Text variant="small" weight="600" numberOfLines={2}>
          {l.title}
        </Text>
        <Text variant="small" muted numberOfLines={1}>
          {timeAgo(l.createdAt)}
          {l.status === "closed" ? " · closed" : ""}
        </Text>
      </View>
    </Card>
  );
}

function RowCard({ l }: { l: ListingView }) {
  const c = useColors();
  const router = useRouter();
  return (
    <Card onPress={() => router.push(`/market/${l.id}`)}>
      <View style={{ flexDirection: "row", gap: space.md }}>
        {l.photos[0] ? <Image source={{ uri: fixUrl(l.photos[0].url) }} style={{ width: 64, height: 64, borderRadius: radius.control, backgroundColor: c.skeleton }} /> : null}
        <View style={{ flex: 1, gap: 3 }}>
          <View style={{ flexDirection: "row", gap: 6 }}>
            <Pill label={KIND_LABEL[l.kind]} tone={l.kind === "lost" ? "danger" : l.kind === "found" ? "success" : "brand"} />
            {l.status === "closed" ? <Pill label="Closed" /> : null}
          </View>
          <Text weight="700">{l.kind === "ride" && l.rideFrom && l.rideTo ? `${l.rideFrom} → ${l.rideTo}` : l.title}</Text>
          <Text variant="small" muted numberOfLines={2}>
            {l.kind === "ride"
              ? [l.rideAt ? formatDateTime(l.rideAt) : null, l.seats ? `${l.seats} seats` : null, l.price != null ? `${formatInr(l.price)} each` : null].filter(Boolean).join(" · ")
              : [l.location, timeAgo(l.createdAt)].filter(Boolean).join(" · ")}
          </Text>
        </View>
      </View>
    </Card>
  );
}
