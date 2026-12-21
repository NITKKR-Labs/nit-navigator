import { Pressable, View } from "react-native";
import type { MessageView } from "@nav/contracts";
import { formatTimeOf } from "@/lib/format";
import { openFile } from "@/lib/files";
import { haptic } from "@/lib/haptics";
import { radius, space, useColors } from "@/lib/theme";
import { Avatar, Icon, MarkdownText, Text } from "@/components";

type Props = {
  m: MessageView;
  mine: boolean;
  showAuthor: boolean;
  onLongPress: () => void;
  onReact: (emoji: string) => void;
  onVote: (index: number) => void;
  onOpenThread?: () => void;
};

export function MessageBubble({ m, mine, showAuthor, onLongPress, onReact, onVote, onOpenThread }: Props) {
  const c = useColors();
  if (m.deleted) {
    return (
      <View style={{ paddingHorizontal: space.lg, paddingVertical: 4, alignItems: mine ? "flex-end" : "flex-start" }}>
        <Text variant="small" muted style={{ fontStyle: "italic" }}>
          Message deleted
        </Text>
      </View>
    );
  }
  const bg = mine ? c.brand : c.surface;
  const fg = mine ? c.onBrand : c.text;
  return (
    <View style={{ flexDirection: "row", paddingHorizontal: space.md, paddingTop: showAuthor ? space.sm : 2, gap: space.sm, justifyContent: mine ? "flex-end" : "flex-start" }}>
      {!mine ? <View style={{ width: 32 }}>{showAuthor ? <Avatar name={m.author.name} url={m.author.avatarUrl} size={32} /> : null}</View> : null}
      <View style={{ maxWidth: "80%", gap: 4, alignItems: mine ? "flex-end" : "flex-start" }}>
        {showAuthor && !mine ? (
          <Text variant="small" weight="600" muted>
            {m.author.name}
          </Text>
        ) : null}
        <Pressable
          onLongPress={() => {
            haptic.press();
            onLongPress();
          }}
          delayLongPress={300}
          accessibilityRole="text"
          accessibilityLabel={`${mine ? "You" : m.author.name}: ${m.body || (m.poll ? `Poll: ${m.poll.question}` : "attachment")}. ${formatTimeOf(m.createdAt)}`}
          accessibilityHint="Long press for reactions, reply and more"
          style={{ backgroundColor: bg, borderRadius: radius.card, borderWidth: mine ? 0 : 1, borderColor: c.border, paddingHorizontal: space.md, paddingVertical: space.sm, gap: 6 }}
        >
          {m.pinned ? (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
              <Icon name="pin" size={12} color={mine ? c.onBrand : c.accent} />
              <Text variant="small" color={mine ? c.onBrand : c.accentText}>
                Pinned
              </Text>
            </View>
          ) : null}
          {m.body ? (
            mine ? (
              <Text color={fg}>{m.body}</Text>
            ) : (
              <MarkdownText>{m.body}</MarkdownText>
            )
          ) : null}
          {m.poll ? <Poll m={m} mine={mine} onVote={onVote} /> : null}
          {m.attachments.map((a) => (
            <Pressable
              key={a.fileId}
              accessibilityRole="button"
              accessibilityLabel={`Open ${a.name}`}
              onPress={() => void openFile(a.fileId)}
              style={{ flexDirection: "row", alignItems: "center", gap: 6, padding: space.sm, minHeight: 40, borderRadius: radius.control, backgroundColor: mine ? "#FFFFFF22" : c.bg }}
            >
              <Icon name={a.mime.startsWith("image/") ? "image-outline" : "document-outline"} size={16} color={fg} />
              <Text variant="small" color={fg} numberOfLines={1} style={{ flexShrink: 1 }}>
                {a.name}
              </Text>
            </Pressable>
          ))}
          <Text variant="small" color={mine ? "#FFFFFFB3" : c.muted} style={{ fontSize: 11, lineHeight: 14, alignSelf: "flex-end" }}>
            {formatTimeOf(m.createdAt)}
            {m.editedAt ? " · edited" : ""}
          </Text>
        </Pressable>
        {m.reactions.length ? (
          <View style={{ flexDirection: "row", gap: 4, flexWrap: "wrap" }}>
            {m.reactions.map((r) => (
              <Pressable
                key={r.emoji}
                accessibilityRole="button"
                accessibilityLabel={`${r.emoji} ${r.count}${r.mine ? ", you reacted" : ""}`}
                onPress={() => onReact(r.emoji)}
                hitSlop={6}
                style={{ flexDirection: "row", gap: 4, alignItems: "center", paddingHorizontal: 8, minHeight: 28, borderRadius: radius.pill, borderWidth: 1, borderColor: r.mine ? c.brand : c.border, backgroundColor: r.mine ? c.brandSoft : c.surface }}
              >
                <Text variant="small">{r.emoji}</Text>
                <Text variant="small" weight="600">
                  {r.count}
                </Text>
              </Pressable>
            ))}
          </View>
        ) : null}
        {m.replyCount > 0 && onOpenThread ? (
          <Pressable accessibilityRole="button" accessibilityLabel={`${m.replyCount} replies, open thread`} onPress={onOpenThread} hitSlop={8} style={{ minHeight: 32, justifyContent: "center" }}>
            <Text variant="small" weight="700" color={c.brandText}>
              {m.replyCount} {m.replyCount === 1 ? "reply" : "replies"} →
            </Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

function Poll({ m, mine, onVote }: { m: MessageView; mine: boolean; onVote: (i: number) => void }) {
  const c = useColors();
  const p = m.poll!;
  const closed = p.closesAt ? new Date(p.closesAt).getTime() < Date.now() : false;
  const fg = mine ? c.onBrand : c.text;
  return (
    <View style={{ gap: 6, minWidth: 220 }}>
      <Text weight="700" color={fg}>
        📊 {p.question}
      </Text>
      {p.options.map((o, i) => {
        const count = p.counts[i] ?? 0;
        const pct = p.total ? Math.round((count / p.total) * 100) : 0;
        const chosen = p.myVote === i;
        return (
          <Pressable
            key={i}
            disabled={closed}
            accessibilityRole="radio"
            accessibilityState={{ checked: chosen, disabled: closed }}
            accessibilityLabel={`${o}, ${count} votes`}
            onPress={() => {
              haptic.tap();
              onVote(i);
            }}
            style={{ minHeight: 40, borderRadius: radius.control, borderWidth: 1, borderColor: chosen ? (mine ? c.onBrand : c.brand) : mine ? "#FFFFFF55" : c.border, overflow: "hidden", justifyContent: "center" }}
          >
            <View style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: `${pct}%`, backgroundColor: mine ? "#FFFFFF33" : c.brandSoft }} />
            <View style={{ flexDirection: "row", paddingHorizontal: space.sm, gap: 6 }}>
              <Text variant="small" weight={chosen ? "700" : "400"} color={fg} style={{ flex: 1 }}>
                {chosen ? "✓ " : ""}
                {o}
              </Text>
              <Text variant="small" color={fg}>
                {pct}%
              </Text>
            </View>
          </Pressable>
        );
      })}
      <Text variant="small" color={mine ? "#FFFFFFB3" : c.muted}>
        {p.total} vote{p.total === 1 ? "" : "s"}
        {closed ? " · closed" : ""}
      </Text>
    </View>
  );
}
