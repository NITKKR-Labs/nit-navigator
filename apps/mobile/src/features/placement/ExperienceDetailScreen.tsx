
import { alert } from "@/lib/dialog";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { api, client, errorMessage } from "@/lib/api";
import { invalidate, useApi } from "@/lib/query";
import { titleCase } from "@/lib/format";
import { space } from "@/lib/theme";
import { Button, Card, ErrorState, MarkdownText, Pill, Screen, SectionHeader, SkeletonList, Text } from "@/components";

export default function ExperienceDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const q = useApi(api.placement.experience, { id });
  if (q.isPending) return <SkeletonList rows={3} />;
  if (q.isError && !q.data) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;
  const x = q.data!;
  const report = () =>
    alert("Report this write-up?", "Moderators will review it.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Report",
        style: "destructive",
        onPress: () =>
          void client
            .call(api.reports.create, { targetType: "experience", targetId: x.id, reason: "Reported from the app" })
            .then(() => alert("Thanks", "We'll take a look."))
            .catch((e) => alert("Couldn't report", errorMessage(e))),
      },
    ]);
  const remove = () =>
    alert("Delete your write-up?", undefined, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: () =>
          void client
            .call(api.placement.deleteExperience, { id: x.id })
            .then(() => invalidate(api.placement.experiences))
            .then(() => router.back())
            .catch((e) => alert("Couldn't delete", errorMessage(e))),
      },
    ]);
  return (
    <>
      <Stack.Screen options={{ title: x.company.name }} />
      <Screen>
        <Text variant="h2">{x.role}</Text>
        <Text muted>
          {x.company.name} · {x.year} · {x.isAnonymous || !x.author ? "Anonymous" : x.author.name}
        </Text>
        <Pill label={titleCase(x.verdict)} tone={x.verdict === "selected" ? "success" : x.verdict === "rejected" ? "danger" : "neutral"} />
        <Card>
          <MarkdownText>{x.body}</MarkdownText>
        </Card>
        {x.rounds.map((r, i) => (
          <Card key={i} style={{ gap: space.sm }}>
            <SectionHeader title={`${i + 1}. ${r.name}`} />
            <MarkdownText>{r.details || "No details shared."}</MarkdownText>
          </Card>
        ))}
        {x.mine ? <Button title="Delete" variant="danger" onPress={remove} /> : <Button title="Report" variant="ghost" icon="flag-outline" onPress={report} />}
      </Screen>
    </>
  );
}
