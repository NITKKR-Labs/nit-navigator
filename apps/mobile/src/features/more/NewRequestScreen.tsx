import { useState } from "react";
import { Stack, useRouter } from "expo-router";
import type { RequestField, RequestTypeView } from "@nav/contracts";
import { api } from "@/lib/api";
import { invalidate, useApi, useApiMutation } from "@/lib/query";
import { haptic } from "@/lib/haptics";
import { space, useColors } from "@/lib/theme";
import { Button, Card, EmptyState, ErrorState, Field, InlineError, ListRow, OptionPicker, Screen, SkeletonList, Text } from "@/components";

export default function NewRequestScreen() {
  const router = useRouter();
  const c = useColors();
  const types = useApi(api.requests.types);
  const [type, setType] = useState<RequestTypeView | null>(null);
  const [data, setData] = useState<Record<string, string>>({});
  const create = useApiMutation(api.requests.create, {
    onSuccess: (r) => {
      haptic.success();
      void invalidate(api.requests.mine, api.dashboard.get);
      router.replace(`/requests/${r.id}`);
    },
    onError: () => haptic.error(),
  });
  if (types.isPending) return <SkeletonList rows={4} />;
  if (types.isError && !types.data) return <ErrorState error={types.error} onRetry={() => void types.refetch()} />;
  const active = types.data!.filter((t) => t.active);

  if (!type) {
    return (
      <>
        <Stack.Screen options={{ title: "New request" }} />
        <Screen>
          <Text muted>What do you need?</Text>
          {active.length === 0 ? (
            <EmptyState icon="document-outline" title="No request types available" body="The academic office hasn't opened any requests yet." />
          ) : (
            <Card padded={false}>
              {active.map((t, i) => (
                <ListRow key={t.id} icon="document-text-outline" title={t.name} subtitle={[t.description, `Usually ${t.slaDays} working day${t.slaDays === 1 ? "" : "s"}`].filter(Boolean).join(" · ")} divider={i < active.length - 1} onPress={() => setType(t)} />
              ))}
            </Card>
          )}
        </Screen>
      </>
    );
  }

  const missing = type.fields.filter((f) => f.required && !data[f.id]?.trim());
  const submit = () => {
    const payload: Record<string, string | number> = {};
    for (const f of type.fields) {
      const v = data[f.id]?.trim();
      if (!v) continue;
      payload[f.id] = f.type === "number" ? Number(v) : v;
    }
    create.mutate({ typeId: type.id, data: payload });
  };
  return (
    <>
      <Stack.Screen options={{ title: type.name }} />
      <Screen>
        {type.description ? <Text muted>{type.description}</Text> : null}
        <Card style={{ gap: space.md }}>
          {type.fields.length === 0 ? <Text muted>No details needed. Submit to start the approval.</Text> : null}
          {type.fields.map((f) => (
            <RequestFieldInput key={f.id} f={f} value={data[f.id] ?? ""} onChange={(v) => setData((d) => ({ ...d, [f.id]: v }))} />
          ))}
        </Card>
        <Text variant="small" muted>
          Approval goes through {type.approvalChain.length} step{type.approvalChain.length === 1 ? "" : "s"}. You'll get a notification at each one.
        </Text>
        <InlineError error={create.error} />
        <Button title="Submit request" loading={create.isPending} disabled={missing.length > 0} onPress={submit} />
        <Button title="Choose a different request" variant="ghost" onPress={() => (setType(null), setData({}))} />
        <Text variant="small" color={c.muted} center>
          {missing.length ? `Fill ${missing.length} required field${missing.length > 1 ? "s" : ""} to continue.` : ""}
        </Text>
      </Screen>
    </>
  );
}

function RequestFieldInput({ f, value, onChange }: { f: RequestField; value: string; onChange: (v: string) => void }) {
  switch (f.type) {
    case "choice":
      return (
        <>
          <Text variant="small" weight="600">
            {f.label}
            {f.required ? " *" : ""}
          </Text>
          <OptionPicker options={f.options ?? []} value={value} onChange={(v) => onChange(v as string)} />
        </>
      );
    case "long":
      return <Field label={f.label} required={f.required} multiline value={value} onChangeText={onChange} maxLength={2000} />;
    case "number":
      return <Field label={f.label} required={f.required} keyboardType="numeric" value={value} onChangeText={onChange} />;
    case "date":
      return <Field label={f.label} required={f.required} placeholder="YYYY-MM-DD" value={value} onChangeText={onChange} maxLength={10} />;
    default:
      return <Field label={f.label} required={f.required} value={value} onChangeText={onChange} maxLength={2000} />;
  }
}
