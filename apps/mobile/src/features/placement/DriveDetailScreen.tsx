import { alert } from "@/lib/dialog";
import { useState } from "react";
import { View } from "react-native";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { api, client, errorMessage, qk } from "@/lib/api";
import { invalidate, queryClient, useApi, useApiMutation } from "@/lib/query";
import { openFile, openUrl } from "@/lib/files";
import { formatDateTime, titleCase } from "@/lib/format";
import { haptic } from "@/lib/haptics";
import { pickDocument, uploadLocalFile, type LocalFile } from "@/lib/upload";
import { radius, space, useColors } from "@/lib/theme";
import { Avatar, Button, Card, Countdown, ErrorState, Field, Icon, InlineError, ListRow, MarkdownText, Pill, Screen, SectionHeader, Sheet, SkeletonList, Text } from "@/components";
import { ctcLabel, EligibilityPill } from "./DrivesScreen";

export default function DriveDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const c = useColors();
  const q = useApi(api.placement.drive, { id });
  const [applying, setApplying] = useState(false);
  const withdraw = useApiMutation(api.placement.withdraw, {
    onSuccess: (d) => {
      queryClient.setQueryData(qk(api.placement.drive, { id }), d);
      void invalidate(api.placement.drives, api.placement.myApplications);
    },
    onError: (e) => alert("Couldn't withdraw", e.message),
  });
  if (q.isPending) return <SkeletonList rows={4} />;
  if (q.isError && !q.data) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;
  const d = q.data!;
  const open = d.status === "open" && new Date(d.applyBy).getTime() > Date.now();
  return (
    <>
      <Stack.Screen options={{ title: d.company.name }} />
      <Screen refreshing={q.isRefetching} onRefresh={() => void q.refetch()}>
        <View style={{ flexDirection: "row", gap: space.md, alignItems: "center" }}>
          <Avatar name={d.company.name} url={d.company.logoUrl} size={56} />
          <View style={{ flex: 1 }}>
            <Text variant="h2">{d.title}</Text>
            <Text muted>
              {d.company.name}
              {d.location ? ` · ${d.location}` : ""}
            </Text>
          </View>
        </View>
        <Card style={{ gap: space.sm }}>
          <Text variant="h3" color={c.brandText}>
            {ctcLabel(d)}
          </Text>
          <View style={{ flexDirection: "row", gap: 6, flexWrap: "wrap" }}>
            <Pill label={d.kind === "fte" ? "Full-time" : d.kind === "intern_ppo" ? "Intern + PPO" : "Internship"} />
            <EligibilityPill d={d} />
            <Pill label={titleCase(d.status)} />
          </View>
          {open ? (
            <View style={{ flexDirection: "row", alignItems: "baseline", gap: 6, marginTop: 4 }}>
              <Text variant="small" muted>
                Applications close in
              </Text>
              <Countdown target={d.applyBy} color={c.accentText} weight="700" doneLabel="closed" />
            </View>
          ) : (
            <Text variant="small" muted>
              Apply by {formatDateTime(d.applyBy)}
            </Text>
          )}
        </Card>
        {d.eligibility && !d.eligibility.eligible && d.eligibility.reasons.length ? (
          <View style={{ backgroundColor: c.dangerSoft, borderRadius: radius.control, padding: space.md, gap: 4 }}>
            <Text weight="700" color={c.danger}>
              Why you're not eligible
            </Text>
            {d.eligibility.reasons.map((r) => (
              <Text key={r} variant="small" color={c.danger}>
                • {r}
              </Text>
            ))}
          </View>
        ) : null}
        {d.myApplication ? (
          <Card style={{ gap: space.sm }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: space.sm }}>
              <Icon name="checkmark-circle" color={c.success} />
              <Text weight="700" style={{ flex: 1 }}>
                {d.myApplication.status === "applied" ? "Applied" : `Applied · ${titleCase(d.myApplication.status)}`}
              </Text>
            </View>
            <Text variant="small" muted>
              {formatDateTime(d.myApplication.appliedAt)}
            </Text>
            {open && d.myApplication.status === "applied" ? (
              <Button
                title="Withdraw application"
                variant="danger"
                small
                loading={withdraw.isPending}
                onPress={() =>
                  alert("Withdraw application?", "You can apply again while the drive is open.", [
                    { text: "Keep it", style: "cancel" },
                    { text: "Withdraw", style: "destructive", onPress: () => withdraw.mutate({ id }) },
                  ])
                }
              />
            ) : null}
          </Card>
        ) : open ? (
          <Button title="Apply" icon="paper-plane-outline" disabled={d.eligibility ? !d.eligibility.eligible : false} onPress={() => setApplying(true)} />
        ) : null}
        {d.rounds.length ? (
          <>
            <SectionHeader title="Rounds" />
            <Card padded={false}>
              {d.rounds.map((r, i) => (
                <ListRow key={r.id} icon="flag-outline" title={`${i + 1}. ${r.name}`} subtitle={[r.kind.length <= 3 ? r.kind.toUpperCase() : titleCase(r.kind), r.scheduledAt ? formatDateTime(r.scheduledAt) : null, r.venue, r.notes].filter(Boolean).join(" · ")} divider={i < d.rounds.length - 1} />
              ))}
            </Card>
          </>
        ) : null}
        {d.rules ? (
          <>
            <SectionHeader title="Eligibility rules" />
            <Card style={{ gap: 4 }}>
              {d.rules.minCgpa != null ? <Text variant="small">Minimum CGPA {d.rules.minCgpa}</Text> : null}
              {d.rules.maxActiveBacklogs != null ? <Text variant="small">At most {d.rules.maxActiveBacklogs} active backlogs</Text> : null}
              {d.rules.departments.length ? <Text variant="small">Branches: {d.rules.departments.map((x) => x.code).join(", ")}</Text> : null}
              {d.rules.programs.length ? <Text variant="small">Programs: {d.rules.programs.map((x) => x.code).join(", ")}</Text> : null}
              {d.rules.graduationYears.length ? <Text variant="small">Batch: {d.rules.graduationYears.join(", ")}</Text> : null}
              {d.rules.blockIfOfferAboveLpa != null ? <Text variant="small">Not open to students holding an offer above {d.rules.blockIfOfferAboveLpa} LPA</Text> : null}
            </Card>
          </>
        ) : null}
        {d.description ? (
          <Card>
            <MarkdownText>{d.description}</MarkdownText>
          </Card>
        ) : null}
        <Card padded={false}>
          {d.jd ? <ListRow icon="document-text-outline" title="Job description" subtitle={d.jd.name} onPress={() => void openFile(d.jd!.fileId).catch((e) => alert("Couldn't open", errorMessage(e)))} /> : null}
          {d.company.website ? <ListRow icon="globe-outline" title="Company website" subtitle={d.company.website} onPress={() => void openUrl(d.company.website!)} /> : null}
          <ListRow icon="chatbubbles-outline" title="Interview experiences" subtitle={`What seniors said about ${d.company.name}`} divider={false} onPress={() => router.push(`/placement/experiences?companyId=${d.company.id}`)} />
        </Card>
      </Screen>
      <ApplySheet visible={applying} onClose={() => setApplying(false)} driveId={id} />
    </>
  );
}

function ApplySheet({ visible, onClose, driveId }: { visible: boolean; onClose: () => void; driveId: string }) {
  const [resume, setResume] = useState<LocalFile | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      const file = resume ? await uploadLocalFile(resume, { purpose: "resume", visibility: "private" }) : null;
      const d = await client.call(api.placement.apply, { id: driveId, resumeFileId: file?.id ?? null, note: note.trim() || null });
      queryClient.setQueryData(qk(api.placement.drive, { id: driveId }), d);
      void invalidate(api.placement.drives, api.placement.myApplications, api.dashboard.get);
      haptic.success();
      onClose();
    } catch (e) {
      haptic.error();
      setError(e);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Sheet visible={visible} onClose={onClose} title="Apply">
      <Button title={resume ? resume.name : "Attach resume (PDF)"} icon="document-attach-outline" variant="secondary" onPress={() => void pickDocument(["application/pdf"]).then((f) => f && setResume(f))} />
      <Field label="Note to the placement cell (optional)" multiline value={note} onChangeText={setNote} maxLength={1000} />
      <InlineError error={error} />
      <Button title="Submit application" loading={busy} onPress={() => void submit()} />
    </Sheet>
  );
}
