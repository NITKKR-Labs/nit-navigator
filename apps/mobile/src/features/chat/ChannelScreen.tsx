import { useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Platform, View } from "react-native";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useInfiniteQuery } from "@tanstack/react-query";
import type { ChannelView, MessageView } from "@nav/contracts";
import { api, client, qk } from "@/lib/api";
import { useMe } from "@/lib/auth";
import { chatKey, sortDesc, upsertMessage } from "@/lib/chatCache";
import { queryClient, useApi } from "@/lib/query";
import { useRealtime, useTopic } from "@/lib/realtime";
import { space, useColors } from "@/lib/theme";
import { EmptyState, ErrorState, Page, SkeletonList, Text } from "@/components";
import { Composer } from "./Composer";
import { MessageActions } from "./MessageActions";
import { MessageBubble } from "./MessageBubble";
import { firstName } from "@nav/core";

const PAGE = 40;

export default function ChannelScreen() {
  const { id, draft } = useLocalSearchParams<{ id: string; draft?: string }>();
  const me = useMe();
  const c = useColors();
  const router = useRouter();
  const { send: sendFrame, setActiveChannel } = useRealtime();
  const channel = useApi(api.channels.get, { id });
  const [selected, setSelected] = useState<MessageView | null>(null);
  const [typing, setTyping] = useState<Record<string, { name: string; at: number }>>({});
  const lastTypingSent = useRef(0);

  const q = useInfiniteQuery({
    queryKey: chatKey(id),
    initialPageParam: undefined as number | undefined,
    queryFn: async ({ pageParam }) => sortDesc(await client.call(api.channels.messages, { id, before: pageParam, limit: PAGE })),
    getNextPageParam: (last) => (last.length >= PAGE ? last[last.length - 1]!.id : undefined),
    staleTime: 10_000,
  });
  const messages = useMemo(() => (q.data?.pages.flat() ?? []).filter((m) => m.replyToId == null), [q.data]);
  const newestId = messages[0]?.id;

  // Live updates (message.created is also merged into the cache globally by RealtimeProvider).
  useTopic(`channel:${id}`, (ev) => {
    if (ev.type === "typing") {
      const d = ev.data as { userId: string; name: string };
      if (d.userId !== me.id) setTyping((t) => ({ ...t, [d.userId]: { name: d.name, at: Date.now() } }));
    }
    if (ev.type === "message.created") {
      const m = ev.data as MessageView;
      setTyping((t) => {
        const { [m.author.id]: _, ...rest } = t;
        return rest;
      });
    }
  });

  useEffect(() => {
    setActiveChannel(id);
    return () => setActiveChannel(null);
  }, [id, setActiveChannel]);

  // Expire typing indicators.
  useEffect(() => {
    if (!Object.keys(typing).length) return;
    const t = setTimeout(() => setTyping((x) => Object.fromEntries(Object.entries(x).filter(([, v]) => Date.now() - v.at < 5000))), 5000);
    return () => clearTimeout(t);
  }, [typing]);

  // Mark read up to the newest message and clear the badge locally.
  useEffect(() => {
    if (!newestId) return;
    void client.call(api.channels.markRead, { id, messageId: newestId }).catch(() => {});
    queryClient.setQueryData<ChannelView[]>(qk(api.channels.mine), (list) => list?.map((ch) => (ch.id === id ? { ...ch, unreadCount: 0 } : ch)));
  }, [id, newestId]);

  const ch = channel.data;
  const title = ch?.peer?.name ?? ch?.name ?? "Chat";
  const typingNames = Object.values(typing).map((t) => firstName(t.name));

  return (
    <Page>
      <Stack.Screen options={{ title }} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined} keyboardVerticalOffset={Platform.OS === "ios" ? 90 : 0}>
        {q.isPending ? (
          <SkeletonList rows={6} card={false} />
        ) : q.isError && !q.data ? (
          <ErrorState error={q.error} onRetry={() => void q.refetch()} />
        ) : (
          <FlatList
            inverted
            data={messages}
            keyExtractor={(m) => String(m.id)}
            contentContainerStyle={{ paddingVertical: space.md }}
            onEndReachedThreshold={0.3}
            onEndReached={() => q.hasNextPage && !q.isFetchingNextPage && void q.fetchNextPage()}
            ListFooterComponent={q.isFetchingNextPage ? <ActivityIndicator style={{ margin: space.md }} color={c.brand} /> : undefined}
            ListEmptyComponent={
              <View style={{ transform: [{ scaleY: -1 }] }}>
                <EmptyState icon="chatbubble-ellipses-outline" title="Say hello" body={ch?.peer ? `This is the start of your conversation with ${ch.peer.name}.` : "No messages in this channel yet."} />
              </View>
            }
            renderItem={({ item, index }) => {
              const older = messages[index + 1];
              const showAuthor = !older || older.author.id !== item.author.id || new Date(item.createdAt).getTime() - new Date(older.createdAt).getTime() > 5 * 60_000;
              return (
                <MessageBubble
                  m={item}
                  mine={item.author.id === me.id}
                  showAuthor={showAuthor}
                  onLongPress={() => setSelected(item)}
                  onReact={(emoji) => void client.call(api.channels.react, { id: item.id, emoji }).then(upsertMessage).catch(() => {})}
                  onVote={(optionIndex) => void client.call(api.channels.vote, { id: item.id, optionIndex }).then(upsertMessage).catch(() => {})}
                  onOpenThread={() => router.push(`/chat/thread/${item.id}`)}
                />
              );
            }}
          />
        )}
        {typingNames.length ? (
          <Text variant="small" muted style={{ paddingHorizontal: space.lg, paddingBottom: 4 }} accessibilityLiveRegion="polite">
            {typingNames.join(", ")} {typingNames.length > 1 ? "are" : "is"} typing…
          </Text>
        ) : null}
        <Composer
          channelId={id}
          canPost={ch ? ch.canPost : true}
          initialText={draft}
          onSent={upsertMessage}
          onTyping={() => {
            if (Date.now() - lastTypingSent.current > 3000) {
              lastTypingSent.current = Date.now();
              sendFrame({ op: "typing", channelId: id });
            }
          }}
        />
      </KeyboardAvoidingView>
      <MessageActions m={selected} onClose={() => setSelected(null)} onReply={(m) => router.push(`/chat/thread/${m.id}`)} canModerate={ch?.myRole === "moderator"} />
    </Page>
  );
}
