import { View } from "react-native";
import type { AttendanceStatsView } from "@nav/contracts";
import { space, useColors } from "@/lib/theme";
import { AttendanceRing, Card, Text } from "@/components";

/** Bunk-calculator verdict in plain words. */
export function bunkVerdict(s: AttendanceStatsView): { text: string; tone: "success" | "warning" | "danger" | "neutral" } {
  if (s.status === "no_data") return { text: "No classes held yet", tone: "neutral" };
  if (s.mustAttend > 0) return { text: `Attend the next ${s.mustAttend} to reach ${s.minPct}%`, tone: "danger" };
  if (s.canSkip === 0) return { text: "Don't skip the next class", tone: "warning" };
  if (s.canSkip === 1) return { text: "You can skip 1 class", tone: "warning" };
  return { text: `You can skip ${s.canSkip}`, tone: "success" };
}

export function AttendanceRiskCard({ code, name, stats, onPress }: { code: string; name: string; stats: AttendanceStatsView; onPress?: () => void }) {
  const c = useColors();
  const v = bunkVerdict(stats);
  const color = v.tone === "danger" ? c.danger : v.tone === "warning" ? c.warning : v.tone === "success" ? c.success : c.muted;
  return (
    <Card onPress={onPress} tone={stats.status === "danger" ? "danger" : "default"} accessibilityLabel={`${name}: ${v.text}`}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: space.md }}>
        <AttendanceRing pct={stats.pct} minPct={stats.minPct} status={stats.status} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text weight="600" numberOfLines={1}>
            {code} · {name}
          </Text>
          <Text variant="small" muted>
            {stats.attended} of {stats.held} attended · min {stats.minPct}%
          </Text>
          <Text weight="700" color={color}>
            {v.text}
          </Text>
        </View>
      </View>
    </Card>
  );
}
