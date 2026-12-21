import { useState } from "react";
import { Pressable, View } from "react-native";
import { projectAttendance } from "@nav/core";
import type { AttendanceStatsView } from "@nav/contracts";
import { radius, space, useColors } from "@/lib/theme";
import { haptic } from "@/lib/haptics";
import { Card, Text } from "@/components";

function Stepper({ label, value, onChange, min = 0, max = 200 }: { label: string; value: number; onChange: (n: number) => void; min?: number; max?: number }) {
  const c = useColors();
  const btn = (delta: number, glyph: string, a11y: string) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={a11y}
      onPress={() => {
        haptic.tap();
        onChange(Math.max(min, Math.min(max, value + delta)));
      }}
      style={({ pressed }) => ({ width: 44, height: 44, borderRadius: radius.control, alignItems: "center", justifyContent: "center", backgroundColor: pressed ? c.brandSoft : c.bg, borderWidth: 1, borderColor: c.border })}
    >
      <Text variant="h3" color={c.brandText}>
        {glyph}
      </Text>
    </Pressable>
  );
  return (
    <View style={{ flex: 1, gap: 6 }}>
      <Text variant="small" muted>
        {label}
      </Text>
      <View style={{ flexDirection: "row", alignItems: "center", gap: space.sm }}>
        {btn(-1, "−", `Decrease ${label}`)}
        <Text variant="h2" style={{ minWidth: 36, textAlign: "center" }} accessibilityLabel={`${label}: ${value}`}>
          {value}
        </Text>
        {btn(1, "+", `Increase ${label}`)}
      </View>
    </View>
  );
}

/** "If I attend X of the next Y classes" — runs entirely on the device via @nav/core. */
export function BunkCalculator({ stats }: { stats: AttendanceStatsView }) {
  const c = useColors();
  const [remaining, setRemaining] = useState(10);
  const [attend, setAttend] = useState(Math.min(10, Math.max(stats.mustAttend, 8)));
  const a = Math.min(attend, remaining);
  const projected = projectAttendance({ held: stats.held, attended: stats.attended }, remaining, a);
  const ok = projected != null && projected >= stats.minPct;
  return (
    <Card>
      <Text variant="h3">Bunk calculator</Text>
      <Text variant="small" muted style={{ marginBottom: space.md }}>
        If I attend {a} of the next {remaining} classes…
      </Text>
      <View style={{ flexDirection: "row", gap: space.lg }}>
        <Stepper label="Next classes" value={remaining} onChange={(n) => (setRemaining(n), setAttend((x) => Math.min(x, n)))} min={1} />
        <Stepper label="I'll attend" value={a} onChange={setAttend} max={remaining} />
      </View>
      <View style={{ marginTop: space.lg, padding: space.md, borderRadius: radius.control, backgroundColor: ok ? c.successSoft : c.dangerSoft, gap: 2 }} accessibilityLiveRegion="polite">
        <Text variant="small" color={ok ? c.success : c.danger} weight="600">
          Projected attendance
        </Text>
        <Text variant="title" color={ok ? c.success : c.danger}>
          {projected == null ? "–" : `${projected}%`}
        </Text>
        <Text variant="small" color={ok ? c.success : c.danger}>
          {ok ? `Stays at or above ${stats.minPct}%. You could miss ${remaining - a} of them.` : `Below the ${stats.minPct}% minimum. Attend more of the upcoming classes.`}
        </Text>
      </View>
    </Card>
  );
}
