import { FlatList, RefreshControl, View } from "react-native";
import { Stack, useRouter } from "expo-router";
import { api } from "@/lib/api";
import { useMe } from "@/lib/auth";
import { useApi } from "@/lib/query";
import { useT } from "@/lib/i18n";
import { space, useColors } from "@/lib/theme";
import { AttendanceRing, Card, EmptyState, ErrorState, Page, SkeletonList, Text } from "@/components";
import { bunkVerdict } from "../home/AttendanceRiskCard";

export default function CoursesScreen() {
  const router = useRouter();
  const c = useColors();
  const t = useT();
  const me = useMe();
  const q = useApi(api.courses.mine);
  return (
    <Page>
      <Stack.Screen options={{ title: t("h.courses") }} />
      {q.isPending ? (
        <SkeletonList rows={5} />
      ) : q.isError && !q.data ? (
        <ErrorState error={q.error} onRetry={() => void q.refetch()} />
      ) : (
        <FlatList
          data={q.data}
          keyExtractor={(x) => x.offeringId}
          contentContainerStyle={{ padding: space.lg, gap: space.md }}
          refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} tintColor={c.brand} />}
          ListEmptyComponent={<EmptyState icon="book-outline" title="No courses yet" body={me.isFaculty ? "Offerings you teach will show up here once the department assigns them." : "Your enrolled courses appear here once the semester's registration is done."} />}
          renderItem={({ item }) => {
            const v = item.attendance ? bunkVerdict(item.attendance) : null;
            return (
              <Card onPress={() => router.push(`/courses/${item.offeringId}`)} accessibilityLabel={`${item.course.code} ${item.course.name}`}>
                <View style={{ flexDirection: "row", gap: space.md, alignItems: "center" }}>
                  {item.attendance ? <AttendanceRing pct={item.attendance.pct} minPct={item.attendance.minPct} status={item.attendance.status} /> : null}
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text variant="small" weight="700" color={c.brandText}>
                      {item.course.code} · {item.course.credits} credits
                    </Text>
                    <Text weight="600" numberOfLines={2}>
                      {item.course.name}
                    </Text>
                    <Text variant="small" muted numberOfLines={1}>
                      {me.isFaculty ? `${item.section.label} · ${item.studentCount} students` : item.faculty.map((f) => f.name).join(", ") || "Faculty TBA"}
                    </Text>
                    {v ? (
                      <Text variant="small" weight="600" color={v.tone === "danger" ? c.danger : v.tone === "warning" ? c.warning : v.tone === "success" ? c.success : c.muted}>
                        {v.text}
                      </Text>
                    ) : null}
                  </View>
                </View>
              </Card>
            );
          }}
        />
      )}
    </Page>
  );
}
