import { FlatList, RefreshControl } from "react-native";
import { Stack, useRouter } from "expo-router";
import { api } from "@/lib/api";
import { useApi } from "@/lib/query";
import { formatDate, titleCase } from "@/lib/format";
import { space, useColors } from "@/lib/theme";
import { Card, EmptyState, ErrorState, ListRow, Page, Pill, SkeletonList } from "@/components";

const tone = { applied: "brand", shortlisted: "accent", selected: "success", rejected: "danger", withdrawn: "neutral" } as const;

export default function ApplicationsScreen() {
  const c = useColors();
  const router = useRouter();
  const q = useApi(api.placement.myApplications);
  return (
    <Page>
      <Stack.Screen options={{ title: "My applications" }} />
      {q.isPending ? (
        <SkeletonList rows={4} />
      ) : q.isError && !q.data ? (
        <ErrorState error={q.error} onRetry={() => void q.refetch()} />
      ) : (
        <FlatList
          data={q.data}
          keyExtractor={(a) => a.id}
          contentContainerStyle={{ padding: space.lg }}
          refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} tintColor={c.brand} />}
          ListEmptyComponent={<EmptyState icon="paper-plane-outline" title="No applications yet" body="Apply to an open drive and track every round here." action="Browse drives" onAction={() => router.back()} />}
          renderItem={({ item: a, index }) => (
            <Card padded={false} style={{ marginBottom: space.sm }}>
              <ListRow title={a.drive.company} subtitle={`${a.drive.title} · applied ${formatDate(a.appliedAt)}`} right={<Pill label={titleCase(a.status)} tone={tone[a.status]} />} divider={false} onPress={() => router.push(`/placement/${a.drive.id}`)} />
            </Card>
          )}
        />
      )}
    </Page>
  );
}
