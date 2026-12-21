import { View } from "react-native";
import { useRouter } from "expo-router";
import type { ClassView, Dashboard, DeadlineView } from "@nav/contracts";
import { campusInstant } from "@nav/core";
import { api } from "@/lib/api";
import { useMe } from "@/lib/auth";
import { useApi } from "@/lib/query";
import { formatClock, formatDay, timeUntil, titleCase } from "@/lib/format";
import { radius, space, useColors } from "@/lib/theme";
import { useT } from "@/lib/i18n";
import {
  Card,
  ClassRow,
  Countdown,
  Dot,
  EmptyState,
  ErrorState,
  Icon,
  ListRow,
  Pill,
  Screen,
  SectionHeader,
  Skeleton,
  SkeletonList,
  Text,
  useNow,
  type IconName,
} from "@/components";
import { AttendanceRiskCard } from "./AttendanceRiskCard";
import { MealsCard } from "./MealsCard";
import { firstName } from "@nav/core";

export default function HomeScreen() {
  const q = useApi(api.dashboard.get);
  const me = useMe();
  if (q.isPending) return <HomeSkeleton />;
  if (q.isError && !q.data) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;
  const d = q.data!;
  return (
    <Screen refreshing={q.isRefetching} onRefresh={() => void q.refetch()}>
      <Greeting d={d} name={me.name} />
      <NowNext d={d} />
      <QuickActions isFaculty={me.isFaculty} />
      {me.isFaculty && d.teaching.length ? <Teaching classes={d.teaching} /> : null}
      <TodayList d={d} />
      {d.attendance?.atRisk.length ? <AtRisk d={d} /> : null}
      {d.notices.length ? <Notices d={d} /> : null}
      {d.deadlines.length || d.events.length ? <Deadlines d={d} /> : null}
      {d.meals.length ? <MealsCard meals={d.meals} /> : null}
    </Screen>
  );
}

function Greeting({ d, name }: { d: Dashboard; name: string }) {
  return (
    <View style={{ gap: 2 }}>
      <Text variant="small" muted>
        {formatDay(d.date)}
      </Text>
      <Text variant="title" accessibilityRole="header">
        {d.greeting || `Hello, ${firstName(name)}`}
      </Text>
    </View>
  );
}

function classStart(cls: ClassView) {
  return campusInstant(cls.date, cls.startTime);
}
function classEnd(cls: ClassView) {
  return campusInstant(cls.date, cls.endTime);
}

/** The hero: the class happening now (time left) or the next one (starts in). */
function NowNext({ d }: { d: Dashboard }) {
  const c = useColors();
  const router = useRouter();
  const now = useNow(15_000);
  // Recompute locally so the card flips from "next" to "now" without a refetch.
  const live = d.today.filter((x) => x.status !== "cancelled");
  const current = live.find((x) => classStart(x).getTime() <= now && classEnd(x).getTime() > now) ?? null;
  const next = live.find((x) => classStart(x).getTime() > now) ?? (current ? null : d.next);
  const cls = current ?? next;
  if (!cls) {
    return (
      <Card tone="brand" accessibilityLabel="No more classes today">
        <View style={{ flexDirection: "row", alignItems: "center", gap: space.md }}>
          <Icon name="sunny-outline" size={28} color="#FFFFFF" />
          <View style={{ flex: 1 }}>
            <Text variant="h3" color="#FFFFFF">
              No more classes today
            </Text>
            <Text variant="small" color="#FFFFFFCC">
              Check tomorrow's timetable or catch up on notices.
            </Text>
          </View>
        </View>
      </Card>
    );
  }
  const isNow = cls === current;
  return (
    <Card tone="brand" onPress={() => router.push(`/courses/${cls.offeringId}`)} accessibilityLabel={`${isNow ? "Now" : "Next"}: ${cls.course.name}`}>
      <View style={{ gap: space.sm }}>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: isNow ? c.accent : "#FFFFFF26", paddingHorizontal: 10, paddingVertical: 3, borderRadius: radius.pill }}>
            {isNow ? <Dot color={c.brandInk} size={6} /> : null}
            <Text variant="small" weight="700" color={isNow ? c.brandInk : "#FFFFFF"}>
              {isNow ? "Now" : "Next"}
            </Text>
          </View>
          <Text variant="small" color="#FFFFFFCC">
            {formatClock(cls.startTime)} – {formatClock(cls.endTime)}
          </Text>
        </View>
        <Text variant="h2" color="#FFFFFF" numberOfLines={2}>
          {cls.course.name}
        </Text>
        <View style={{ flexDirection: "row", alignItems: "center", gap: space.md, flexWrap: "wrap" }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
            <Icon name="location" size={14} color={cls.status === "room_changed" ? c.accent : "#FFFFFFCC"} />
            <Text weight="600" color={cls.status === "room_changed" ? c.accent : "#FFFFFF"}>
              {cls.room ? `${cls.room.code}, ${cls.room.building}` : "Room TBA"}
            </Text>
          </View>
          <Text variant="small" color="#FFFFFFCC">
            {cls.course.code} · {titleCase(cls.kind)}
          </Text>
        </View>
        {cls.status === "room_changed" ? (
          <Text variant="small" weight="600" color={c.accent}>
            Room changed today{cls.note ? `: ${cls.note}` : ""}
          </Text>
        ) : null}
        <View style={{ height: 1, backgroundColor: "#FFFFFF26", marginVertical: 2 }} />
        <View style={{ flexDirection: "row", alignItems: "baseline", gap: 6 }}>
          <Text variant="small" color="#FFFFFFCC">
            {isNow ? "Ends in" : "Starts in"}
          </Text>
          <Countdown target={isNow ? classEnd(cls) : classStart(cls)} color="#FFFFFF" variant="h3" weight="700" doneLabel={isNow ? "ending" : "starting"} />
        </View>
      </View>
    </Card>
  );
}

function QuickActions({ isFaculty }: { isFaculty: boolean }) {
  const router = useRouter();
  const c = useColors();
  const actions: { icon: IconName; label: string; go: () => void }[] = [
    { icon: "qr-code-outline", label: "Scan QR", go: () => router.push("/scan") },
    { icon: "shield-checkmark-outline", label: "Verify notice", go: () => router.push("/scan") },
    { icon: "sparkles-outline", label: "Ask AI", go: () => router.push("/assistant") },
    isFaculty
      ? { icon: "radio-button-on-outline", label: "My status", go: () => router.push("/faculty/status") }
      : { icon: "document-text-outline", label: "Request doc", go: () => router.push("/requests") },
  ];
  return (
    <View style={{ flexDirection: "row", gap: space.sm }}>
      {actions.map((a) => (
        <Card key={a.label} onPress={a.go} padded={false} style={{ flex: 1 }} accessibilityLabel={a.label}>
          <View style={{ alignItems: "center", paddingVertical: space.md, gap: 6, minHeight: 72, justifyContent: "center" }}>
            <Icon name={a.icon} size={22} color={c.brandText} />
            <Text variant="small" weight="600" center numberOfLines={1} style={{ fontSize: 12 }}>
              {a.label}
            </Text>
          </View>
        </Card>
      ))}
    </View>
  );
}

function Teaching({ classes }: { classes: ClassView[] }) {
  const router = useRouter();
  const c = useColors();
  return (
    <View>
      <SectionHeader title="Teaching today" />
      <Card padded={false}>
        {classes.map((cls, i) => (
          <View key={cls.key} style={{ borderBottomWidth: i < classes.length - 1 ? 1 : 0, borderBottomColor: c.border }}>
            <ClassRow cls={cls} showFaculty={false} onPress={() => router.push(`/courses/${cls.offeringId}`)} />
            {cls.status !== "cancelled" ? (
              <View style={{ paddingHorizontal: space.lg, paddingBottom: space.md, flexDirection: "row", gap: space.sm }}>
                <Pill label={cls.attendanceSessionId ? "Attendance taken" : "Not taken yet"} tone={cls.attendanceSessionId ? "success" : "accent"} icon={cls.attendanceSessionId ? "checkmark" : "time-outline"} />
                <View style={{ flex: 1 }} />
                <ListActionButton
                  label={cls.attendanceSessionId ? "Edit attendance" : "Take attendance"}
                  onPress={() =>
                    router.push({
                      pathname: "/attendance/take",
                      params: { offeringId: cls.offeringId, date: cls.date, startTime: cls.startTime, slotId: cls.slotId ?? "", title: `${cls.course.code} · ${cls.section}` },
                    })
                  }
                />
              </View>
            ) : null}
          </View>
        ))}
      </Card>
    </View>
  );
}

function ListActionButton({ label, onPress }: { label: string; onPress: () => void }) {
  const c = useColors();
  return (
    <Card onPress={onPress} padded={false} tone="brand" style={{ borderRadius: radius.control }} accessibilityLabel={label}>
      <View style={{ paddingHorizontal: 14, minHeight: 36, justifyContent: "center", flexDirection: "row", alignItems: "center", gap: 6 }}>
        <Icon name="checkbox-outline" size={16} color={c.onBrand} />
        <Text variant="small" weight="700" color={c.onBrand}>
          {label}
        </Text>
      </View>
    </Card>
  );
}

function TodayList({ d }: { d: Dashboard }) {
  const router = useRouter();
  const c = useColors();
  const t = useT();
  return (
    <View>
      <SectionHeader title={t("h.today")} action="Timetable" onAction={() => router.push("/timetable")} />
      {d.today.length === 0 ? (
        <Card>
          <EmptyState icon="cafe-outline" title="No classes today" body="Enjoy the day. Your timetable shows the rest of the week." />
        </Card>
      ) : (
        <Card padded={false}>
          {d.today.map((cls, i) => (
            <View key={cls.key} style={{ borderBottomWidth: i < d.today.length - 1 ? 1 : 0, borderBottomColor: c.border }}>
              <ClassRow cls={cls} onPress={() => router.push(`/courses/${cls.offeringId}`)} />
            </View>
          ))}
        </Card>
      )}
    </View>
  );
}

function AtRisk({ d }: { d: Dashboard }) {
  const router = useRouter();
  return (
    <View>
      <SectionHeader title="Attendance watch" action="All courses" onAction={() => router.push("/attendance")} />
      <View style={{ gap: space.sm }}>
        {d.attendance!.atRisk.map((r) => (
          <AttendanceRiskCard key={r.offeringId} code={r.code} name={r.name} stats={r.stats} onPress={() => router.push(`/courses/${r.offeringId}?tab=attendance`)} />
        ))}
      </View>
    </View>
  );
}

function Notices({ d }: { d: Dashboard }) {
  const router = useRouter();
  const c = useColors();
  const unread = d.notices.filter((n) => !n.read);
  const list = unread.length ? unread : d.notices;
  return (
    <View>
      <SectionHeader title={unread.length ? `Unread notices · ${unread.length}` : "Latest notices"} action="All notices" onAction={() => router.push("/notices")} />
      <Card padded={false}>
        {list.slice(0, 4).map((n, i, arr) => (
          <ListRow
            key={n.id}
            title={n.title}
            subtitle={`${n.issuer.label} · ${titleCase(n.category)}`}
            left={<View style={{ width: 10, alignItems: "center" }}>{n.read ? null : <Dot />}</View>}
            right={n.signed ? <Icon name="shield-checkmark" size={16} color={c.success} /> : undefined}
            divider={i < arr.length - 1}
            onPress={() => router.push(`/notices/${n.id}`)}
          />
        ))}
      </Card>
    </View>
  );
}

const deadlineIcon: Record<DeadlineView["kind"], IconName> = {
  assignment: "create-outline",
  drive: "briefcase-outline",
  event: "calendar-outline",
  form: "clipboard-outline",
  request: "document-text-outline",
};

function Deadlines({ d }: { d: Dashboard }) {
  const router = useRouter();
  const go = (x: DeadlineView) => {
    if (x.kind === "drive") router.push(`/placement/${x.id}`);
    else if (x.kind === "event") router.push(`/events/${x.id}`);
    else if (x.kind === "form") router.push(`/forms/${x.id}`);
    else if (x.kind === "request") router.push(`/requests/${x.id}`);
    else if (x.kind === "assignment") router.push(`/courses/${x.id}?tab=assessments`);
    else router.push("/courses");
  };
  const items = [
    ...d.deadlines,
    ...d.events
      .filter((e) => !d.deadlines.some((x) => x.kind === "event" && x.id === e.id))
      .map<DeadlineView>((e) => ({ kind: "event", id: e.id, title: e.title, subtitle: e.venue ?? e.club?.name ?? null, dueAt: e.startsAt })),
  ].sort((a, b) => a.dueAt.localeCompare(b.dueAt));
  return (
    <View>
      <SectionHeader title="Coming up" />
      <Card padded={false}>
        {items.slice(0, 6).map((x, i, arr) => {
          const soon = new Date(x.dueAt).getTime() - Date.now() < 48 * 3600 * 1000;
          return (
            <ListRow
              key={`${x.kind}-${x.id}`}
              icon={deadlineIcon[x.kind]}
              title={x.title}
              subtitle={[titleCase(x.kind), x.subtitle].filter(Boolean).join(" · ")}
              right={<Pill label={timeUntil(x.dueAt)} tone={soon ? "accent" : "neutral"} />}
              divider={i < arr.length - 1}
              onPress={() => go(x)}
            />
          );
        })}
      </Card>
    </View>
  );
}

function HomeSkeleton() {
  return (
    <Screen>
      <Skeleton width="30%" height={12} />
      <Skeleton width="65%" height={28} />
      <Skeleton height={170} r={radius.card} />
      <View style={{ flexDirection: "row", gap: space.sm }}>
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} height={72} r={radius.card} style={{ flex: 1 }} />
        ))}
      </View>
      <SkeletonList rows={3} />
    </Screen>
  );
}
