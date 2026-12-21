import { View } from "react-native";
import { radius, toneColors, useColors, type Tone } from "@/lib/theme";
import { Text } from "./Text";
import { Icon, type IconName } from "./Icon";

export function Pill({ label, tone = "neutral", icon, solid }: { label: string; tone?: Tone; icon?: IconName; solid?: boolean }) {
  const c = useColors();
  const t = toneColors(c, tone);
  const fg = solid ? "#FFFFFF" : t.fg;
  const bg = solid ? (tone === "neutral" ? c.muted : tone === "accent" ? c.accent : tone === "brand" ? c.brand : t.fg) : t.bg;
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 4,
        alignSelf: "flex-start",
        backgroundColor: bg,
        borderRadius: radius.pill,
        paddingHorizontal: 8,
        paddingVertical: 3,
        borderWidth: tone === "neutral" && !solid ? 1 : 0,
        borderColor: c.border,
      }}
    >
      {icon ? <Icon name={icon} size={12} color={solid && tone === "accent" ? c.brandInk : fg} /> : null}
      <Text variant="small" weight="600" color={solid && tone === "accent" ? c.brandInk : fg} style={{ fontSize: 12, lineHeight: 16 }}>
        {label}
      </Text>
    </View>
  );
}

/** Small round unread dot. */
export function Dot({ color, size = 8 }: { color?: string; size?: number }) {
  const c = useColors();
  return <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: color ?? c.brand }} />;
}
