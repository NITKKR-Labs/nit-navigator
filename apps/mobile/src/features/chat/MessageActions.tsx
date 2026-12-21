import { alert } from "@/lib/dialog";
import { Pressable, View } from "react-native";
import * as Clipboard from "expo-clipboard";
import type { MessageView } from "@nav/contracts";
import { api, client, errorMessage } from "@/lib/api";
import { removeMessage, upsertMessage } from "@/lib/chatCache";
import { haptic } from "@/lib/haptics";
import { radius, space, useColors } from "@/lib/theme";
import { ListRow, Sheet, Text } from "@/components";

export const QUICK_REACTIONS = ["👍", "❤️", "😂", "🎉", "😮", "🙏"];

/** Long-press sheet: react, reply in thread, copy, pin, delete, report. */
export function MessageActions({ m, onClose, onReply, canModerate }: { m: MessageView | null; onClose: () => void; onReply: (m: MessageView) => void; canModerate: boolean }) {
  const c = useColors();
  if (!m) return null;
  const react = async (emoji: string) => {
    onClose();
    try {
      upsertMessage(await client.call(api.channels.react, { id: m.id, emoji }));
    } catch (e) {
      alert("Couldn't react", errorMessage(e));
    }
  };
  const report = () => {
    onClose();
    alert("Report message?", "Moderators will review it. The sender isn't told who reported.", [
      { text: "Cancel", style: "cancel" },
      ...["Spam", "Harassment", "Inappropriate"].map((reason) => ({
        text: reason,
        onPress: () =>
          void client
            .call(api.reports.create, { targetType: "message", targetId: String(m.id), reason })
            .then(() => (haptic.success(), alert("Reported", "Thanks for flagging it.")))
            .catch((e) => alert("Couldn't report", errorMessage(e))),
      })),
    ]);
  };
  const del = () => {
    onClose();
    alert("Delete message?", undefined, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: () =>
          void client
            .call(api.channels.delete, { id: m.id })
            .then(() => removeMessage(m.channelId, m.id))
            .catch((e) => alert("Couldn't delete", errorMessage(e))),
      },
    ]);
  };
  return (
    <Sheet visible onClose={onClose} title="Message">
      <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
        {QUICK_REACTIONS.map((e) => (
          <Pressable key={e} accessibilityRole="button" accessibilityLabel={`React ${e}`} onPress={() => void react(e)} style={({ pressed }) => ({ width: 48, height: 48, borderRadius: radius.pill, alignItems: "center", justifyContent: "center", backgroundColor: pressed ? c.brandSoft : c.bg })}>
            <Text style={{ fontSize: 24, lineHeight: 30 }}>{e}</Text>
          </Pressable>
        ))}
      </View>
      <View style={{ borderRadius: radius.card, borderWidth: 1, borderColor: c.border, overflow: "hidden", marginTop: space.sm }}>
        {m.replyToId == null ? <ListRow icon="chatbubbles-outline" title="Reply in thread" onPress={() => (onClose(), onReply(m))} chevron={false} /> : null}
        {m.body ? (
          <ListRow
            icon="copy-outline"
            title="Copy text"
            chevron={false}
            onPress={() => {
              onClose();
              void Clipboard.setStringAsync(m.body).then(() => haptic.success());
            }}
          />
        ) : null}
        {canModerate ? (
          <ListRow
            icon="pin-outline"
            title={m.pinned ? "Unpin" : "Pin to channel"}
            chevron={false}
            onPress={() => {
              onClose();
              void client.call(api.channels.pin, { id: m.id, pinned: !m.pinned }).then(() => upsertMessage({ ...m, pinned: !m.pinned })).catch((e) => alert("Couldn't pin", errorMessage(e)));
            }}
          />
        ) : null}
        {m.canDelete ? <ListRow icon="trash-outline" iconColor={c.danger} title="Delete" titleColor={c.danger} chevron={false} onPress={del} /> : null}
        {!m.canEdit ? <ListRow icon="flag-outline" iconColor={c.danger} title="Report" chevron={false} divider={false} onPress={report} /> : null}
      </View>
    </Sheet>
  );
}
