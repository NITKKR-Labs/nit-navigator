import { useState } from "react";
import { View } from "react-native";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import type { FormQuestion } from "@nav/contracts";
import { api } from "@/lib/api";
import { invalidate, useApi, useApiMutation } from "@/lib/query";
import { formatDateTime, titleCase } from "@/lib/format";
import { haptic } from "@/lib/haptics";
import { space, useColors } from "@/lib/theme";
import { Button, Card, EmptyState, ErrorState, Field, InlineError, OptionPicker, Screen, SkeletonList, Text } from "@/components";

type Answers = Record<string, string | string[]>;

export default function FormScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const c = useColors();
  const q = useApi(api.forms.get, { id });
  const [answers, setAnswers] = useState<Answers>({});
  const [missing, setMissing] = useState<string[]>([]);
  const submit = useApiMutation(api.forms.submit, {
    onSuccess: () => {
      haptic.success();
      void invalidate(api.forms.get, api.clubs.get);
    },
    onError: () => haptic.error(),
  });
  if (q.isPending) return <SkeletonList rows={4} />;
  if (q.isError && !q.data) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;
  const f = q.data!;

  if (f.myResponse || submit.isSuccess) {
    return (
      <Screen>
        <Stack.Screen options={{ title: f.clubName }} />
        <EmptyState icon="checkmark-circle-outline" title="Application submitted" body={f.myResponse ? `Status: ${titleCase(f.myResponse.status)} · sent ${formatDateTime(f.myResponse.submittedAt)}` : "The club will reach out after they review responses."} action="Back to club" onAction={() => router.back()} />
      </Screen>
    );
  }

  const set = (qid: string, v: string | string[]) => setAnswers((a) => ({ ...a, [qid]: v }));
  const send = () => {
    const miss = f.questions.filter((x) => x.required && (!answers[x.id] || (Array.isArray(answers[x.id]) ? !answers[x.id]!.length : !String(answers[x.id]).trim()))).map((x) => x.id);
    setMissing(miss);
    if (miss.length) {
      haptic.error();
      return;
    }
    submit.mutate({ id, answers });
  };

  return (
    <>
      <Stack.Screen options={{ title: f.clubName }} />
      <Screen>
        <Text variant="h2">{f.title}</Text>
        {f.description ? <Text muted>{f.description}</Text> : null}
        <Text variant="small" muted>
          {f.isOpen ? `Closes ${formatDateTime(f.closesAt)}` : "This form is closed."}
        </Text>
        {f.questions.map((qn) => (
          <Card key={qn.id} style={{ gap: space.sm, borderColor: missing.includes(qn.id) ? c.danger : c.border }}>
            <Question q={qn} value={answers[qn.id]} onChange={(v) => set(qn.id, v)} />
            {missing.includes(qn.id) ? (
              <Text variant="small" color={c.danger}>
                This one's required.
              </Text>
            ) : null}
          </Card>
        ))}
        <InlineError error={submit.error} />
        <Button title="Submit application" loading={submit.isPending} disabled={!f.isOpen} onPress={send} />
      </Screen>
    </>
  );
}

function Question({ q, value, onChange }: { q: FormQuestion; value: string | string[] | undefined; onChange: (v: string | string[]) => void }) {
  switch (q.type) {
    case "choice":
    case "multi":
      return (
        <View style={{ gap: space.sm }}>
          <Text weight="600">
            {q.label}
            {q.required ? " *" : ""}
          </Text>
          <OptionPicker options={q.options ?? []} value={value ?? (q.type === "multi" ? [] : "")} onChange={onChange} multi={q.type === "multi"} />
        </View>
      );
    case "long":
      return <Field label={q.label} required={q.required} multiline value={(value as string) ?? ""} onChangeText={onChange} maxLength={5000} />;
    case "url":
      return <Field label={q.label} required={q.required} placeholder="https://" autoCapitalize="none" keyboardType="url" value={(value as string) ?? ""} onChangeText={onChange} />;
    default:
      return <Field label={q.label} required={q.required} value={(value as string) ?? ""} onChangeText={onChange} maxLength={500} />;
  }
}
