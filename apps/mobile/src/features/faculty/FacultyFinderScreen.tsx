import { useEffect, useState } from "react";
import { FlatList, RefreshControl, View } from "react-native";
import { Stack, useLocalSearchParams } from "expo-router";
import * as Linking from "expo-linking";
import type { FacultyView } from "@nav/contracts";
import { formatClock } from "@nav/core";
import { api } from "@/lib/api";
import { useApi } from "@/lib/query";
import { useT } from "@/lib/i18n";
import { timeAgo } from "@/lib/format";
import { space, useColors } from "@/lib/theme";
import { Avatar, Card, EmptyState, ErrorState, IconButton, Page, Pill, SearchField, SkeletonList, Text } from "@/components";
import { statusMeta } from "./statusMeta";

export default function FacultyFinderScreen() {
  const t = useT();
  const c = useColors();
  const params = useLocalSearchParams<{ q?: string }>();
  const [search, setSearch] = useState(params.q ?? "");
  const [dq, setDq] = useState(search);
  useEffect(() => {
    const id = setTimeout(() => setDq(search.trim()), 300);
    return () => clearTimeout(id);
  }, [search]);
  const q = useApi(api.faculty.list, { q: dq || undefined }, { refetchInterval: 60_000 });
  return (
    <Page>
      <Stack.Screen options={{ title: t("h.faculty") }} />
      <View style={{ padding: space.lg, paddingBottom: 0 }}>
        <SearchField placeholder="Search by name or department" value={search} onChangeText={setSearch} />
      </View>
      {q.isPending ? (
        <SkeletonList rows={5} />
      ) : q.isError && !q.data ? (
        <ErrorState error={q.error} onRetry={() => void q.refetch()} />
      ) : (
        <FlatList
          data={q.data}
          keyExtractor={(f) => f.user.id}
          contentContainerStyle={{ padding: space.lg, gap: space.md }}
          refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} tintColor={c.brand} />}
          ListEmptyComponent={<EmptyState icon="person-outline" title="No one found" body="Try a shorter name or the department code, like CSE." />}
          renderItem={({ item }) => <FacultyCard f={item} />}
        />
      )}
    </Page>
  );
}

function FacultyCard({ f }: { f: FacultyView }) {
  const c = useColors();
  const meta = f.teachingNow ? { label: "Teaching now", tone: "brand" as const } : statusMeta[f.status];
  return (
    <Card>
      <View style={{ flexDirection: "row", gap: space.md }}>
        <Avatar name={f.user.name} url={f.user.avatarUrl} size={48} />
        <View style={{ flex: 1, gap: 4 }}>
          <Text weight="700">{f.user.name}</Text>
          <Text variant="small" muted>
            {f.user.subtitle ?? f.department?.code ?? ""}
            {f.cabin ? ` · Cabin ${f.cabin}` : ""}
          </Text>
          <View style={{ flexDirection: "row", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
            <Pill label={meta.label} tone={meta.tone} solid={meta.tone === "success"} />
            {f.updatedAt && !f.teachingNow ? (
              <Text variant="small" muted>
                {timeAgo(f.updatedAt)}
              </Text>
            ) : null}
          </View>
          {f.teachingNow ? (
            <Text variant="small" color={c.brandText}>
              {f.teachingNow.course}
              {f.teachingNow.room ? ` in ${f.teachingNow.room}` : ""} until {formatClock(f.teachingNow.endTime)}
            </Text>
          ) : null}
          {f.note ? <Text variant="small">{f.note}</Text> : null}
          {f.officeHours ? (
            <Text variant="small" muted>
              Office hours: {f.officeHours}
            </Text>
          ) : null}
        </View>
        <IconButton icon="mail-outline" label={`Email ${f.user.name}`} color={c.brandText} onPress={() => void Linking.openURL(`mailto:${f.user.email}`)} />
      </View>
    </Card>
  );
}
