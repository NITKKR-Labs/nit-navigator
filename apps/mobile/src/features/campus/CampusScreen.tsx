import { View } from "react-native";
import { useRouter, type Href } from "expo-router";
import { useT, type StringKey } from "@/lib/i18n";
import { space, useColors } from "@/lib/theme";
import { Card, Icon, Screen, Text, type IconName } from "@/components";

const tiles: { key: StringKey; icon: IconName; href: Href; blurb: string; color: string }[] = [
  { key: "h.events", icon: "calendar", href: "/events", blurb: "Fests, talks, workshops", color: "#2F4BE0" },
  { key: "h.clubs", icon: "people", href: "/clubs", blurb: "Teams and recruitment", color: "#7C3AED" },
  { key: "h.placement", icon: "briefcase", href: "/placement", blurb: "Drives and experiences", color: "#0F766E" },
  { key: "h.map", icon: "map", href: "/map", blurb: "Rooms and buildings", color: "#0EA5E9" },
  { key: "h.mess", icon: "restaurant", href: "/mess", blurb: "Menu and complaints", color: "#D97706" },
  { key: "h.market", icon: "pricetags", href: "/market", blurb: "Buy, lost & found, rides", color: "#DB2777" },
  { key: "h.faculty", icon: "person-circle", href: "/faculty", blurb: "Who's in their cabin", color: "#16A34A" },
  { key: "h.seating", icon: "grid", href: "/seating", blurb: "Your exam room and seat", color: "#B45309" },
];

export default function CampusScreen() {
  const t = useT();
  const router = useRouter();
  const c = useColors();
  return (
    <Screen>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.md }}>
        {tiles.map((x) => (
          <Card key={x.key} onPress={() => router.push(x.href)} style={{ flexBasis: "47%", flexGrow: 1, minHeight: 120 }} accessibilityLabel={t(x.key)}>
            <View style={{ gap: space.sm }}>
              <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: `${x.color}1F`, alignItems: "center", justifyContent: "center" }}>
                <Icon name={x.icon} size={22} color={x.color} />
              </View>
              <Text weight="700">{t(x.key)}</Text>
              <Text variant="small" muted numberOfLines={2}>
                {x.blurb}
              </Text>
            </View>
          </Card>
        ))}
      </View>
      <Text variant="small" muted center style={{ color: c.muted }}>
        Notices, courses and requests live under More.
      </Text>
    </Screen>
  );
}
