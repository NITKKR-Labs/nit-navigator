import { useState } from "react";
import { FlatList, RefreshControl, View } from "react-native";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { api } from "@/lib/api";
import { useApi } from "@/lib/query";
import { titleCase } from "@/lib/format";
import { space, useColors } from "@/lib/theme";
import { Button, Card, EmptyState, ErrorState, Page, Pill, SearchField, SkeletonList, Text } from "@/components";

export default function ExperiencesScreen() {
  const { companyId } = useLocalSearchParams<{ companyId?: string }>();
  const c = useColors();
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [submitted, setSubmitted] = useState("");
  const q = useApi(api.placement.experiences, { companyId: companyId || undefined, q: submitted || undefined, limit: 40 });
  return (
    <Page>
      <Stack.Screen options={{ title: "Interview experiences" }} />
      <View style={{ padding: space.lg, paddingBottom: 0, gap: space.sm }}>
        <SearchField placeholder="Search by company or role" value={search} onChangeText={setSearch} onSubmitEditing={() => setSubmitted(search.trim())} />
        <Button title="Share your experience" icon="create-outline" variant="secondary" small onPress={() => router.push("/placement/experiences/new")} />
      </View>
      {q.isPending ? (
        <SkeletonList rows={4} />
      ) : q.isError && !q.data ? (
        <ErrorState error={q.error} onRetry={() => void q.refetch()} />
      ) : (
        <FlatList
          data={q.data}
          keyExtractor={(x) => x.id}
          contentContainerStyle={{ padding: space.lg, gap: space.md }}
          refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} tintColor={c.brand} />}
          ListEmptyComponent={<EmptyState icon="chatbubbles-outline" title="No experiences yet" body="Went through a drive? Your write-up helps the next batch prepare." />}
          renderItem={({ item: x }) => (
            <Card onPress={() => router.push(`/placement/experiences/${x.id}`)}>
              <Text weight="700">
                {x.company.name} · {x.role}
              </Text>
              <Text variant="small" muted>
                {x.year} · {x.isAnonymous || !x.author ? "Anonymous" : x.author.name} · {x.rounds.length} rounds
              </Text>
              <View style={{ flexDirection: "row", marginTop: 6 }}>
                <Pill label={titleCase(x.verdict)} tone={x.verdict === "selected" ? "success" : x.verdict === "rejected" ? "danger" : "neutral"} />
              </View>
              <Text variant="small" muted numberOfLines={2} style={{ marginTop: 6 }}>
                {x.body}
              </Text>
            </Card>
          )}
        />
      )}
    </Page>
  );
}
