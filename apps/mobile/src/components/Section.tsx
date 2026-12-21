import type { ReactNode } from "react";
import { Pressable, View } from "react-native";
import { space, useColors } from "@/lib/theme";
import { Text } from "./Text";

/** Section title with an optional trailing action. */
export function SectionHeader({ title, action, onAction, sticky }: { title: string; action?: string; onAction?: () => void; sticky?: boolean }) {
  const c = useColors();
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        paddingTop: space.lg,
        paddingBottom: space.sm,
        paddingHorizontal: sticky ? space.lg : 0,
        backgroundColor: sticky ? c.bg : "transparent",
      }}
    >
      <Text variant="h3" accessibilityRole="header">
        {title}
      </Text>
      {action && onAction ? (
        <Pressable accessibilityRole="button" accessibilityLabel={action} onPress={onAction} hitSlop={12} style={{ minHeight: 44, justifyContent: "center" }}>
          <Text variant="small" weight="600" color={c.brandText}>
            {action}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export function Gap({ size = space.md }: { size?: number }) {
  return <View style={{ height: size }} />;
}

export function Row({ children, gap = space.sm, wrap, style }: { children: ReactNode; gap?: number; wrap?: boolean; style?: object }) {
  return <View style={[{ flexDirection: "row", alignItems: "center", gap, flexWrap: wrap ? "wrap" : "nowrap" }, style]}>{children}</View>;
}
