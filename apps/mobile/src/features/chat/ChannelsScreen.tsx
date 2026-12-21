import { FlatList, RefreshControl, View } from "react-native";
import { useRouter } from "expo-router";
import type { ChannelView } from "@nav/contracts";
import { api } from "@/lib/api";
import { useApi } from "@/lib/query";
import { useRealtime } from "@/lib/realtime";
import { timeAgo } from "@/lib/format";
import { radius, space, useColors } from "@/lib/theme";
import { Avatar, Button, EmptyState, ErrorState, Icon, ListRow, Page, SkeletonList, Text } from "@/components";
import { firstName } from "@nav/core";

const kindIcon: Record<string, Parameters<typeof Icon>[0]["name"]> = {
  section: "school-outline",
  batch: "people-outline",
  department: "business-outline",
  club: "flag-outline",
  hostel: "bed-outline",
  course: "book-outline",
  announcement: "megaphone-outline",
};

export default function ChannelsScreen() {
  const c = useColors();
  const router = useRouter();
  const { connected } = useRealtime();
  const q = useApi(api.channels.mine);
  return (
    <Page>
      {!connected && q.data ? (
        <View style={{ backgroundColor: c.warningSoft, paddingHorizontal: space.lg, paddingVertical: 6 }}>
          <Text variant="small" color={c.warning}>
            Reconnecting… new messages will appear when you're back online.
          </Text>
        </View>
      ) : null}
      {q.isPending ? (
        <SkeletonList rows={6} card={false} />
      ) : q.isError && !q.data ? (
        <ErrorState error={q.error} onRetry={() => void q.refetch()} />
      ) : (
        <FlatList
          data={q.data}
          keyExtractor={(ch) => ch.id}
          refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} tintColor={c.brand} />}
          ListEmptyComponent={<EmptyState icon="chatbubbles-outline" title="No conversations yet" body="Your section, batch and club channels appear here automatically. Start a direct message any time." action="New message" onAction={() => router.push("/chat/new")} />}
          ListFooterComponent={q.data?.length ? <View style={{ padding: space.lg }}><Button title="New direct message" icon="create-outline" variant="secondary" onPress={() => router.push("/chat/new")} /></View> : undefined}
          renderItem={({ item }) => <ChannelRow ch={item} onPress={() => router.push(`/chat/${item.id}`)} />}
        />
      )}
    </Page>
  );
}

function ChannelRow({ ch, onPress }: { ch: ChannelView; onPress: () => void }) {
  const c = useColors();
  const name = ch.peer?.name ?? ch.name;
  const unread = ch.unreadCount > 0 && !ch.mutedUntil;
  const left = ch.peer ? (
    <Avatar name={ch.peer.name} url={ch.peer.avatarUrl} size={44} />
  ) : (
    <View style={{ width: 44, height: 44, borderRadius: radius.control + 2, backgroundColor: c.brandSoft, alignItems: "center", justifyContent: "center" }}>
      <Icon name={kindIcon[ch.kind] ?? "chatbubble-ellipses-outline"} size={20} color={c.brandText} />
    </View>
  );
  const preview = ch.lastMessage ? `${ch.peer ? "" : `${firstName(ch.lastMessage.authorName)}: `}${ch.lastMessage.body || "Attachment"}` : (ch.description ?? `${ch.memberCount} members`);
  return (
    <ListRow
      left={left}
      title={name}
      subtitle={preview}
      chevron={false}
      onPress={onPress}
      titleColor={unread ? c.text : undefined}
      numberOfLines={1}
      right={
        <View style={{ alignItems: "flex-end", gap: 4, minWidth: 48 }}>
          {ch.lastMessage ? (
            <Text variant="small" muted style={{ fontSize: 12 }}>
              {timeAgo(ch.lastMessage.createdAt).replace(" ago", "")}
            </Text>
          ) : null}
          {ch.mutedUntil ? (
            <Icon name="notifications-off-outline" size={14} color={c.muted} />
          ) : unread ? (
            <View style={{ minWidth: 22, height: 22, borderRadius: 11, backgroundColor: c.brand, alignItems: "center", justifyContent: "center", paddingHorizontal: 6 }} accessibilityLabel={`${ch.unreadCount} unread`}>
              <Text variant="small" weight="700" color={c.onBrand} style={{ fontSize: 12, lineHeight: 16 }}>
                {ch.unreadCount > 99 ? "99+" : ch.unreadCount}
              </Text>
            </View>
          ) : ch.isReadOnly ? (
            <Icon name="lock-closed-outline" size={14} color={c.muted} />
          ) : null}
        </View>
      }
    />
  );
}
