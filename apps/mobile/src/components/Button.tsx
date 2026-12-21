import { ActivityIndicator, Pressable, View, type StyleProp, type ViewStyle } from "react-native";
import { radius, useColors } from "@/lib/theme";
import { haptic } from "@/lib/haptics";
import { Text } from "./Text";
import { Icon, type IconName } from "./Icon";

type Props = {
  title: string;
  onPress?: () => void;
  variant?: "primary" | "secondary" | "ghost" | "danger" | "accent";
  icon?: IconName;
  loading?: boolean;
  disabled?: boolean;
  small?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
};

export function Button({ title, onPress, variant = "primary", icon, loading, disabled, small, style, accessibilityLabel }: Props) {
  const c = useColors();
  const palette = {
    primary: { bg: c.brand, fg: c.onBrand, border: c.brand },
    accent: { bg: c.accent, fg: c.brandInk, border: c.accent },
    secondary: { bg: c.surface, fg: c.text, border: c.border },
    ghost: { bg: "transparent", fg: c.brandText, border: "transparent" },
    danger: { bg: c.dangerSoft, fg: c.danger, border: c.dangerSoft },
  }[variant];
  const off = disabled || loading;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? title}
      accessibilityState={{ disabled: !!off, busy: !!loading }}
      disabled={off}
      onPress={() => {
        haptic.press();
        onPress?.();
      }}
      hitSlop={small ? 6 : 0}
      style={({ pressed }) => [
        {
          minHeight: small ? 36 : 48,
          paddingHorizontal: small ? 12 : 18,
          borderRadius: radius.control,
          backgroundColor: palette.bg,
          borderWidth: 1,
          borderColor: palette.border,
          alignItems: "center",
          justifyContent: "center",
          opacity: off && !loading ? 0.5 : pressed ? 0.85 : 1,
        },
        style,
      ]}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        {loading ? <ActivityIndicator size="small" color={palette.fg} /> : icon ? <Icon name={icon} size={small ? 16 : 18} color={palette.fg} /> : null}
        <Text variant={small ? "small" : "body"} weight="600" color={palette.fg}>
          {title}
        </Text>
      </View>
    </Pressable>
  );
}

/** Round icon-only button with a required accessibility label and 44pt hit area. */
export function IconButton({
  icon,
  label,
  onPress,
  color,
  size = 22,
  badge,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  color?: string;
  size?: number;
  badge?: number;
}) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={() => {
        haptic.tap();
        onPress();
      }}
      hitSlop={8}
      style={({ pressed }) => ({ width: 44, height: 44, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.6 : 1 })}
    >
      <Icon name={icon} size={size} color={color ?? c.text} />
      {badge ? (
        <View
          style={{
            position: "absolute",
            top: 6,
            right: 4,
            minWidth: 18,
            height: 18,
            borderRadius: 9,
            backgroundColor: c.accent,
            alignItems: "center",
            justifyContent: "center",
            paddingHorizontal: 4,
          }}
        >
          <Text variant="small" weight="700" color={c.brandInk} style={{ fontSize: 11, lineHeight: 14 }}>
            {badge > 99 ? "99+" : badge}
          </Text>
        </View>
      ) : null}
    </Pressable>
  );
}
