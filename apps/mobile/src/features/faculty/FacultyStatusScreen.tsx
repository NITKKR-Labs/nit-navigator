import { useEffect, useState } from "react";
import { Stack } from "expo-router";
import type { FacultyView } from "@nav/contracts";
import { api } from "@/lib/api";
import { invalidate, useApi, useApiMutation } from "@/lib/query";
import { haptic } from "@/lib/haptics";
import { Button, Card, ErrorState, Field, InlineError, OptionPicker, Screen, SkeletonList, Text } from "@/components";
import { statusMeta } from "./statusMeta";

const STATUSES: FacultyView["status"][] = ["in_cabin", "in_class", "in_meeting", "away", "on_leave"];

export default function FacultyStatusScreen() {
  const q = useApi(api.faculty.myStatus);
  const [status, setStatus] = useState<FacultyView["status"]>("in_cabin");
  const [note, setNote] = useState("");
  const [cabin, setCabin] = useState("");
  const [hours, setHours] = useState("");
  useEffect(() => {
    if (!q.data) return;
    setStatus(q.data.status);
    setNote(q.data.note ?? "");
    setCabin(q.data.cabin ?? "");
    setHours(q.data.officeHours ?? "");
  }, [q.data]);
  const save = useApiMutation(api.faculty.setStatus, {
    onSuccess: () => {
      haptic.success();
      void invalidate(api.faculty.myStatus, api.faculty.list);
    },
  });
  return (
    <>
      <Stack.Screen options={{ title: "My availability" }} />
      {q.isPending ? (
        <SkeletonList rows={3} />
      ) : q.isError && !q.data ? (
        <ErrorState error={q.error} onRetry={() => void q.refetch()} />
      ) : (
        <Screen>
          <Text muted>Students see this in the Faculty finder.</Text>
          <Card style={{ gap: 12 }}>
            <OptionPicker options={STATUSES.map((s) => statusMeta[s].label)} value={statusMeta[status].label} onChange={(v) => setStatus(STATUSES.find((s) => statusMeta[s].label === v) ?? "in_cabin")} />
            <Field label="Note" placeholder="e.g. Back after 3 PM" value={note} onChangeText={setNote} maxLength={140} />
            <Field label="Cabin" placeholder="e.g. CSE-214" value={cabin} onChangeText={setCabin} maxLength={40} />
            <Field label="Office hours" placeholder="e.g. Mon & Thu, 4–5 PM" value={hours} onChangeText={setHours} maxLength={140} />
          </Card>
          <InlineError error={save.error} />
          <Button
            title={save.isSuccess && !save.isPending ? "Saved" : "Update status"}
            loading={save.isPending}
            onPress={() => save.mutate({ status, note: note.trim() || null, cabin: cabin.trim() || null, officeHours: hours.trim() || null })}
          />
        </Screen>
      )}
    </>
  );
}
