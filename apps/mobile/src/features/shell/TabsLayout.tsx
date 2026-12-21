import { Tabs } from "expo-router/tabs";
import { Platform, View } from "react-native";
import { useRouter } from "expo-router";
import type { ChannelView } from "@nav/contracts";
import { api } from "@/lib/api";
import { useT } from "@/lib/i18n";
import { useColors } from "@/lib/theme";
import { useApi } from "@/lib/query";
import { CompassMark, Icon, IconButton, Text, type IconName } from "@/components";

function TabIcon({ name, color, focused }: { name: IconName; color: unknown; focused: boolean }) {
  const outline = `${name}-outline` as IconName;
  return <Icon name={focused ? name : outline} size={24} color={String(color)} />;
}

export function HeaderTitle({ title }: { title: string }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
      <CompassMark size={26} />
      <Text variant="h3" weight="700">
        {title}
      </Text>
    </View>
  );
}

export default function TabsLayout() {
  const c = useColors();
  const t = useT();
  const router = useRouter();
  const channels = useApi(api.channels.mine, undefined, { staleTime: 60_000 });
  const unreadChat = (channels.data ?? []).reduce((n: number, ch: ChannelView) => n + (ch.mutedUntil ? 0 : ch.unreadCount), 0);
  const dash = useApi(api.dashboard.get, undefined, { staleTime: 60_000 });
  const unreadNotif = dash.data?.unreadNotifications ?? 0;

  return (
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: c.surface },
        headerShadowVisible: false,
        headerTitleAlign: "left",
        tabBarActiveTintColor: c.brandText,
        tabBarInactiveTintColor: c.muted,
        tabBarStyle: { backgroundColor: c.surface, borderTopColor: c.border, minHeight: Platform.OS === "ios" ? 84 : 64 },
        tabBarLabelStyle: { fontSize: 12, fontWeight: "600" },
        sceneStyle: { backgroundColor: c.bg },
        headerRight: () => (
          <View style={{ flexDirection: "row", marginRight: 4 }}>
            <IconButton icon="scan-outline" label="Scan a QR code" onPress={() => router.push("/scan")} />
            <IconButton icon="notifications-outline" label={`Notifications${unreadNotif ? `, ${unreadNotif} unread` : ""}`} badge={unreadNotif} onPress={() => router.push("/notifications")} />
          </View>
        ),
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: t("tab.home"),
          headerTitle: () => <HeaderTitle title="Navigator" />,
          tabBarIcon: ({ color, focused }) => <TabIcon name="home" color={color} focused={focused} />,
        }}
      />
      <Tabs.Screen
        name="timetable"
        options={{
          title: t("tab.timetable"),
          headerTitle: () => <HeaderTitle title={t("tab.timetable")} />,
          tabBarIcon: ({ color, focused }) => <TabIcon name="calendar" color={color} focused={focused} />,
        }}
      />
      <Tabs.Screen
        name="campus"
        options={{
          title: t("tab.campus"),
          headerTitle: () => <HeaderTitle title={t("tab.campus")} />,
          tabBarIcon: ({ color, focused }) => <TabIcon name="compass" color={color} focused={focused} />,
        }}
      />
      <Tabs.Screen
        name="chat"
        options={{
          title: t("tab.chat"),
          headerTitle: () => <HeaderTitle title={t("tab.chat")} />,
          tabBarBadge: unreadChat ? (unreadChat > 99 ? "99+" : unreadChat) : undefined,
          tabBarBadgeStyle: { backgroundColor: c.accent, color: c.brandInk, fontWeight: "700" },
          tabBarIcon: ({ color, focused }) => <TabIcon name="chatbubbles" color={color} focused={focused} />,
        }}
      />
      <Tabs.Screen
        name="more"
        options={{
          title: t("tab.more"),
          headerTitle: () => <HeaderTitle title={t("tab.more")} />,
          tabBarIcon: ({ color, focused }) => <TabIcon name="grid" color={color} focused={focused} />,
        }}
      />
    </Tabs>
  );
}
