import type { ReactNode } from "react";
import { Pressable, View } from "react-native";
import { space, useColors } from "@/lib/theme";
import { haptic } from "@/lib/haptics";
import { Text } from "./Text";
import { Icon, type IconName } from "./Icon";

type Props = {
  title: string;
  subtitle?: string | null;
  icon?: IconName;
  iconColor?: string;
  left?: ReactNode;
  right?: ReactNode;
  onPress?: () => void;
  chevron?: boolean;
  divider?: boolean;
  strike?: boolean;
  titleColor?: string;
  numberOfLines?: number;
};

/** A big, tappable row (min 56pt). */
export function ListRow({ title, subtitle, icon, iconColor, left, right, onPress, chevron = !!onPress, divider = true, strike, titleColor, numberOfLines = 2 }: Props) {
  const c = useColors();
  const body = (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        minHeight: 56,
        paddingVertical: space.md,
        paddingHorizontal: space.lg,
        gap: space.md,
        borderBottomWidth: divider ? 1 : 0,
        borderBottomColor: c.border,
      }}
    >
      {left ??
        (icon ? (
          <View style={{ width: 36, height: 36, borderRadius: 10, backgroundColor: c.brandSoft, alignItems: "center", justifyContent: "center" }}>
            <Icon name={icon} size={18} color={iconColor ?? c.brandText} />
          </View>
        ) : null)}
      <View style={{ flex: 1, gap: 2 }}>
        <Text
          variant="body"
          weight="600"
          numberOfLines={numberOfLines}
          color={titleColor}
          style={strike ? { textDecorationLine: "line-through", color: c.muted } : undefined}
        >
          {title}
        </Text>
        {subtitle ? (
          <Text variant="small" muted numberOfLines={2}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {right}
      {chevron ? <Icon name="chevron-forward" size={18} color={c.muted} /> : null}
    </View>
  );
  if (!onPress) return body;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={subtitle ? `${title}, ${subtitle}` : title}
      onPress={() => {
        haptic.tap();
        onPress();
      }}
      style={({ pressed }) => ({ backgroundColor: pressed ? c.bg : "transparent" })}
    >
      {body}
    </Pressable>
  );
}
