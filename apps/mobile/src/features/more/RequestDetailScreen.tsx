import { alert } from "@/lib/dialog";
import { Share, View } from "react-native";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { api, client, errorMessage, qk, fixUrl } from "@/lib/api";
import { invalidate, queryClient, useApi, useApiMutation } from "@/lib/query";
import { formatDateTime, titleCase } from "@/lib/format";
import { space, useColors } from "@/lib/theme";
import { Button, Card, ErrorState, Icon, InlineError, Pill, Screen, SectionHeader, SkeletonList, Text } from "@/components";
import { requestTone } from "./RequestsScreen";

export default function RequestDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const c = useColors();
  const q = useApi(api.requests.get, { id });
  const cancel = useApiMutation(api.requests.cancel, {
    onSuccess: (r) => {
      queryClient.setQueryData(qk(api.requests.get, { id }), r);
      void invalidate(api.requests.mine);
    },
  });
  if (q.isPending) return <SkeletonList rows={4} />;
  if (q.isError && !q.data) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;
  const r = q.data!;
  const steps = [
    { key: "submitted", label: "Submitted", done: true, detail: formatDateTime(r.createdAt), state: "done" as const },
    ...r.steps.map((s) => ({
      key: String(s.index),
      label: s.label,
      done: s.decision != null,
      detail: s.decision ? `${titleCase(s.decision)}${s.decidedBy ? ` by ${s.decidedBy.name}` : ""}${s.decidedAt ? ` · ${formatDateTime(s.decidedAt)}` : ""}${s.comment ? `\n“${s.comment}”` : ""}` : s.index === r.currentStep && (r.status === "submitted" || r.status === "in_review") ? "Waiting for review" : "Pending",
      state: s.decision === "rejected" ? ("rejected" as const) : s.decision ? ("done" as const) : s.index === r.currentStep ? ("current" as const) : ("todo" as const),
    })),
    ...(r.document ? [{ key: "issued", label: "Document issued", done: true, detail: r.document.title, state: "done" as const }] : []),
  ];
  return (
    <>
      <Stack.Screen options={{ title: r.type.name }} />
      <Screen refreshing={q.isRefetching} onRefresh={() => void q.refetch()}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: space.sm }}>
          <Text variant="h2" style={{ flex: 1 }}>
            {r.type.name}
          </Text>
          <Pill label={titleCase(r.status)} tone={requestTone[r.status]} />
        </View>
        <SectionHeader title="Progress" />
        <Card>
          {steps.map((s, i) => {
            const color = s.state === "rejected" ? c.danger : s.state === "done" ? c.success : s.state === "current" ? c.accent : c.border;
            return (
              <View key={s.key} style={{ flexDirection: "row", gap: space.md }} accessible accessibilityLabel={`${s.label}: ${s.detail}`}>
                <View style={{ alignItems: "center", width: 24 }}>
                  <View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: color, alignItems: "center", justifyContent: "center" }}>
                    <Icon name={s.state === "rejected" ? "close" : s.state === "done" ? "checkmark" : s.state === "current" ? "time" : "ellipse-outline"} size={14} color={s.state === "todo" ? c.muted : "#FFFFFF"} />
                  </View>
                  {i < steps.length - 1 ? <View style={{ width: 2, flex: 1, minHeight: 20, backgroundColor: c.border }} /> : null}
                </View>
                <View style={{ flex: 1, paddingBottom: space.lg }}>
                  <Text weight="600">{s.label}</Text>
                  <Text variant="small" muted>
                    {s.detail}
                  </Text>
                </View>
              </View>
            );
          })}
        </Card>
        {Object.keys(r.data).length ? (
          <>
            <SectionHeader title="Details" />
            <Card style={{ gap: space.sm }}>
              {Object.entries(r.data).map(([k, v]) => (
                <View key={k}>
                  <Text variant="small" muted>
                    {titleCase(k)}
                  </Text>
                  <Text>{String(v)}</Text>
                </View>
              ))}
            </Card>
          </>
        ) : null}
        {r.document ? (
          <>
            <Button
              title="Open document"
              icon="document-outline"
              onPress={() =>
                void client
                  .call(api.requests.documentUrl, { id: r.document!.id })
                  .then(({ url }) => WebBrowser.openBrowserAsync(fixUrl(url)))
                  .catch((e) => alert("Couldn't open", errorMessage(e)))
              }
            />
            <Button title="Share verification link" icon="share-outline" variant="secondary" onPress={() => void Share.share({ message: `${r.document!.title} — verify at ${r.document!.verifyUrl}` })} />
          </>
        ) : null}
        <InlineError error={cancel.error} />
        {r.canCancel ? (
          <Button
            title="Cancel request"
            variant="danger"
            loading={cancel.isPending}
            onPress={() =>
              alert("Cancel this request?", undefined, [
                { text: "Keep it", style: "cancel" },
                { text: "Cancel request", style: "destructive", onPress: () => cancel.mutate({ id }) },
              ])
            }
          />
        ) : null}
        <Button title="Back to requests" variant="ghost" onPress={() => router.back()} />
      </Screen>
    </>
  );
}
