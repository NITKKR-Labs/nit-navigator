import type { InfiniteData } from "@tanstack/react-query";
import type { ChannelView, MessageView } from "@nav/contracts";
import { api, qk } from "./api";
import { queryClient } from "./query";

/**
 * Chat messages are cached as an infinite query per channel.
 * Each page is sorted newest → oldest (what an inverted FlatList wants); page 0 is the newest.
 */
export const chatKey = (channelId: string) => ["chat", channelId] as const;
export type ChatData = InfiniteData<MessageView[], number | undefined>;

export function sortDesc(list: MessageView[]): MessageView[] {
  return [...list].sort((a, b) => b.id - a.id);
}

export function upsertMessage(m: MessageView) {
  queryClient.setQueryData<ChatData>(chatKey(m.channelId), (data) => {
    if (!data) return data;
    let found = false;
    const pages = data.pages.map((p) =>
      p.map((x) => {
        if (x.id === m.id) {
          found = true;
          return m;
        }
        return x;
      }),
    );
    if (!found && m.replyToId == null) pages[0] = sortDesc([m, ...(pages[0] ?? [])]);
    if (!found && m.replyToId != null) {
      // A thread reply: bump the root's reply count in place.
      for (let i = 0; i < pages.length; i++) {
        pages[i] = pages[i]!.map((x) => (x.id === m.replyToId ? { ...x, replyCount: x.replyCount + 1 } : x));
      }
    }
    return { ...data, pages };
  });
}

export function removeMessage(channelId: string, id: number) {
  queryClient.setQueryData<ChatData>(chatKey(channelId), (data) =>
    data ? { ...data, pages: data.pages.map((p) => p.map((x) => (x.id === id ? { ...x, deleted: true, body: "" } : x))) } : data,
  );
}

/** Keep the channel list's preview and unread badge fresh. */
export function touchChannelList(m: MessageView, { unread }: { unread: boolean }) {
  queryClient.setQueryData<ChannelView[]>(qk(api.channels.mine), (list) =>
    list
      ?.map((c) =>
        c.id === m.channelId
          ? {
              ...c,
              unreadCount: unread ? c.unreadCount + 1 : c.unreadCount,
              lastMessage: { id: m.id, body: m.body || (m.poll ? `📊 ${m.poll.question}` : "Attachment"), authorName: m.author.name, createdAt: m.createdAt },
            }
          : c,
      )
      .sort((a, b) => (b.lastMessage?.createdAt ?? "").localeCompare(a.lastMessage?.createdAt ?? "")),
  );
}
