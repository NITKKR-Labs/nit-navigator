import { Pressable, ScrollView, View } from "react-native";
import { radius, space, useColors } from "@/lib/theme";
import { haptic } from "@/lib/haptics";
import { Text } from "./Text";

export type ChipOption<T extends string> = { value: T; label: string; count?: number };

/** Horizontally scrolling filter chips. */
export function Chips<T extends string>({ options, value, onChange, padded = true }: { options: ChipOption<T>[]; value: T; onChange: (v: T) => void; padded?: boolean }) {
  const c = useColors();
  return (
    // flexGrow 0 keeps the row its natural height inside column layouts (ScrollView grows by default).
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={{ flexGrow: 0, flexShrink: 0 }}
      contentContainerStyle={{ gap: space.sm, paddingHorizontal: padded ? space.lg : 0, paddingVertical: space.sm, alignItems: "center" }}
    >
      {options.map((o) => {
        const active = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            accessibilityLabel={o.label}
            onPress={() => {
              haptic.tap();
              onChange(o.value);
            }}
            style={{
              minHeight: 36,
              paddingHorizontal: 14,
              borderRadius: radius.pill,
              justifyContent: "center",
              backgroundColor: active ? c.brand : c.surface,
              borderWidth: 1,
              borderColor: active ? c.brand : c.border,
            }}
            hitSlop={{ top: 4, bottom: 4 }}
          >
            <Text variant="small" weight="600" color={active ? c.onBrand : c.text}>
              {o.label}
              {o.count ? ` · ${o.count}` : ""}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

/** Segmented control for 2–4 options. */
export function Segmented<T extends string>({ options, value, onChange }: { options: ChipOption<T>[]; value: T; onChange: (v: T) => void }) {
  const c = useColors();
  return (
    <View style={{ flexDirection: "row", backgroundColor: c.border, borderRadius: radius.control, padding: 3, gap: 3 }} accessibilityRole="tablist">
      {options.map((o) => {
        const active = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            onPress={() => {
              haptic.tap();
              onChange(o.value);
            }}
            style={{ flex: 1, minHeight: 38, borderRadius: radius.control - 2, alignItems: "center", justifyContent: "center", backgroundColor: active ? c.surface : "transparent" }}
          >
            <Text variant="small" weight="600" color={active ? c.text : c.muted} numberOfLines={1}>
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
