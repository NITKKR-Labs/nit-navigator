import { View } from "react-native";
import { Stack, useRouter } from "expo-router";
import { formatClock } from "@nav/core";
import { api } from "@/lib/api";
import { useApi } from "@/lib/query";
import { useT } from "@/lib/i18n";
import { formatDay } from "@/lib/format";
import { space, useColors } from "@/lib/theme";
import { AttendanceRing, Button, Card, EmptyState, ErrorState, Screen, SectionHeader, SkeletonList, Stat, StatRow, Text } from "@/components";
import { AttendanceRiskCard, bunkVerdict } from "../home/AttendanceRiskCard";

export default function AttendanceScreen() {
  const router = useRouter();
  const t = useT();
  const c = useColors();
  const q = useApi(api.attendance.mine);
  return (
    <>
      <Stack.Screen options={{ title: t("h.attendance") }} />
      {q.isPending ? (
        <SkeletonList rows={5} />
      ) : q.isError && !q.data ? (
        <ErrorState error={q.error} onRetry={() => void q.refetch()} />
      ) : (
        <Screen refreshing={q.isRefetching} onRefresh={() => void q.refetch()}>
          <Card>
            <View style={{ flexDirection: "row", alignItems: "center", gap: space.lg }}>
              <AttendanceRing pct={q.data!.overall.pct} minPct={q.data!.overall.minPct} status={q.data!.overall.status} size={96} stroke={9} />
              <View style={{ flex: 1, gap: space.sm }}>
                <Text variant="h3">Overall</Text>
                <StatRow>
                  <Stat label="Attended" value={String(q.data!.overall.attended)} />
                  <Stat label="Held" value={String(q.data!.overall.held)} />
                </StatRow>
              </View>
            </View>
          </Card>
          <Button title="Scan classroom QR" icon="qr-code-outline" onPress={() => router.push("/scan")} />
          <SectionHeader title="By course" />
          {q.data!.courses.length === 0 ? (
            <EmptyState icon="school-outline" title="No attendance yet" body="Once your classes start and attendance is taken, every course shows up here." />
          ) : (
            q.data!.courses.map((co) => (
              <View key={co.offeringId} style={{ gap: 6 }}>
                <AttendanceRiskCard code={co.code} name={co.name} stats={co.stats} onPress={() => router.push(`/courses/${co.offeringId}?tab=attendance`)} />
                {co.recent.length ? (
                  <View style={{ flexDirection: "row", gap: 4, paddingHorizontal: space.sm, flexWrap: "wrap" }} accessibilityLabel={`Recent: ${co.recent.map((r) => r.status).join(", ")}`}>
                    {co.recent.slice().sort((a, b) => (a.date + a.startTime).localeCompare(b.date + b.startTime)).slice(-12).map((r) => (
                      <View
                        key={`${r.date}${r.startTime}`}
                        accessibilityLabel={`${formatDay(r.date)} ${formatClock(r.startTime)} ${r.status}`}
                        style={{ width: 14, height: 14, borderRadius: 4, backgroundColor: r.status === "absent" ? c.danger : r.status === "excused" ? c.border : c.success }}
                      />
                    ))}
                  </View>
                ) : null}
              </View>
            ))
          )}
          <Text variant="small" muted center>
            {q.data!.overall.status !== "no_data" ? bunkVerdict(q.data!.overall).text + " overall." : ""}
          </Text>
        </Screen>
      )}
    </>
  );
}
