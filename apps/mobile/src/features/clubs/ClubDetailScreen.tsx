import { View } from "react-native";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { api } from "@/lib/api";
import { useApi } from "@/lib/query";
import { openUrl } from "@/lib/files";
import { formatDateTime, titleCase } from "@/lib/format";
import { space } from "@/lib/theme";
import { Avatar, Card, EmptyState, ErrorState, ListRow, MarkdownText, Pill, Screen, SectionHeader, SkeletonList, Text } from "@/components";
import { EventCard } from "../events/EventsScreen";

export default function ClubDetailScreen() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const router = useRouter();
  const q = useApi(api.clubs.get, { slug });
  if (q.isPending) return <SkeletonList rows={4} />;
  if (q.isError && !q.data) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;
  const club = q.data!;
  const openForms = club.forms.filter((f) => f.isOpen);
  return (
    <>
      <Stack.Screen options={{ title: club.name }} />
      <Screen refreshing={q.isRefetching} onRefresh={() => void q.refetch()}>
        <View style={{ flexDirection: "row", gap: space.md, alignItems: "center" }}>
          <Avatar name={club.name} url={club.logoUrl} size={64} />
          <View style={{ flex: 1, gap: 4 }}>
            <Text variant="h2">{club.name}</Text>
            {club.tagline ? <Text muted>{club.tagline}</Text> : null}
            <View style={{ flexDirection: "row", gap: 6 }}>
              <Pill label={`${club.memberCount} members`} />
              {club.myRole ? <Pill label={`You: ${titleCase(club.myRole)}`} tone="brand" /> : null}
            </View>
          </View>
        </View>
        {openForms.length ? (
          <>
            <SectionHeader title="Recruiting now" />
            <Card padded={false}>
              {openForms.map((f, i) => (
                <ListRow
                  key={f.id}
                  icon="clipboard-outline"
                  title={f.title}
                  subtitle={f.myResponse ? `Applied · ${titleCase(f.myResponse.status)}` : `Closes ${formatDateTime(f.closesAt)}`}
                  right={f.myResponse ? <Pill label="Applied" tone="success" /> : <Pill label="Apply" tone="accent" solid />}
                  divider={i < openForms.length - 1}
                  onPress={() => router.push(`/forms/${f.id}`)}
                />
              ))}
            </Card>
          </>
        ) : null}
        {club.description ? (
          <Card>
            <MarkdownText>{club.description}</MarkdownText>
          </Card>
        ) : null}
        <SectionHeader title="Core team" />
        <Card padded={false}>
          {club.facultyAdvisor ? <ListRow left={<Avatar name={club.facultyAdvisor.name} url={club.facultyAdvisor.avatarUrl} size={36} />} title={club.facultyAdvisor.name} subtitle="Faculty advisor" /> : null}
          {club.core.length === 0 && !club.facultyAdvisor ? <ListRow title="Not listed yet" divider={false} /> : null}
          {club.core.map((m, i) => (
            <ListRow key={m.user.id} left={<Avatar name={m.user.name} url={m.user.avatarUrl} size={36} />} title={m.user.name} subtitle={m.title ?? titleCase(m.role)} divider={i < club.core.length - 1} />
          ))}
        </Card>
        <SectionHeader title="Upcoming events" />
        {club.upcomingEvents.length === 0 ? (
          <EmptyState icon="calendar-outline" title="Nothing scheduled" body="Follow this page for the club's next session." />
        ) : (
          club.upcomingEvents.map((e) => <EventCard key={e.id} e={e} onPress={() => router.push(`/events/${e.id}`)} />)
        )}
        {Object.keys(club.links).length ? (
          <>
            <SectionHeader title="Links" />
            <Card padded={false}>
              {Object.entries(club.links).map(([k, url], i, arr) => (
                <ListRow key={k} icon="link-outline" title={titleCase(k)} subtitle={url} divider={i < arr.length - 1} onPress={() => void openUrl(url)} />
              ))}
            </Card>
          </>
        ) : null}
      </Screen>
    </>
  );
}
