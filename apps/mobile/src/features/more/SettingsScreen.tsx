import { useEffect, useState } from "react";
import { Stack } from "expo-router";
import type { Prefs } from "@nav/contracts";
import { api, qk } from "@/lib/api";
import { queryClient, useApi, useApiMutation } from "@/lib/query";
import { useT } from "@/lib/i18n";
import { haptic } from "@/lib/haptics";
import { titleCase } from "@/lib/format";
import { space } from "@/lib/theme";
import { Button, Card, ErrorState, Field, InlineError, OptionPicker, Screen, SectionHeader, Segmented, SkeletonList, Text, ToggleRow } from "@/components";

const CATEGORIES = ["academic", "exam", "placement", "club", "hostel", "general"];

export default function SettingsScreen() {
  const t = useT();
  const q = useApi(api.me.prefs);
  const [p, setP] = useState<Prefs | null>(null);
  useEffect(() => {
    if (q.data) setP(q.data);
  }, [q.data]);
  const save = useApiMutation(api.me.updatePrefs, {
    onSuccess: (next) => {
      haptic.success();
      queryClient.setQueryData(qk(api.me.prefs), next);
    },
    onError: () => haptic.error(),
  });
  if (q.isPending || (!p && !q.isError)) return <SkeletonList rows={3} />;
  if (!p) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;
  const commit = (next: Prefs) => {
    setP(next);
    save.mutate({ ...next, quietHoursStart: next.quietHoursStart || null, quietHoursEnd: next.quietHoursEnd || null });
  };
  const validClock = (s: string | null) => !s || /^\d{2}:\d{2}(:\d{2})?$/.test(s);
  return (
    <>
      <Stack.Screen options={{ title: t("h.settings") }} />
      <Screen>
        <SectionHeader title="Language / भाषा" />
        <Segmented
          options={[
            { value: "en", label: "English" },
            { value: "hi", label: "हिन्दी" },
          ]}
          value={p.language}
          onChange={(language) => commit({ ...p, language })}
        />
        <SectionHeader title="Notifications" />
        <Card style={{ gap: space.md }}>
          <ToggleRow label="Class reminders" hint="A heads-up 10 minutes before each class, with the room." value={p.classReminders} onChange={(classReminders) => commit({ ...p, classReminders })} />
        </Card>
        <Card style={{ gap: space.md }}>
          <Text weight="600">Quiet hours</Text>
          <Text variant="small" muted>
            No push notifications in this window (24-hour time). Urgent notices still come through.
          </Text>
          <Field label="From" placeholder="23:00" value={p.quietHoursStart?.slice(0, 5) ?? ""} onChangeText={(v) => setP({ ...p, quietHoursStart: v || null })} maxLength={5} />
          <Field label="Until" placeholder="07:00" value={p.quietHoursEnd?.slice(0, 5) ?? ""} onChangeText={(v) => setP({ ...p, quietHoursEnd: v || null })} maxLength={5} />
          <Button title="Save quiet hours" variant="secondary" small disabled={!validClock(p.quietHoursStart) || !validClock(p.quietHoursEnd)} onPress={() => commit(p)} />
        </Card>
        <Card style={{ gap: space.md }}>
          <Text weight="600">Muted notice categories</Text>
          <Text variant="small" muted>
            You'll still see these notices in the app, just without a push.
          </Text>
          <OptionPicker multi options={CATEGORIES.map(titleCase)} value={p.mutedCategories.map(titleCase)} onChange={(v) => commit({ ...p, mutedCategories: (v as string[]).map((x) => x.toLowerCase()) })} />
        </Card>
        <InlineError error={save.error} />
        {save.isPending ? (
          <Text variant="small" muted center>
            Saving…
          </Text>
        ) : null}
      </Screen>
    </>
  );
}
