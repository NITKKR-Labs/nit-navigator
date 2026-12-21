import { View } from "react-native";
import { Stack } from "expo-router";
import { api } from "@/lib/api";
import { useApi } from "@/lib/query";
import { space, useColors } from "@/lib/theme";
import { Card, ErrorState, Screen, SectionHeader, SkeletonList, Stat, StatRow, Text } from "@/components";

export default function StatsScreen() {
  const c = useColors();
  const q = useApi(api.placement.stats, {});
  if (q.isPending) return <SkeletonList rows={3} />;
  if (q.isError && !q.data) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;
  const s = q.data!;
  const max = Math.max(1, ...s.byDepartment.map((d) => d.offers));
  return (
    <>
      <Stack.Screen options={{ title: `Placements ${s.season}` }} />
      <Screen refreshing={q.isRefetching} onRefresh={() => void q.refetch()}>
        <Card>
          <StatRow>
            <Stat label="Drives" value={String(s.drives)} />
            <Stat label="Offers" value={String(s.offers)} />
            <Stat label="Students placed" value={String(s.studentsPlaced)} />
          </StatRow>
        </Card>
        <Card>
          <StatRow>
            <Stat label="Highest CTC" value={s.highestCtc != null ? `${s.highestCtc} LPA` : "–"} color={c.brandText} />
            <Stat label="Median CTC" value={s.medianCtc != null ? `${s.medianCtc} LPA` : "–"} color={c.brandText} />
          </StatRow>
        </Card>
        <SectionHeader title="Offers by branch" />
        <Card style={{ gap: space.md }}>
          {s.byDepartment.length === 0 ? <Text muted>No offers recorded yet this season.</Text> : null}
          {s.byDepartment.map((d) => (
            <View key={d.code} style={{ gap: 4 }} accessible accessibilityLabel={`${d.code}: ${d.offers} offers, median ${d.medianCtc ?? "not available"} LPA`}>
              <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                <Text weight="600">{d.code}</Text>
                <Text variant="small" muted>
                  {d.offers} offers{d.medianCtc != null ? ` · median ${d.medianCtc} LPA` : ""}
                </Text>
              </View>
              <View style={{ height: 8, borderRadius: 4, backgroundColor: c.border }}>
                <View style={{ width: `${(d.offers / max) * 100}%`, height: 8, borderRadius: 4, backgroundColor: c.brand }} />
              </View>
            </View>
          ))}
        </Card>
      </Screen>
    </>
  );
}
