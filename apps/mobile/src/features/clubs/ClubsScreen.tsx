import { useState } from "react";
import { FlatList, RefreshControl, View } from "react-native";
import { Stack, useRouter } from "expo-router";
import { api } from "@/lib/api";
import { useApi } from "@/lib/query";
import { useT } from "@/lib/i18n";
import { titleCase } from "@/lib/format";
import { space, useColors } from "@/lib/theme";
import { Avatar, Card, Chips, EmptyState, ErrorState, Page, Pill, SkeletonList, Text } from "@/components";

export default function ClubsScreen() {
  const t = useT();
  const c = useColors();
  const router = useRouter();
  const [filter, setFilter] = useState<"all" | "mine" | "recruiting">("all");
  const q = useApi(api.clubs.list);
  const data = (q.data ?? []).filter((x) => (filter === "mine" ? !!x.myRole : filter === "recruiting" ? x.isRecruiting : true));
  return (
    <Page>
      <Stack.Screen options={{ title: t("h.clubs") }} />
      <Chips
        options={[
          { value: "all", label: "All clubs" },
          { value: "recruiting", label: "Recruiting" },
          { value: "mine", label: "My clubs" },
        ]}
        value={filter}
        onChange={setFilter}
      />
      {q.isPending ? (
        <SkeletonList rows={5} />
      ) : q.isError && !q.data ? (
        <ErrorState error={q.error} onRetry={() => void q.refetch()} />
      ) : (
        <FlatList
          data={data}
          keyExtractor={(x) => x.id}
          contentContainerStyle={{ padding: space.lg, paddingTop: space.sm, gap: space.md }}
          refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} tintColor={c.brand} />}
          ListEmptyComponent={<EmptyState icon="people-outline" title={filter === "mine" ? "You're not in a club yet" : "No clubs here"} body={filter === "mine" ? "Browse clubs that are recruiting and apply from their page." : undefined} />}
          renderItem={({ item }) => (
            <Card onPress={() => router.push(`/clubs/${item.slug}`)} accessibilityLabel={item.name}>
              <View style={{ flexDirection: "row", gap: space.md, alignItems: "center" }}>
                <Avatar name={item.name} url={item.logoUrl} size={48} />
                <View style={{ flex: 1, gap: 3 }}>
                  <Text weight="700">{item.name}</Text>
                  {item.tagline ? (
                    <Text variant="small" muted numberOfLines={2}>
                      {item.tagline}
                    </Text>
                  ) : null}
                  <View style={{ flexDirection: "row", gap: 6, flexWrap: "wrap" }}>
                    <Pill label={titleCase(item.category)} />
                    <Pill label={`${item.memberCount} members`} />
                    {item.isRecruiting ? <Pill label="Recruiting" tone="accent" /> : null}
                    {item.myRole ? <Pill label={titleCase(item.myRole)} tone="brand" /> : null}
                  </View>
                </View>
              </View>
            </Card>
          )}
        />
      )}
    </Page>
  );
}
