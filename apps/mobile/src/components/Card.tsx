import type { ReactNode } from "react";
import { Pressable, View, type StyleProp, type ViewStyle } from "react-native";
import { radius, space, useColors } from "@/lib/theme";
import { haptic } from "@/lib/haptics";

type Props = {
  children: ReactNode;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
  padded?: boolean;
  tone?: "default" | "brand" | "accent" | "danger";
  accessibilityLabel?: string;
};

export function Card({ children, onPress, style, padded = true, tone = "default", accessibilityLabel }: Props) {
  const c = useColors();
  const bg = tone === "brand" ? c.brand : c.surface;
  const borderColor = tone === "accent" ? c.accent : tone === "danger" ? c.danger : tone === "brand" ? c.brand : c.border;
  const base: ViewStyle = {
    backgroundColor: bg,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor,
    padding: padded ? space.lg : 0,
    overflow: "hidden",
  };
  if (!onPress) return <View style={[base, style]}>{children}</View>;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={() => {
        haptic.tap();
        onPress();
      }}
      style={({ pressed }) => [base, { opacity: pressed ? 0.85 : 1 }, style]}
    >
      {children}
    </Pressable>
  );
}
