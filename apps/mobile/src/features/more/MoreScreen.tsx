import { alert } from "@/lib/dialog";
import { View } from "react-native";
import { useRouter, type Href } from "expo-router";
import { ROLE_LABELS } from "@nav/core";
import { useAuth, useMe } from "@/lib/auth";
import { useT, type StringKey } from "@/lib/i18n";
import { space, useColors } from "@/lib/theme";
import { Avatar, Card, ListRow, Screen, SectionHeader, Text, type IconName } from "@/components";

type Item = { key: StringKey | string; label?: string; icon: IconName; href: Href; facultyOnly?: boolean; studentOnly?: boolean };

const ACADEMIC: Item[] = [
  { key: "h.courses", icon: "book-outline", href: "/courses" },
  { key: "h.attendance", icon: "checkmark-done-outline", href: "/attendance", studentOnly: true },
  { key: "h.grades", icon: "ribbon-outline", href: "/grades", studentOnly: true },
  { key: "h.notices", icon: "megaphone-outline", href: "/notices" },
  { key: "h.seating", icon: "grid-outline", href: "/seating", studentOnly: true },
  { key: "status", label: "My availability", icon: "radio-button-on-outline", href: "/faculty/status", facultyOnly: true },
];
const SERVICES: Item[] = [
  { key: "h.assistant", icon: "sparkles-outline", href: "/assistant" },
  { key: "h.requests", icon: "document-text-outline", href: "/requests" },
  { key: "h.grievances", icon: "hand-left-outline", href: "/grievances" },
  { key: "verify", label: "Verify a notice or document", icon: "shield-checkmark-outline", href: "/verify" },
];
const ACCOUNT: Item[] = [
  { key: "h.notifications", icon: "notifications-outline", href: "/notifications" },
  { key: "h.settings", icon: "settings-outline", href: "/settings" },
];

export default function MoreScreen() {
  const me = useMe();
  const { signOut } = useAuth();
  const t = useT();
  const c = useColors();
  const router = useRouter();
  const label = (i: Item) => i.label ?? t(i.key as StringKey);
  const visible = (list: Item[]) => list.filter((i) => (i.facultyOnly ? me.isFaculty : true) && (i.studentOnly ? me.isStudent : true));
  const group = (title: string, list: Item[]) => (
    <View>
      <SectionHeader title={title} />
      <Card padded={false}>
        {visible(list).map((i, idx, arr) => (
          <ListRow key={i.key} icon={i.icon} title={label(i)} divider={idx < arr.length - 1} onPress={() => router.push(i.href)} />
        ))}
      </Card>
    </View>
  );
  const subtitle = [me.rollNo ?? me.employeeId, me.program?.code ?? me.department?.code, me.batch?.name, me.section ? `Sec ${me.section.name}` : null].filter(Boolean).join(" · ");
  const roles = me.roles.filter((r) => r.role !== "student").map((r) => `${ROLE_LABELS[r.role]}${r.scopeLabel ? ` (${r.scopeLabel})` : ""}`);
  return (
    <Screen>
      <Card onPress={() => router.push("/profile")} accessibilityLabel={`${me.name}, edit profile`}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: space.md }}>
          <Avatar name={me.name} url={me.avatarUrl} size={56} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text variant="h3">{me.name}</Text>
            <Text variant="small" muted>
              {subtitle || me.email}
            </Text>
            {roles.length ? (
              <Text variant="small" color={c.brandText} numberOfLines={2}>
                {roles.join(", ")}
              </Text>
            ) : null}
          </View>
        </View>
      </Card>
      {group(me.isFaculty ? "Teaching" : "Academics", ACADEMIC)}
      {group("Services", SERVICES)}
      {group("Account", ACCOUNT)}
      <Card padded={false}>
        <ListRow
          icon="log-out-outline"
          iconColor={c.danger}
          title={t("a.signOut")}
          titleColor={c.danger}
          chevron={false}
          divider={false}
          onPress={() =>
            alert("Sign out?", "Cached timetable and notices on this phone will be cleared.", [
              { text: "Cancel", style: "cancel" },
              { text: "Sign out", style: "destructive", onPress: () => void signOut() },
            ])
          }
        />
      </Card>
      <Text variant="small" muted center>
        Navigator · signed in as {me.email}
      </Text>
    </Screen>
  );
}
