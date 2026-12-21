import { useState } from "react";
import { TextInput, View } from "react-native";
import { api, client } from "@/lib/api";
import { pickDocument, uploadLocalFile, type LocalFile } from "@/lib/upload";
import { radius, space, useColors } from "@/lib/theme";
import { haptic } from "@/lib/haptics";
import { enterToSend } from "@/lib/keys";
import { Button, Field, IconButton, InlineError, Pill, Sheet, Text } from "@/components";
import type { MessageView } from "@nav/contracts";

type Props = {
  channelId: string;
  replyToId?: number | null;
  canPost: boolean;
  initialText?: string;
  onSent: (m: MessageView) => void;
  onTyping?: () => void;
};

/** Message composer: text, file attachments, polls. */
export function Composer({ channelId, replyToId, canPost, initialText, onSent, onTyping }: Props) {
  const c = useColors();
  const [text, setText] = useState(initialText ?? "");
  const [files, setFiles] = useState<LocalFile[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [pollOpen, setPollOpen] = useState(false);

  if (!canPost) {
    return (
      <View style={{ padding: space.lg, borderTopWidth: 1, borderTopColor: c.border, backgroundColor: c.surface }}>
        <Text variant="small" muted center>
          Only moderators can post in this channel.
        </Text>
      </View>
    );
  }

  const send = async (poll?: { question: string; options: string[] }) => {
    if (busy) return;
    const body = text.trim();
    if (!body && !files.length && !poll) return;
    setBusy(true);
    setError(null);
    try {
      const uploaded = await Promise.all(files.map((f) => uploadLocalFile(f, { purpose: "attachment", visibility: "private" })));
      const m = await client.call(api.channels.send, {
        id: channelId,
        body: poll ? "" : body,
        replyToId: replyToId ?? null,
        attachments: uploaded.map((f) => ({ fileId: f.id, name: f.name, mime: f.mime })),
        poll: poll ?? null,
      });
      haptic.success();
      if (!poll) {
        setText("");
        setFiles([]);
      }
      onSent(m);
    } catch (e) {
      haptic.error();
      setError(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ borderTopWidth: 1, borderTopColor: c.border, backgroundColor: c.surface, paddingHorizontal: space.sm, paddingVertical: space.sm, gap: 6 }}>
      {error ? <InlineError error={error} /> : null}
      {files.length ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, paddingHorizontal: space.sm }}>
          {files.map((f, i) => (
            <View key={f.uri} style={{ flexDirection: "row", alignItems: "center" }}>
              <Pill label={f.name} icon="attach" />
              <IconButton icon="close-circle" label={`Remove ${f.name}`} size={18} onPress={() => setFiles((x) => x.filter((_, j) => j !== i))} />
            </View>
          ))}
        </View>
      ) : null}
      <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 2 }}>
        <IconButton icon="attach" label="Attach a file" color={c.muted} onPress={() => void pickDocument().then((f) => f && setFiles((x) => [...x, f].slice(0, 10)))} />
        {!replyToId ? <IconButton icon="stats-chart-outline" label="Create a poll" color={c.muted} onPress={() => setPollOpen(true)} /> : null}
        <TextInput
          value={text}
          onChangeText={(v) => {
            setText(v);
            onTyping?.();
          }}
          placeholder={replyToId ? "Reply in thread" : "Message"}
          placeholderTextColor={c.muted}
          multiline
          maxLength={4000}
          accessibilityLabel="Message"
          onKeyPress={enterToSend(() => void send())}
          style={{ flex: 1, minHeight: 44, maxHeight: 140, borderRadius: radius.control + 8, backgroundColor: c.bg, color: c.text, paddingHorizontal: space.md, paddingTop: 12, paddingBottom: 10, fontSize: 15 }}
        />
        <IconButton icon={busy ? "hourglass-outline" : "send"} label="Send" color={text.trim() || files.length ? c.brandText : c.muted} onPress={() => void send()} />
      </View>
      <PollSheet visible={pollOpen} onClose={() => setPollOpen(false)} onCreate={(p) => (setPollOpen(false), void send(p))} />
    </View>
  );
}

function PollSheet({ visible, onClose, onCreate }: { visible: boolean; onClose: () => void; onCreate: (p: { question: string; options: string[] }) => void }) {
  const [q, setQ] = useState("");
  const [opts, setOpts] = useState(["", ""]);
  const clean = opts.map((o) => o.trim()).filter(Boolean);
  return (
    <Sheet visible={visible} onClose={onClose} title="New poll">
      <Field label="Question" value={q} onChangeText={setQ} maxLength={200} placeholder="Extra class on Saturday?" />
      {opts.map((o, i) => (
        <Field key={i} placeholder={`Option ${i + 1}`} value={o} onChangeText={(v) => setOpts((x) => x.map((y, j) => (j === i ? v : y)))} maxLength={80} />
      ))}
      {opts.length < 10 ? <Button title="Add option" icon="add" variant="ghost" small onPress={() => setOpts((x) => [...x, ""])} /> : null}
      <Button
        title="Post poll"
        disabled={!q.trim() || clean.length < 2}
        onPress={() => {
          onCreate({ question: q.trim(), options: clean });
          setQ("");
          setOpts(["", ""]);
        }}
      />
    </Sheet>
  );
}
