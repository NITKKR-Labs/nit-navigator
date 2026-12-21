import { useEffect, useMemo, useState } from "react";
import { FlatList, Pressable, View } from "react-native";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import type { AttendanceSessionView } from "@nav/contracts";
import { formatClock } from "@nav/core";
import { api } from "@/lib/api";
import { invalidate, useApiMutation } from "@/lib/query";
import { useTopic } from "@/lib/realtime";
import { formatDay } from "@/lib/format";
import { haptic } from "@/lib/haptics";
import { radius, space, useColors } from "@/lib/theme";
import { Avatar, Button, ErrorState, InlineError, Page, SearchField, SkeletonList, Text } from "@/components";

type Status = "present" | "absent" | "late" | "excused";

export default function TakeAttendanceScreen() {
  const p = useLocalSearchParams<{ offeringId: string; date: string; startTime: string; slotId?: string; title?: string }>();
  const router = useRouter();
  const c = useColors();
  const [session, setSession] = useState<AttendanceSessionView | null>(null);
  const [marks, setMarks] = useState<Record<string, Status>>({});
  const [dirty, setDirty] = useState(false);
  const [filter, setFilter] = useState("");

  const open = useApiMutation(api.attendance.openSession, {
    onSuccess: (s) => {
      setSession(s);
      const init: Record<string, Status> = {};
      for (const r of s.records) if (r.status) init[r.student.id] = r.status;
      setMarks(init);
    },
  });
  const save = useApiMutation(api.attendance.saveRecords, {
    onSuccess: (s) => {
      haptic.success();
      setSession(s);
      setDirty(false);
      void invalidate(api.dashboard.get, api.attendance.sessions, api.timetable.day);
    },
    onError: () => haptic.error(),
  });

  useEffect(() => {
    open.mutate({ offeringId: p.offeringId, date: p.date, startTime: p.startTime, slotId: p.slotId || null, method: "manual" });
  }, [p.offeringId, p.date, p.startTime]); // eslint-disable-line react-hooks/exhaustive-deps

  // Live: students checking in by QR flip to present here.
  useTopic(session ? `attendance:${session.id}` : null, (ev) => {
    if (ev.type !== "attendance.marked") return;
    const d = ev.data as { studentId: string; status: string };
    setMarks((m) => ({ ...m, [d.studentId]: d.status as Status }));
  });

  const records = useMemo(() => {
    const f = filter.trim().toLowerCase();
    const list = session?.records ?? [];
    return f ? list.filter((r) => r.student.name.toLowerCase().includes(f) || (r.student.rollNo ?? "").toLowerCase().includes(f)) : list;
  }, [session, filter]);

  const counts = useMemo(() => {
    const all = session?.records ?? [];
    let present = 0;
    let absent = 0;
    for (const r of all) {
      const s = marks[r.student.id];
      if (s === "present" || s === "late") present++;
      else if (s === "absent") absent++;
    }
    return { present, absent, unmarked: all.length - present - absent, total: all.length };
  }, [session, marks]);

  const toggle = (id: string) => {
    haptic.tap();
    setDirty(true);
    setMarks((m) => ({ ...m, [id]: m[id] === "present" ? "absent" : "present" }));
  };

  const allPresent = () => {
    haptic.press();
    setDirty(true);
    setMarks(Object.fromEntries((session?.records ?? []).map((r) => [r.student.id, "present" as Status])));
  };

  const doSave = () => {
    if (!session) return;
    const recs = session.records.map((r) => ({ studentId: r.student.id, status: marks[r.student.id] ?? ("absent" as Status) }));
    save.mutate({ id: session.id, records: recs });
  };

  const title = p.title || "Attendance";
  return (
    <Page>
      <Stack.Screen options={{ title }} />
      {open.isPending || (!session && !open.isError) ? (
        <SkeletonList rows={6} card={false} />
      ) : open.isError ? (
        <ErrorState error={open.error} onRetry={() => open.mutate({ offeringId: p.offeringId, date: p.date, startTime: p.startTime, slotId: p.slotId || null, method: "manual" })} />
      ) : (
        <>
          <View style={{ padding: space.lg, gap: space.md, borderBottomWidth: 1, borderBottomColor: c.border, backgroundColor: c.surface }}>
            <Text variant="small" muted>
              {formatDay(session!.date)} · {formatClock(session!.startTime)} · {session!.section}
            </Text>
            <View style={{ flexDirection: "row", gap: space.lg }}>
              <Count label="Present" n={counts.present} color={c.success} />
              <Count label="Absent" n={counts.absent} color={c.danger} />
              <Count label="Unmarked" n={counts.unmarked} color={c.muted} />
            </View>
            <View style={{ flexDirection: "row", gap: space.sm }}>
              <Button title="Mark all present" icon="checkmark-done" variant="secondary" small style={{ flex: 1 }} onPress={allPresent} />
              <Button title="Show QR" icon="qr-code" variant="secondary" small style={{ flex: 1 }} onPress={() => router.push({ pathname: "/attendance/qr/[sessionId]", params: { sessionId: session!.id, title } })} />
            </View>
            <SearchField placeholder="Find by name or roll no." value={filter} onChangeText={setFilter} />
          </View>
          <FlatList
            data={records}
            keyExtractor={(r) => r.student.id}
            contentContainerStyle={{ paddingBottom: 120 }}
            renderItem={({ item }) => {
              const s = marks[item.student.id];
              const present = s === "present" || s === "late";
              const absent = s === "absent";
              return (
                <Pressable
                  accessibilityRole="switch"
                  accessibilityState={{ checked: present }}
                  accessibilityLabel={`${item.student.name}, ${item.student.rollNo ?? ""}, ${present ? "present" : absent ? "absent" : "not marked"}`}
                  onPress={() => toggle(item.student.id)}
                  style={({ pressed }) => ({
                    flexDirection: "row",
                    alignItems: "center",
                    gap: space.md,
                    paddingHorizontal: space.lg,
                    minHeight: 64,
                    borderBottomWidth: 1,
                    borderBottomColor: c.border,
                    backgroundColor: pressed ? c.bg : present ? c.successSoft : absent ? c.dangerSoft : c.surface,
                  })}
                >
                  <Avatar name={item.student.name} url={item.student.avatarUrl} size={36} />
                  <View style={{ flex: 1 }}>
                    <Text weight="600">{item.student.name}</Text>
                    <Text variant="small" muted>
                      {item.student.rollNo ?? ""}
                    </Text>
                  </View>
                  <View style={{ width: 84, minHeight: 36, borderRadius: radius.control, alignItems: "center", justifyContent: "center", backgroundColor: present ? c.success : absent ? c.danger : c.border }}>
                    <Text variant="small" weight="700" color={present || absent ? "#FFFFFF" : c.muted}>
                      {present ? (s === "late" ? "Late" : "Present") : absent ? "Absent" : "—"}
                    </Text>
                  </View>
                </Pressable>
              );
            }}
          />
          <View style={{ position: "absolute", left: 0, right: 0, bottom: 0, padding: space.lg, backgroundColor: c.surface, borderTopWidth: 1, borderTopColor: c.border, gap: space.sm }}>
            {save.isError ? <InlineError error={save.error} /> : null}
            <Button
              title={save.isPending ? "Saving…" : dirty ? `Save · ${counts.present}/${counts.total} present` : "Saved"}
              icon="save-outline"
              loading={save.isPending}
              disabled={!dirty}
              onPress={doSave}
            />
            {counts.unmarked > 0 && dirty ? (
              <Text variant="small" muted center>
                Unmarked students are saved as absent.
              </Text>
            ) : null}
          </View>
        </>
      )}
    </Page>
  );
}

function Count({ label, n, color }: { label: string; n: number; color: string }) {
  return (
    <View accessible accessibilityLabel={`${label}: ${n}`}>
      <Text variant="h2" color={color}>
        {n}
      </Text>
      <Text variant="small" muted>
        {label}
      </Text>
    </View>
  );
}
