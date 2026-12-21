import { useEffect, useRef, useState } from "react";
import { FlatList, KeyboardAvoidingView, Platform, Pressable, TextInput, View } from "react-native";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import type { Citation } from "@nav/contracts";
import { api, client, errorMessage } from "@/lib/api";
import { invalidate, useApi } from "@/lib/query";
import { useT } from "@/lib/i18n";
import { openUrl } from "@/lib/files";
import { haptic } from "@/lib/haptics";
import { radius, space, useColors } from "@/lib/theme";
import { CompassMark, IconButton, MarkdownText, Page, Segmented, Sheet, Text, InlineError } from "@/components";
import { enterToSend } from "@/lib/keys";

type Turn = { role: "user" | "assistant"; content: string; citations?: Citation[]; engine?: "llm" | "search"; pending?: boolean };
type Mode = "academic" | "placement";

const SUGGESTIONS: Record<Mode, string[]> = {
  academic: ["What's the minimum attendance rule?", "How is SGPA calculated?", "When is the next mid-sem?"],
  placement: ["Which drives am I eligible for?", "How do I prepare for the OA?", "What's the dream-offer policy?"],
};

export default function AssistantScreen() {
  const t = useT();
  const c = useColors();
  const router = useRouter();
  const params = useLocalSearchParams<{ conversationId?: string }>();
  const [mode, setMode] = useState<Mode>("academic");
  const [conversationId, setConversationId] = useState<string | null>(params.conversationId ?? null);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [citation, setCitation] = useState<Citation | null>(null);
  const status = useApi(api.ai.status, undefined, { staleTime: 5 * 60_000 });
  const existing = useApi(api.ai.conversation, { id: params.conversationId ?? "" }, { enabled: !!params.conversationId });
  const listRef = useRef<FlatList<Turn>>(null);

  useEffect(() => {
    if (!existing.data) return;
    setConversationId(existing.data.id);
    setMode(existing.data.mode);
    setTurns(existing.data.turns.map((x) => ({ role: x.role, content: x.content, citations: x.citations })));
  }, [existing.data]);

  const ask = async (message: string) => {
    const msg = message.trim();
    if (!msg || busy) return;
    haptic.press();
    setText("");
    setError(null);
    setBusy(true);
    setTurns((x) => [...x, { role: "user", content: msg }, { role: "assistant", content: "", pending: true }]);
    try {
      const r = await client.call(api.ai.chat, { conversationId, mode, message: msg });
      setConversationId(r.conversationId);
      setTurns((x) => [...x.slice(0, -1), { role: "assistant", content: r.answer, citations: r.citations, engine: r.engine }]);
      void invalidate(api.ai.conversations, api.ai.status);
    } catch (e) {
      setTurns((x) => x.slice(0, -1));
      setError(e);
    } finally {
      setBusy(false);
    }
  };

  const newChat = () => {
    setConversationId(null);
    setTurns([]);
    setError(null);
  };

  const searchOnly = status.data ? !status.data.llm : turns.some((x) => x.engine === "search");

  return (
    <Page>
      <Stack.Screen
        options={{
          title: t("h.assistant"),
          headerRight: () => (
            <View style={{ flexDirection: "row" }}>
              <IconButton icon="time-outline" label="Conversation history" onPress={() => router.push("/assistant/history")} />
              <IconButton icon="create-outline" label="New conversation" onPress={newChat} />
            </View>
          ),
        }}
      />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined} keyboardVerticalOffset={Platform.OS === "ios" ? 90 : 0}>
        <View style={{ padding: space.lg, paddingBottom: space.sm, gap: space.sm }}>
          <Segmented
            options={[
              { value: "academic", label: "Academic" },
              { value: "placement", label: "Placement" },
            ]}
            value={mode}
            onChange={(m) => {
              if (m !== mode) newChat();
              setMode(m);
            }}
          />
          {searchOnly ? (
            <View style={{ backgroundColor: c.warningSoft, borderRadius: radius.control, padding: space.sm }}>
              <Text variant="small" color={c.warning}>
                Search-only mode: answers are matching passages from official documents, not written summaries.
              </Text>
            </View>
          ) : null}
        </View>
        <FlatList
          ref={listRef}
          data={turns}
          keyExtractor={(_, i) => String(i)}
          contentContainerStyle={{ padding: space.lg, gap: space.md, flexGrow: 1 }}
          onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: true })}
          ListEmptyComponent={
            <View style={{ flex: 1, justifyContent: "center", alignItems: "center", gap: space.md, paddingVertical: space.xxl }}>
              <CompassMark size={48} />
              <Text variant="h3" center>
                Ask about rules, courses or placements
              </Text>
              <Text muted center style={{ maxWidth: 300 }}>
                Answers come from institute documents and your own records, with sources you can open.
              </Text>
              <View style={{ gap: space.sm, alignSelf: "stretch" }}>
                {SUGGESTIONS[mode].map((s) => (
                  <Pressable key={s} accessibilityRole="button" onPress={() => void ask(s)} style={({ pressed }) => ({ padding: space.md, minHeight: 44, borderRadius: radius.control, borderWidth: 1, borderColor: c.border, backgroundColor: pressed ? c.brandSoft : c.surface })}>
                    <Text variant="small" weight="600">
                      {s}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </View>
          }
          renderItem={({ item }) =>
            item.role === "user" ? (
              <View style={{ alignSelf: "flex-end", maxWidth: "85%", backgroundColor: c.brand, borderRadius: radius.card, padding: space.md }}>
                <Text color={c.onBrand}>{item.content}</Text>
              </View>
            ) : (
              <View style={{ alignSelf: "stretch", gap: space.sm }}>
                <View style={{ backgroundColor: c.surface, borderRadius: radius.card, borderWidth: 1, borderColor: c.border, padding: space.md }}>
                  {item.pending ? <Text muted>Looking through the documents…</Text> : <MarkdownText onLink={(u) => void openUrl(u)}>{item.content}</MarkdownText>}
                </View>
                {item.citations?.length ? (
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                    {item.citations.map((cit, i) => (
                      <Pressable
                        key={`${cit.sourceId}-${i}`}
                        accessibilityRole="button"
                        accessibilityLabel={`Source ${i + 1}: ${cit.title}`}
                        onPress={() => setCitation(cit)}
                        hitSlop={4}
                        style={{ flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 10, minHeight: 32, borderRadius: radius.pill, backgroundColor: c.brandSoft }}
                      >
                        <Text variant="small" weight="700" color={c.brandText}>
                          [{i + 1}]
                        </Text>
                        <Text variant="small" color={c.brandText} numberOfLines={1} style={{ maxWidth: 180 }}>
                          {cit.title}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                ) : null}
              </View>
            )
          }
        />
        {error ? (
          <View style={{ paddingHorizontal: space.lg }}>
            <InlineError error={error} />
          </View>
        ) : null}
        <View style={{ flexDirection: "row", alignItems: "flex-end", padding: space.sm, gap: 4, borderTopWidth: 1, borderTopColor: c.border, backgroundColor: c.surface }}>
          <TextInput
            value={text}
            onChangeText={setText}
            placeholder={mode === "academic" ? "Ask about academics…" : "Ask about placements…"}
            placeholderTextColor={c.muted}
            multiline
            maxLength={4000}
            accessibilityLabel="Question"
            onKeyPress={enterToSend(() => void ask(text))}
            style={{ flex: 1, minHeight: 44, maxHeight: 140, borderRadius: radius.control + 8, backgroundColor: c.bg, color: c.text, paddingHorizontal: space.md, paddingTop: 12, paddingBottom: 10, fontSize: 15 }}
          />
          <IconButton icon={busy ? "hourglass-outline" : "arrow-up-circle"} size={30} label="Ask" color={text.trim() ? c.brandText : c.muted} onPress={() => void ask(text)} />
        </View>
        {status.data && status.data.remainingToday <= 5 ? (
          <Text variant="small" muted center style={{ paddingBottom: 4 }}>
            {status.data.remainingToday} questions left today
          </Text>
        ) : null}
      </KeyboardAvoidingView>
      <Sheet visible={!!citation} onClose={() => setCitation(null)} title={citation?.title}>
        <Text muted>{citation?.snippet}</Text>
        {citation?.url ? (
          <Pressable accessibilityRole="link" onPress={() => void openUrl(citation.url!).catch((e) => setError(new Error(errorMessage(e))))} style={{ minHeight: 44, justifyContent: "center" }}>
            <Text weight="700" color={c.brandText}>
              Open source document
            </Text>
          </Pressable>
        ) : null}
      </Sheet>
    </Page>
  );
}
