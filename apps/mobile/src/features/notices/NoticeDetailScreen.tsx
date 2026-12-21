import { alert } from "@/lib/dialog";
import { useEffect } from "react";
import { View } from "react-native";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { api, errorMessage } from "@/lib/api";
import { invalidate, useApi, useApiMutation } from "@/lib/query";
import { formatDateTime, titleCase } from "@/lib/format";
import { openFile, openUrl } from "@/lib/files";
import { radius, space, useColors } from "@/lib/theme";
import { Avatar, Card, ErrorState, Icon, ListRow, MarkdownText, Pill, Screen, SkeletonList, Text } from "@/components";
import { Pressable } from "react-native";

export default function NoticeDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const c = useColors();
  const q = useApi(api.notices.get, { id });
  const markRead = useApiMutation(api.notices.markRead, { onSuccess: () => void invalidate(api.notices.list, api.dashboard.get) });
  useEffect(() => {
    if (q.data && !q.data.read) markRead.mutate({ id });
  }, [q.data?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (q.isPending) return <SkeletonList rows={3} />;
  if (q.isError && !q.data) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;
  const n = q.data!;
  return (
    <>
      <Stack.Screen options={{ title: titleCase(n.category) }} />
      <Screen refreshing={q.isRefetching} onRefresh={() => void q.refetch()}>
        {n.withdrawnAt ? (
          <View style={{ backgroundColor: c.dangerSoft, padding: space.md, borderRadius: radius.control }}>
            <Text weight="600" color={c.danger}>
              This notice was withdrawn on {formatDateTime(n.withdrawnAt)}.
            </Text>
          </View>
        ) : null}
        <Text variant="h2" accessibilityRole="header">
          {n.title}
        </Text>
        <View style={{ flexDirection: "row", gap: space.md, alignItems: "center" }}>
          <Avatar name={n.author.name} url={n.author.avatarUrl} size={36} />
          <View style={{ flex: 1 }}>
            <Text weight="600">{n.issuer.label}</Text>
            <Text variant="small" muted>
              {n.author.name} · {formatDateTime(n.publishedAt)}
            </Text>
          </View>
        </View>
        {n.signed ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Verified, signed by ${n.issuer.label}. Open verification details.`}
            onPress={() => router.push(`/verify?kind=notice&id=${n.id}`)}
            style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: space.sm, padding: space.md, minHeight: 48, borderRadius: radius.control, backgroundColor: c.successSoft, opacity: pressed ? 0.8 : 1 })}
          >
            <Icon name="shield-checkmark" size={20} color={c.success} />
            <Text weight="600" color={c.success} style={{ flex: 1 }}>
              Verified · signed by {n.issuer.label}
            </Text>
            <Icon name="chevron-forward" size={16} color={c.success} />
          </Pressable>
        ) : null}
        <Card>
          <MarkdownText onLink={(u) => void openUrl(u)}>{n.body}</MarkdownText>
        </Card>
        {n.attachments.length ? (
          <Card padded={false}>
            {n.attachments.map((a, i) => (
              <ListRow key={a.fileId} icon="attach" title={a.name} divider={i < n.attachments.length - 1} onPress={() => void openFile(a.fileId).catch((e) => alert("Couldn't open file", errorMessage(e)))} />
            ))}
          </Card>
        ) : null}
        <View style={{ flexDirection: "row", gap: 6, flexWrap: "wrap" }}>
          {n.audiences.map((a) => (
            <Pill key={`${a.scopeType}${a.scopeId ?? a.scopeKey}`} label={a.label} />
          ))}
        </View>
        {n.expiresAt ? (
          <Text variant="small" muted>
            Valid until {formatDateTime(n.expiresAt)}
          </Text>
        ) : null}
      </Screen>
    </>
  );
}
