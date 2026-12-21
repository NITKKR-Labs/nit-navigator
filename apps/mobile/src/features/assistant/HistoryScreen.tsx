import { alert } from "@/lib/dialog";
import { FlatList, RefreshControl } from "react-native";
import { Stack, useRouter } from "expo-router";
import { api } from "@/lib/api";
import { invalidate, useApi, useApiMutation } from "@/lib/query";
import { timeAgo, titleCase } from "@/lib/format";
import { useColors } from "@/lib/theme";
import { EmptyState, ErrorState, IconButton, ListRow, Page, SkeletonList } from "@/components";

export default function HistoryScreen() {
  const router = useRouter();
  const c = useColors();
  const q = useApi(api.ai.conversations);
  const del = useApiMutation(api.ai.deleteConversation, { onSuccess: () => void invalidate(api.ai.conversations), onError: (e) => alert("Couldn't delete", e.message) });
  return (
    <Page>
      <Stack.Screen options={{ title: "Past conversations" }} />
      {q.isPending ? (
        <SkeletonList rows={5} card={false} />
      ) : q.isError && !q.data ? (
        <ErrorState error={q.error} onRetry={() => void q.refetch()} />
      ) : (
        <FlatList
          data={q.data}
          keyExtractor={(x) => x.id}
          refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} tintColor={c.brand} />}
          ListEmptyComponent={<EmptyState icon="sparkles-outline" title="No conversations yet" body="Questions you ask the assistant are kept here so you can pick up later." />}
          renderItem={({ item }) => (
            <ListRow
              icon={item.mode === "placement" ? "briefcase-outline" : "school-outline"}
              title={item.title ?? item.turns[0]?.content ?? "Conversation"}
              subtitle={`${titleCase(item.mode)} · ${timeAgo(item.updatedAt)}`}
              chevron={false}
              onPress={() => router.replace(`/assistant?conversationId=${item.id}`)}
              right={<IconButton icon="trash-outline" label="Delete conversation" color={c.muted} onPress={() => del.mutate({ id: item.id })} />}
            />
          )}
        />
      )}
    </Page>
  );
}
