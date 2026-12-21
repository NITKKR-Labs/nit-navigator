import { useState } from "react";
import { FlatList, RefreshControl, View } from "react-native";
import { Stack, useRouter } from "expo-router";
import type { DriveView } from "@nav/contracts";
import { api } from "@/lib/api";
import { useApi } from "@/lib/query";
import { useT } from "@/lib/i18n";
import { formatInr, timeUntil, titleCase } from "@/lib/format";
import { space, useColors } from "@/lib/theme";
import { Avatar, Card, Chips, EmptyState, ErrorState, Page, Pill, SkeletonList, Text } from "@/components";

type Filter = "open" | "eligible" | "all";

export function ctcLabel(d: Pick<DriveView, "ctcLpa" | "stipendMonthly">) {
  const parts = [];
  if (d.ctcLpa != null) parts.push(`${d.ctcLpa} LPA`);
  if (d.stipendMonthly != null) parts.push(`${formatInr(d.stipendMonthly)}/mo`);
  return parts.join(" · ") || "Pay not disclosed";
}

export function EligibilityPill({ d }: { d: DriveView }) {
  if (!d.eligibility) return null;
  return d.eligibility.eligible ? <Pill label="Eligible" tone="success" icon="checkmark" /> : <Pill label="Not eligible" tone="danger" icon="close" />;
}

export default function DrivesScreen() {
  const t = useT();
  const c = useColors();
  const router = useRouter();
  const [filter, setFilter] = useState<Filter | "apps" | "exp" | "stats">("open");
  const q = useApi(api.placement.drives, { status: filter === "open" ? "open" : undefined, eligibleOnly: filter === "eligible" ? true : undefined });
  const pick = (v: typeof filter) => {
    if (v === "apps") return router.push("/placement/applications");
    if (v === "exp") return router.push("/placement/experiences");
    if (v === "stats") return router.push("/placement/stats");
    setFilter(v);
  };
  return (
    <Page>
      <Stack.Screen options={{ title: t("h.placement") }} />
      <Chips
        options={[
          { value: "open", label: "Open drives" },
          { value: "eligible", label: "Eligible for me" },
          { value: "all", label: "All" },
          { value: "apps", label: "My applications" },
          { value: "exp", label: "Experiences" },
          { value: "stats", label: "Stats" },
        ]}
        value={filter}
        onChange={pick}
      />
      {q.isPending ? (
        <SkeletonList rows={4} />
      ) : q.isError && !q.data ? (
        <ErrorState error={q.error} onRetry={() => void q.refetch()} />
      ) : (
        <FlatList
          data={q.data}
          keyExtractor={(d) => d.id}
          contentContainerStyle={{ padding: space.lg, paddingTop: space.sm, gap: space.md }}
          refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} tintColor={c.brand} />}
          ListEmptyComponent={<EmptyState icon="briefcase-outline" title="No drives here" body="The placement cell posts new drives here. You'll get a notification when one opens for you." />}
          renderItem={({ item: d }) => (
            <Card onPress={() => router.push(`/placement/${d.id}`)} accessibilityLabel={`${d.company.name}, ${d.title}`}>
              <View style={{ flexDirection: "row", gap: space.md }}>
                <Avatar name={d.company.name} url={d.company.logoUrl} size={44} />
                <View style={{ flex: 1, gap: 4 }}>
                  <Text weight="700">{d.company.name}</Text>
                  <Text variant="small" muted numberOfLines={1}>
                    {d.title} · {titleCase(d.kind === "fte" ? "Full-time" : d.kind === "intern_ppo" ? "Intern + PPO" : "Internship")}
                  </Text>
                  <Text variant="small" weight="600" color={c.brandText}>
                    {ctcLabel(d)}
                  </Text>
                  <View style={{ flexDirection: "row", gap: 6, flexWrap: "wrap" }}>
                    <EligibilityPill d={d} />
                    {d.myApplication ? <Pill label={titleCase(d.myApplication.status)} tone="brand" /> : null}
                    {d.status === "open" ? <Pill label={`Apply ${timeUntil(d.applyBy)}`} tone="accent" /> : <Pill label={titleCase(d.status)} />}
                  </View>
                </View>
              </View>
            </Card>
          )}
        />
      )}
    </Page>
  );
}
