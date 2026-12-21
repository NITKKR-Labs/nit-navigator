import { useMemo, useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { useRouter } from "expo-router";
import type { ClassView } from "@nav/contracts";
import { addDays, isoWeekday, toMinutes, formatClock } from "@nav/core";
import { api } from "@/lib/api";
import { useApi } from "@/lib/query";
import { today } from "@/lib/format";
import { haptic } from "@/lib/haptics";
import { radius, space, useColors } from "@/lib/theme";
import { Card, ClassRow, EmptyState, ErrorState, Page, Screen, Segmented, SkeletonList, Text } from "@/components";

const DOW = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function weekStart(date: string) {
  return addDays(date, 1 - isoWeekday(date));
}

export default function TimetableScreen() {
  const [mode, setMode] = useState<"day" | "week">("day");
  const [date, setDate] = useState(today());
  const start = weekStart(date);
  return (
    <Page>
      <View style={{ paddingHorizontal: space.lg, paddingTop: space.md, gap: space.sm }}>
        <Segmented
          options={[
            { value: "day", label: "Day" },
            { value: "week", label: "Week" },
          ]}
          value={mode}
          onChange={setMode}
        />
      </View>
      <WeekStrip start={start} selected={date} onSelect={setDate} />
      {mode === "day" ? <DayView date={date} /> : <WeekGrid start={start} onPickDay={(d) => (setDate(d), setMode("day"))} />}
    </Page>
  );
}

function WeekStrip({ start, selected, onSelect }: { start: string; selected: string; onSelect: (d: string) => void }) {
  const c = useColors();
  const t = today();
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  return (
    <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: space.sm, paddingVertical: space.sm, gap: 2 }}>
      <Arrow dir="back" onPress={() => onSelect(addDays(selected, -7))} />
      {days.map((d, i) => {
        const active = d === selected;
        const isToday = d === t;
        return (
          <Pressable
            key={d}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            accessibilityLabel={`${DOW[i]} ${Number(d.slice(8))}${isToday ? ", today" : ""}`}
            onPress={() => {
              haptic.tap();
              onSelect(d);
            }}
            style={{ flex: 1, alignItems: "center", paddingVertical: 6, minHeight: 52, borderRadius: radius.control, backgroundColor: active ? c.brand : "transparent" }}
          >
            <Text variant="small" color={active ? c.onBrand : c.muted} style={{ fontSize: 12 }}>
              {DOW[i]}
            </Text>
            <Text weight="700" color={active ? c.onBrand : isToday ? c.brandText : c.text}>
              {Number(d.slice(8))}
            </Text>
            {isToday && !active ? <View style={{ width: 4, height: 4, borderRadius: 2, backgroundColor: c.accent, marginTop: 1 }} /> : null}
          </Pressable>
        );
      })}
      <Arrow dir="forward" onPress={() => onSelect(addDays(selected, 7))} />
    </View>
  );
}

function Arrow({ dir, onPress }: { dir: "back" | "forward"; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={dir === "back" ? "Previous week" : "Next week"} onPress={onPress} hitSlop={10} style={{ width: 28, minHeight: 44, alignItems: "center", justifyContent: "center" }}>
      <Text color={c.muted} weight="700">
        {dir === "back" ? "‹" : "›"}
      </Text>
    </Pressable>
  );
}

function DayView({ date }: { date: string }) {
  const router = useRouter();
  const c = useColors();
  const q = useApi(api.timetable.day, { date });
  if (q.isPending) return <SkeletonList rows={4} />;
  if (q.isError && !q.data) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;
  const classes = q.data!.classes;
  return (
    <Screen refreshing={q.isRefetching} onRefresh={() => void q.refetch()} contentStyle={{ paddingTop: 0 }}>
      {classes.length === 0 ? (
        <EmptyState icon="calendar-clear-outline" title="Nothing scheduled" body="No classes on this day. Pick another day from the strip above." />
      ) : (
        <Card padded={false}>
          {classes.map((cls, i) => (
            <View key={cls.key} style={{ borderBottomWidth: i < classes.length - 1 ? 1 : 0, borderBottomColor: c.border }}>
              <ClassRow cls={cls} onPress={() => router.push(`/courses/${cls.offeringId}`)} />
            </View>
          ))}
        </Card>
      )}
    </Screen>
  );
}

const HOUR_H = 56;

function WeekGrid({ start, onPickDay }: { start: string; onPickDay: (d: string) => void }) {
  const c = useColors();
  const router = useRouter();
  const q = useApi(api.timetable.week, { start });
  const { minH, maxH, days } = useMemo(() => {
    const days = q.data?.days ?? [];
    let minH = 9;
    let maxH = 17;
    for (const d of days)
      for (const cls of d.classes) {
        minH = Math.min(minH, Math.floor(toMinutes(cls.startTime) / 60));
        maxH = Math.max(maxH, Math.ceil(toMinutes(cls.endTime) / 60));
      }
    return { minH, maxH, days };
  }, [q.data]);
  if (q.isPending) return <SkeletonList rows={3} />;
  if (q.isError && !q.data) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;
  const visible = days.filter((d, i) => i < 5 || d.classes.length > 0);
  const hours = Array.from({ length: maxH - minH }, (_, i) => minH + i);
  const blockColor = (cls: ClassView) => (cls.status === "cancelled" ? c.border : cls.status === "room_changed" ? c.accent : cls.kind === "lab" ? c.success : c.brand);
  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: space.xxl }}>
      <View style={{ flexDirection: "row", paddingHorizontal: space.sm }}>
        <View style={{ width: 40, paddingTop: 28 }}>
          {hours.map((h) => (
            <Text key={h} variant="small" muted style={{ height: HOUR_H, fontSize: 11 }}>
              {formatClock(`${String(h).padStart(2, "0")}:00`).replace(":00 ", " ")}
            </Text>
          ))}
        </View>
        {visible.map((d) => (
          <View key={d.date} style={{ flex: 1 }}>
            <Pressable accessibilityRole="button" accessibilityLabel={`Open ${d.date}`} onPress={() => onPickDay(d.date)} style={{ height: 28, alignItems: "center", justifyContent: "center" }}>
              <Text variant="small" weight="700" color={d.date === today() ? c.brandText : c.text}>
                {DOW[isoWeekday(d.date) - 1]}
              </Text>
            </Pressable>
            <View style={{ height: hours.length * HOUR_H, borderLeftWidth: 1, borderLeftColor: c.border }}>
              {hours.map((h, i) => (
                <View key={h} style={{ position: "absolute", top: i * HOUR_H, left: 0, right: 0, borderTopWidth: 1, borderTopColor: c.border, opacity: 0.6 }} />
              ))}
              {d.classes.map((cls) => {
                const top = ((toMinutes(cls.startTime) - minH * 60) / 60) * HOUR_H;
                const height = Math.max(22, ((toMinutes(cls.endTime) - toMinutes(cls.startTime)) / 60) * HOUR_H - 2);
                const bg = blockColor(cls);
                return (
                  <Pressable
                    key={cls.key}
                    accessibilityRole="button"
                    accessibilityLabel={`${cls.course.name} ${formatClock(cls.startTime)}${cls.status === "cancelled" ? ", cancelled" : ""}`}
                    onPress={() => router.push(`/courses/${cls.offeringId}`)}
                    style={{ position: "absolute", top: top + 1, left: 2, right: 2, height, borderRadius: 6, backgroundColor: bg, padding: 3, opacity: cls.status === "cancelled" ? 0.7 : 1 }}
                  >
                    <Text
                      weight="700"
                      numberOfLines={1}
                      color={cls.status === "cancelled" ? c.muted : cls.status === "room_changed" ? c.brandInk : "#FFFFFF"}
                      style={{ fontSize: 10, lineHeight: 12, textDecorationLine: cls.status === "cancelled" ? "line-through" : "none" }}
                    >
                      {cls.course.code}
                    </Text>
                    {height > 30 ? (
                      <Text numberOfLines={1} color={cls.status === "room_changed" ? c.brandInk : "#FFFFFFDD"} style={{ fontSize: 10, lineHeight: 12 }}>
                        {cls.room?.code ?? ""}
                      </Text>
                    ) : null}
                  </Pressable>
                );
              })}
            </View>
          </View>
        ))}
      </View>
    </ScrollView>
  );
}
