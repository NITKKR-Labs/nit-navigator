import { ActivityIndicator, FlatList, RefreshControl, View } from "react-native";
import { Stack, useRouter } from "expo-router";
import type { Dashboard, NotificationView } from "@nav/contracts";
import { api, qk } from "@/lib/api";
import { invalidate, queryClient, useApiMutation, useApiPages } from "@/lib/query";
import { useT } from "@/lib/i18n";
import { timeAgo } from "@/lib/format";
import { space, useColors } from "@/lib/theme";
import { Dot, EmptyState, ErrorState, IconButton, ListRow, Page, SkeletonList } from "@/components";

export default function NotificationsScreen() {
  const t = useT();
  const c = useColors();
  const router = useRouter();
  const pages = useApiPages(api.notifications.list, { limit: 30 });
  const items = (pages.data?.pages.flatMap((p) => p.items) ?? []) as NotificationView[];
  const markRead = useApiMutation(api.notifications.markRead, {
    onSuccess: () => {
      queryClient.setQueryData<Dashboard>(qk(api.dashboard.get), (d) => (d ? { ...d, unreadNotifications: 0 } : d));
      void invalidate(api.notifications.list, api.dashboard.get);
    },
  });
  const open = (n: NotificationView) => {
    if (!n.readAt) markRead.mutate({ ids: [n.id] });
    const route = typeof n.data.route === "string" ? n.data.route : null;
    if (route?.startsWith("/")) router.push(route as never);
  };
  return (
    <Page>
      <Stack.Screen
        options={{
          title: t("h.notifications"),
          headerRight: () => <IconButton icon="checkmark-done-outline" label="Mark all as read" onPress={() => markRead.mutate({ all: true })} />,
        }}
      />
      <FlatList
        data={items}
        keyExtractor={(n) => n.id}
        refreshControl={<RefreshControl refreshing={pages.isRefetching && !pages.isFetchingNextPage} onRefresh={() => void pages.refetch()} tintColor={c.brand} />}
        onEndReached={() => pages.hasNextPage && !pages.isFetchingNextPage && void pages.fetchNextPage()}
        ListFooterComponent={pages.isFetchingNextPage ? <ActivityIndicator style={{ margin: space.lg }} color={c.brand} /> : undefined}
        ListEmptyComponent={
          pages.isPending ? (
            <SkeletonList rows={6} card={false} />
          ) : pages.isError ? (
            <ErrorState error={pages.error} onRetry={() => void pages.refetch()} />
          ) : (
            <EmptyState icon="notifications-off-outline" title="You're all caught up" body="Updates on requests, applications, notices and chats land here." />
          )
        }
        renderItem={({ item }) => (
          <ListRow
            left={<View style={{ width: 10, alignItems: "center" }}>{item.readAt ? null : <Dot />}</View>}
            title={item.title}
            subtitle={`${item.body}\n${timeAgo(item.createdAt)}`}
            onPress={() => open(item)}
            chevron={typeof item.data.route === "string"}
          />
        )}
      />
    </Page>
  );
}
