import { View } from "react-native";
import { Stack } from "expo-router";
import { formatClock } from "@nav/core";
import { api } from "@/lib/api";
import { useApi } from "@/lib/query";
import { useT } from "@/lib/i18n";
import { formatDay, today } from "@/lib/format";
import { radius, space, useColors } from "@/lib/theme";
import { Card, EmptyState, ErrorState, Pill, Screen, SkeletonList, Text } from "@/components";

export default function SeatingScreen() {
  const t = useT();
  const c = useColors();
  const q = useApi(api.exams.mySeating);
  return (
    <>
      <Stack.Screen options={{ title: t("h.seating") }} />
      {q.isPending ? (
        <SkeletonList rows={3} />
      ) : q.isError && !q.data ? (
        <ErrorState error={q.error} onRetry={() => void q.refetch()} />
      ) : (
        <Screen refreshing={q.isRefetching} onRefresh={() => void q.refetch()}>
          {q.data!.length === 0 ? (
            <EmptyState icon="grid-outline" title="No seating published" body="Your exam room and seat number show up here once the exam cell publishes the plan." />
          ) : (
            q.data!
              .slice()
              .sort((a, b) => (a.date + a.startTime).localeCompare(b.date + b.startTime))
              .map((s) => {
                const isToday = s.date === today();
                const past = s.date < today();
                return (
                  <Card key={s.id} tone={isToday ? "accent" : "default"} style={{ opacity: past ? 0.6 : 1 }}>
                    <View style={{ flexDirection: "row", gap: space.md, alignItems: "center" }}>
                      <View style={{ flex: 1, gap: 3 }}>
                        <View style={{ flexDirection: "row", gap: 6 }}>
                          <Pill label={s.examName} tone="brand" />
                          {isToday ? <Pill label="Today" tone="accent" solid /> : null}
                        </View>
                        <Text weight="700">{s.course ? `${s.course.code} · ${s.course.name}` : s.examName}</Text>
                        <Text variant="small" muted>
                          {formatDay(s.date)} · {formatClock(s.startTime)} – {formatClock(s.endTime)}
                        </Text>
                        <Text variant="small">
                          {s.room.code}, {s.room.building}
                        </Text>
                      </View>
                      <View style={{ alignItems: "center", justifyContent: "center", minWidth: 72, padding: space.sm, borderRadius: radius.control, backgroundColor: c.brandSoft }} accessibilityLabel={`Seat ${s.seat}`}>
                        <Text variant="small" color={c.brandText}>
                          Seat
                        </Text>
                        <Text variant="h2" color={c.brandText}>
                          {s.seat}
                        </Text>
                      </View>
                    </View>
                  </Card>
                );
              })
          )}
        </Screen>
      )}
    </>
  );
}
