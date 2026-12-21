import { useEffect, useState } from "react";
import { ActivityIndicator, FlatList, RefreshControl, View } from "react-native";
import { Stack, useRouter } from "expo-router";
import type { NoticeView } from "@nav/contracts";
import { api } from "@/lib/api";
import { useApiPages } from "@/lib/query";
import { useT } from "@/lib/i18n";
import { timeAgo, titleCase } from "@/lib/format";
import { space, useColors } from "@/lib/theme";
import { Chips, Dot, EmptyState, ErrorState, Icon, Page, Pill, SearchField, SkeletonList, Text } from "@/components";
import { Pressable } from "react-native";
import { haptic } from "@/lib/haptics";

const CATS = ["all", "urgent", "academic", "exam", "placement", "club", "hostel", "general"] as const;
type Cat = (typeof CATS)[number];

function useDebounced<T>(v: T, ms = 350) {
  const [d, setD] = useState(v);
  useEffect(() => {
    const id = setTimeout(() => setD(v), ms);
    return () => clearTimeout(id);
  }, [v, ms]);
  return d;
}

export default function NoticesScreen() {
  const t = useT();
  const c = useColors();
  const router = useRouter();
  const [cat, setCat] = useState<Cat>("all");
  const [search, setSearch] = useState("");
  const q = useDebounced(search.trim());
  const pages = useApiPages(api.notices.list, { limit: 20, category: cat === "all" ? undefined : cat, q: q || undefined });
  const items = (pages.data?.pages.flatMap((p) => p.items) ?? []) as NoticeView[];

  return (
    <Page>
      <Stack.Screen options={{ title: t("h.notices") }} />
      <FlatList
        data={items}
        keyExtractor={(n) => n.id}
        stickyHeaderIndices={[0]}
        ListHeaderComponent={
          <View style={{ backgroundColor: c.bg, paddingTop: space.md }}>
            <View style={{ paddingHorizontal: space.lg }}>
              <SearchField placeholder="Search notices" value={search} onChangeText={setSearch} />
            </View>
            <Chips options={CATS.map((x) => ({ value: x, label: x === "all" ? "All" : titleCase(x) }))} value={cat} onChange={setCat} />
          </View>
        }
        refreshControl={<RefreshControl refreshing={pages.isRefetching && !pages.isFetchingNextPage} onRefresh={() => void pages.refetch()} tintColor={c.brand} />}
        onEndReachedThreshold={0.4}
        onEndReached={() => pages.hasNextPage && !pages.isFetchingNextPage && void pages.fetchNextPage()}
        ListFooterComponent={pages.isFetchingNextPage ? <ActivityIndicator style={{ margin: space.lg }} color={c.brand} /> : undefined}
        ListEmptyComponent={
          pages.isPending ? (
            <SkeletonList rows={6} />
          ) : pages.isError ? (
            <ErrorState error={pages.error} onRetry={() => void pages.refetch()} />
          ) : (
            <EmptyState icon="megaphone-outline" title={q ? "No notices match" : "No notices here"} body={q ? "Try a different word or clear the category filter." : "New notices for your department, batch and clubs show up here."} />
          )
        }
        renderItem={({ item }) => <NoticeRow n={item} onPress={() => router.push(`/notices/${item.id}`)} />}
      />
    </Page>
  );
}

export function NoticeRow({ n, onPress }: { n: NoticeView; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${n.read ? "" : "Unread. "}${n.title}, from ${n.issuer.label}`}
      onPress={() => {
        haptic.tap();
        onPress();
      }}
      style={({ pressed }) => ({ flexDirection: "row", gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.md, borderBottomWidth: 1, borderBottomColor: c.border, backgroundColor: pressed ? c.surface : "transparent", minHeight: 72 })}
    >
      <View style={{ width: 8, paddingTop: 7 }}>{n.read ? null : <Dot />}</View>
      <View style={{ flex: 1, gap: 4 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
          {n.pinned ? <Icon name="pin" size={13} color={c.accent} /> : null}
          <Pill label={titleCase(n.category)} tone={n.category === "urgent" ? "danger" : n.category === "exam" ? "accent" : "neutral"} />
          {n.signed ? <Pill label="Verified" tone="success" icon="shield-checkmark" /> : null}
          <Text variant="small" muted>
            {timeAgo(n.publishedAt)}
          </Text>
        </View>
        <Text weight={n.read ? "500" : "700"} numberOfLines={2}>
          {n.title}
        </Text>
        <Text variant="small" muted numberOfLines={2}>
          {n.issuer.label} — {n.preview}
        </Text>
      </View>
    </Pressable>
  );
}
