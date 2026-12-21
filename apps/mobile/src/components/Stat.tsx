import { View } from "react-native";
import { space } from "@/lib/theme";
import { Text } from "./Text";

export function Stat({ label, value, color }: { label: string; value: string; color?: string }) {
  return (
    <View style={{ flex: 1, gap: 2, minWidth: 80 }} accessible accessibilityLabel={`${label}: ${value}`}>
      <Text variant="h2" color={color}>
        {value}
      </Text>
      <Text variant="small" muted>
        {label}
      </Text>
    </View>
  );
}

export function StatRow({ children }: { children: React.ReactNode }) {
  return <View style={{ flexDirection: "row", gap: space.md, flexWrap: "wrap" }}>{children}</View>;
}
