import type { ReactElement, ReactNode } from "react";
import { RefreshControl, ScrollView, View, type StyleProp, type ViewStyle } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { space, useColors } from "@/lib/theme";

/** Scrollable page body with pull-to-refresh. */
export function Screen({
  children,
  refreshing,
  onRefresh,
  padded = true,
  contentStyle,
  header,
  stickyHeaderIndices,
}: {
  children: ReactNode;
  refreshing?: boolean;
  onRefresh?: () => void;
  padded?: boolean;
  contentStyle?: StyleProp<ViewStyle>;
  header?: ReactElement;
  stickyHeaderIndices?: number[];
}) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: c.bg }}
      contentContainerStyle={[{ padding: padded ? space.lg : 0, paddingBottom: space.xxl + insets.bottom, gap: space.md }, contentStyle]}
      keyboardShouldPersistTaps="handled"
      stickyHeaderIndices={stickyHeaderIndices}
      refreshControl={onRefresh ? <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} tintColor={c.brand} colors={[c.brand]} /> : undefined}
    >
      {header}
      {children}
    </ScrollView>
  );
}

/** Plain full-height themed container (for screens that bring their own FlatList). */
export function Page({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const c = useColors();
  return <View style={[{ flex: 1, backgroundColor: c.bg }, style]}>{children}</View>;
}
