import { useState } from "react";
import { FlatList, KeyboardAvoidingView, Platform, View } from "react-native";
import { Stack, useLocalSearchParams } from "expo-router";
import type { MessageView } from "@nav/contracts";
import { api, client, qk } from "@/lib/api";
import { useMe } from "@/lib/auth";
import { upsertMessage } from "@/lib/chatCache";
import { queryClient, useApi } from "@/lib/query";
import { useTopic } from "@/lib/realtime";
import { space, useColors } from "@/lib/theme";
import { ErrorState, Page, SkeletonList, Text } from "@/components";
import { Composer } from "./Composer";
import { MessageActions } from "./MessageActions";
import { MessageBubble } from "./MessageBubble";

export default function ThreadScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const rootId = Number(id);
  const me = useMe();
  const c = useColors();
  const key = qk(api.channels.thread, { id: rootId });
  const q = useApi(api.channels.thread, { id: rootId });
  const [selected, setSelected] = useState<MessageView | null>(null);

  const merge = (m: MessageView) =>
    queryClient.setQueryData<{ root: MessageView; replies: MessageView[] }>(key, (d) => {
      if (!d) return d;
      if (m.id === d.root.id) return { ...d, root: m };
      if (m.replyToId !== d.root.id) return d;
      const exists = d.replies.some((r) => r.id === m.id);
      return { ...d, replies: exists ? d.replies.map((r) => (r.id === m.id ? m : r)) : [...d.replies, m] };
    });

  useTopic(q.data ? `channel:${q.data.root.channelId}` : null, (ev) => {
    if (ev.type === "message.created" || ev.type === "message.updated") merge(ev.data as MessageView);
  });

  if (q.isPending) return <SkeletonList rows={4} card={false} />;
  if (q.isError && !q.data) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;
  const { root, replies } = q.data!;
  const react = (m: MessageView, emoji: string) => void client.call(api.channels.react, { id: m.id, emoji }).then((x) => (merge(x), upsertMessage(x))).catch(() => {});
  const vote = (m: MessageView, optionIndex: number) => void client.call(api.channels.vote, { id: m.id, optionIndex }).then((x) => (merge(x), upsertMessage(x))).catch(() => {});

  return (
    <Page>
      <Stack.Screen options={{ title: "Thread" }} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined} keyboardVerticalOffset={Platform.OS === "ios" ? 90 : 0}>
        <FlatList
          data={replies}
          keyExtractor={(m) => String(m.id)}
          contentContainerStyle={{ paddingVertical: space.md }}
          ListHeaderComponent={
            <View style={{ borderBottomWidth: 1, borderBottomColor: c.border, paddingBottom: space.md, marginBottom: space.sm }}>
              <MessageBubble m={root} mine={root.author.id === me.id} showAuthor onLongPress={() => setSelected(root)} onReact={(e) => react(root, e)} onVote={(i) => vote(root, i)} />
              <Text variant="small" muted style={{ paddingHorizontal: space.lg, marginTop: space.sm }}>
                {replies.length} {replies.length === 1 ? "reply" : "replies"}
              </Text>
            </View>
          }
          renderItem={({ item, index }) => (
            <MessageBubble m={item} mine={item.author.id === me.id} showAuthor={replies[index - 1]?.author.id !== item.author.id} onLongPress={() => setSelected(item)} onReact={(e) => react(item, e)} onVote={(i) => vote(item, i)} />
          )}
        />
        <Composer
          channelId={root.channelId}
          replyToId={root.id}
          canPost
          onSent={(m) => {
            merge(m);
            upsertMessage(m);
          }}
        />
      </KeyboardAvoidingView>
      <MessageActions m={selected} onClose={() => setSelected(null)} onReply={() => {}} canModerate={false} />
    </Page>
  );
}
