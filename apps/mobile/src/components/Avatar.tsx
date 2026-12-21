import { Image } from "expo-image";
import { View } from "react-native";
import { initials } from "@nav/core";
import { useColors } from "@/lib/theme";
import { fixUrl } from "@/lib/api";
import { Text } from "./Text";

const tints = ["#2F4BE0", "#0EA5E9", "#16A34A", "#D97706", "#7C3AED", "#DB2777", "#0F766E"];

function tintFor(name: string) {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
  return tints[h % tints.length]!;
}

export function Avatar({ name, url, size = 40 }: { name: string; url?: string | null; size?: number }) {
  const c = useColors();
  if (url) {
    return (
      <Image
        source={{ uri: fixUrl(url) }}
        style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: c.skeleton }}
        accessibilityLabel={`${name}'s photo`}
      />
    );
  }
  return (
    <View
      accessibilityLabel={name}
      style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: tintFor(name), alignItems: "center", justifyContent: "center" }}
    >
      <Text weight="700" color="#FFFFFF" style={{ fontSize: size * 0.38, lineHeight: size * 0.46 }}>
        {initials(name) || "?"}
      </Text>
    </View>
  );
}
