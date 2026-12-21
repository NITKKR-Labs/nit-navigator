import { View } from "react-native";
import Svg, { Circle } from "react-native-svg";
import type { AttendanceStatsView } from "@nav/contracts";
import { useColors } from "@/lib/theme";
import { Text } from "./Text";

export function attendanceTone(status: AttendanceStatsView["status"] | undefined): "success" | "warning" | "danger" | "neutral" {
  if (status === "safe") return "success";
  if (status === "borderline") return "warning";
  if (status === "danger") return "danger";
  return "neutral";
}

/** A ring showing attendance % with a tick at the minimum required. */
export function AttendanceRing({ pct, minPct = 75, status, size = 56, stroke = 6 }: { pct: number | null; minPct?: number; status?: AttendanceStatsView["status"]; size?: number; stroke?: number }) {
  const c = useColors();
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;
  const value = pct == null ? 0 : Math.max(0, Math.min(100, pct));
  const tone = attendanceTone(status);
  const color = tone === "success" ? c.success : tone === "warning" ? c.warning : tone === "danger" ? c.danger : c.muted;
  const minAngle = (minPct / 100) * 2 * Math.PI - Math.PI / 2;
  const tickX = size / 2 + r * Math.cos(minAngle);
  const tickY = size / 2 + r * Math.sin(minAngle);
  return (
    <View
      style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}
      accessibilityLabel={pct == null ? "No attendance yet" : `Attendance ${Math.round(value)} percent, minimum ${minPct}`}
    >
      <Svg width={size} height={size} style={{ position: "absolute" }}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={c.border} strokeWidth={stroke} fill="none" />
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={color}
          strokeWidth={stroke}
          fill="none"
          strokeDasharray={`${(value / 100) * circ} ${circ}`}
          strokeLinecap="round"
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
        <Circle cx={tickX} cy={tickY} r={stroke / 2.4} fill={c.text} opacity={0.6} />
      </Svg>
      <Text weight="700" style={{ fontSize: size > 70 ? 20 : 13, lineHeight: size > 70 ? 24 : 16 }}>
        {pct == null ? "–" : `${Math.round(value)}%`}
      </Text>
    </View>
  );
}
