import { useState } from "react";
import { View } from "react-native";
import { Stack, useRouter } from "expo-router";
import { api } from "@/lib/api";
import { invalidate, useApi, useApiMutation } from "@/lib/query";
import { haptic } from "@/lib/haptics";
import { space } from "@/lib/theme";
import { Button, Card, Field, IconButton, InlineError, OptionPicker, Screen, SearchField, Text, ToggleRow } from "@/components";

export default function ShareExperienceScreen() {
  const router = useRouter();
  const [companyQ, setCompanyQ] = useState("");
  const companies = useApi(api.placement.companies, { q: companyQ.trim() || undefined });
  const [companyId, setCompanyId] = useState<string | null>(null);
  const [role, setRole] = useState("");
  const [year, setYear] = useState(String(new Date().getFullYear()));
  const [verdict, setVerdict] = useState<"selected" | "rejected" | "pending">("selected");
  const [body, setBody] = useState("");
  const [rounds, setRounds] = useState<{ name: string; details: string }[]>([{ name: "Online assessment", details: "" }]);
  const [anon, setAnon] = useState(true);
  const share = useApiMutation(api.placement.shareExperience, {
    onSuccess: (x) => {
      haptic.success();
      void invalidate(api.placement.experiences);
      router.replace(`/placement/experiences/${x.id}`);
    },
    onError: () => haptic.error(),
  });
  const company = companies.data?.find((c) => c.id === companyId);
  return (
    <>
      <Stack.Screen options={{ title: "Share experience" }} />
      <Screen>
        <Card style={{ gap: space.sm }}>
          <Text weight="600">Company</Text>
          {company ? (
            <OptionPicker options={[company.name]} value={company.name} onChange={() => setCompanyId(null)} />
          ) : (
            <>
              <SearchField placeholder="Search companies" value={companyQ} onChangeText={setCompanyQ} />
              <OptionPicker options={(companies.data ?? []).slice(0, 12).map((c) => c.name)} value="" onChange={(v) => setCompanyId(companies.data?.find((c) => c.name === v)?.id ?? null)} />
            </>
          )}
        </Card>
        <Field label="Role" required placeholder="e.g. SDE Intern" value={role} onChangeText={setRole} maxLength={120} />
        <Field label="Year" keyboardType="number-pad" value={year} onChangeText={setYear} maxLength={4} />
        <Text weight="600">Result</Text>
        <OptionPicker options={["selected", "rejected", "pending"]} value={verdict} onChange={(v) => setVerdict(v as typeof verdict)} />
        <Field label="Overall experience" required multiline placeholder="Preparation, what was asked, tips…" value={body} onChangeText={setBody} maxLength={20000} />
        {rounds.map((r, i) => (
          <Card key={i} style={{ gap: space.sm }}>
            <View style={{ flexDirection: "row", alignItems: "center" }}>
              <Text weight="600" style={{ flex: 1 }}>
                Round {i + 1}
              </Text>
              <IconButton icon="trash-outline" label={`Remove round ${i + 1}`} onPress={() => setRounds((x) => x.filter((_, j) => j !== i))} />
            </View>
            <Field placeholder="Round name" value={r.name} onChangeText={(v) => setRounds((x) => x.map((y, j) => (j === i ? { ...y, name: v } : y)))} />
            <Field placeholder="What happened" multiline value={r.details} onChangeText={(v) => setRounds((x) => x.map((y, j) => (j === i ? { ...y, details: v } : y)))} />
          </Card>
        ))}
        {rounds.length < 10 ? <Button title="Add round" icon="add" variant="secondary" small onPress={() => setRounds((x) => [...x, { name: "", details: "" }])} /> : null}
        <ToggleRow label="Post anonymously" hint="Your name won't be shown to other students." value={anon} onChange={setAnon} />
        <InlineError error={share.error} />
        <Button
          title="Publish"
          loading={share.isPending}
          disabled={!companyId || !role.trim() || !body.trim()}
          onPress={() =>
            share.mutate({
              companyId: companyId!,
              role: role.trim(),
              year: Number(year) || new Date().getFullYear(),
              verdict,
              body: body.trim(),
              rounds: rounds.filter((r) => r.name.trim()).map((r) => ({ name: r.name.trim(), details: r.details })),
              isAnonymous: anon,
            })
          }
        />
      </Screen>
    </>
  );
}
