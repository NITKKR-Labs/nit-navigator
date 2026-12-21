import { useState } from "react";
import { View } from "react-native";
import { Stack } from "expo-router";
import * as Clipboard from "expo-clipboard";
import type { GrievanceView } from "@nav/contracts";
import { api, client } from "@/lib/api";
import { invalidate, useApi, useApiMutation } from "@/lib/query";
import { useT } from "@/lib/i18n";
import { formatDateTime, timeAgo, titleCase } from "@/lib/format";
import { haptic } from "@/lib/haptics";
import { radius, space, useColors } from "@/lib/theme";
import { Button, Card, Chips, EmptyState, ErrorState, Field, InlineError, OptionPicker, Pill, Screen, SkeletonList, Text, ToggleRow } from "@/components";

const CATS = ["academic", "administration", "hostel", "harassment", "infrastructure", "other"] as const;
const tone = { open: "brand", in_review: "accent", responded: "success", closed: "neutral" } as const;

export default function GrievancesScreen() {
  const t = useT();
  const [tab, setTab] = useState<"file" | "mine" | "track">("file");
  return (
    <>
      <Stack.Screen options={{ title: t("h.grievances") }} />
      <Chips
        options={[
          { value: "file", label: "File a grievance" },
          { value: "mine", label: "My grievances" },
          { value: "track", label: "Track by code" },
        ]}
        value={tab}
        onChange={setTab}
      />
      {tab === "file" ? <FileForm /> : tab === "mine" ? <Mine /> : <Track />}
    </>
  );
}

function FileForm() {
  const c = useColors();
  const [category, setCategory] = useState<(typeof CATS)[number]>("academic");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [anon, setAnon] = useState(true);
  const file = useApiMutation(api.grievances.file, {
    onSuccess: () => {
      haptic.success();
      setSubject("");
      setBody("");
      void invalidate(api.grievances.mine);
    },
    onError: () => haptic.error(),
  });
  if (file.data) {
    return (
      <Screen>
        <Card style={{ alignItems: "center", gap: space.md }}>
          <Text variant="h3">Grievance filed</Text>
          <Text muted center>
            Keep this tracking code. {anon ? "It's the only way to follow up on an anonymous grievance." : "You'll also find it under My grievances."}
          </Text>
          <View style={{ paddingHorizontal: space.xl, paddingVertical: space.md, borderRadius: radius.control, backgroundColor: c.brandSoft }}>
            <Text variant="title" color={c.brandText} selectable style={{ letterSpacing: 2 }}>
              {file.data.trackingCode}
            </Text>
          </View>
          <Button title="Copy code" icon="copy-outline" variant="secondary" onPress={() => void Clipboard.setStringAsync(file.data!.trackingCode).then(() => haptic.success())} />
          <Button title="File another" variant="ghost" onPress={() => file.reset()} />
        </Card>
      </Screen>
    );
  }
  return (
    <Screen contentStyle={{ paddingTop: 0 }}>
      <Text variant="small" muted>
        Grievances go to the grievance cell, not to your department. Harassment reports are seen only by the committee.
      </Text>
      <Card style={{ gap: space.md }}>
        <OptionPicker options={CATS.map(titleCase)} value={titleCase(category)} onChange={(v) => setCategory(CATS.find((x) => titleCase(x) === v) ?? "other")} />
        <Field label="Subject" required value={subject} onChangeText={setSubject} maxLength={140} />
        <Field label="What happened?" required multiline value={body} onChangeText={setBody} maxLength={5000} />
        <ToggleRow label="File anonymously" hint="Your name is not stored with the grievance. Use the tracking code to follow up." value={anon} onChange={setAnon} />
      </Card>
      <InlineError error={file.error} />
      <Button title="Submit" loading={file.isPending} disabled={!subject.trim() || !body.trim()} onPress={() => file.mutate({ category, subject: subject.trim(), body: body.trim(), isAnonymous: anon })} />
    </Screen>
  );
}

function GrievanceCard({ g }: { g: GrievanceView }) {
  const c = useColors();
  return (
    <Card style={{ gap: 4 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: space.sm }}>
        <Text weight="700" style={{ flex: 1 }}>
          {g.subject}
        </Text>
        <Pill label={titleCase(g.status)} tone={tone[g.status]} />
      </View>
      <Text variant="small" muted>
        {titleCase(g.category)} · {g.trackingCode} · {timeAgo(g.createdAt)}
      </Text>
      <Text variant="small">{g.body}</Text>
      {g.response ? (
        <View style={{ marginTop: space.sm, padding: space.md, borderRadius: radius.control, backgroundColor: c.successSoft }}>
          <Text variant="small" weight="700" color={c.success}>
            Response{g.respondedAt ? ` · ${formatDateTime(g.respondedAt)}` : ""}
          </Text>
          <Text variant="small">{g.response}</Text>
        </View>
      ) : null}
    </Card>
  );
}

function Mine() {
  const q = useApi(api.grievances.mine);
  if (q.isPending) return <SkeletonList rows={3} />;
  if (q.isError && !q.data) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;
  return (
    <Screen refreshing={q.isRefetching} onRefresh={() => void q.refetch()} contentStyle={{ paddingTop: 0 }}>
      {q.data!.length === 0 ? <EmptyState icon="hand-left-outline" title="Nothing filed" body="Grievances you file with your name appear here. Anonymous ones are tracked by code." /> : q.data!.map((g) => <GrievanceCard key={g.id} g={g} />)}
    </Screen>
  );
}

function Track() {
  const [code, setCode] = useState("");
  const [result, setResult] = useState<GrievanceView | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      setResult(await client.call(api.grievances.track, { code: code.trim().toUpperCase() }));
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Screen contentStyle={{ paddingTop: 0 }}>
      <Field label="Tracking code" autoCapitalize="characters" value={code} onChangeText={setCode} maxLength={20} onSubmitEditing={() => void go()} />
      <Button title="Track" loading={busy} disabled={!code.trim()} onPress={() => void go()} />
      <InlineError error={error} />
      {result ? <GrievanceCard g={result} /> : null}
    </Screen>
  );
}
