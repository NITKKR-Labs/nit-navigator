import { alert } from "@/lib/dialog";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { Stack } from "expo-router";
import type { MealView } from "@nav/contracts";
import { api, qk } from "@/lib/api";
import { useMe } from "@/lib/auth";
import { invalidate, queryClient, useApi, useApiMutation } from "@/lib/query";
import { useT } from "@/lib/i18n";
import { formatDay, timeAgo, titleCase, today } from "@/lib/format";
import { haptic } from "@/lib/haptics";
import { space, useColors } from "@/lib/theme";
import { Button, Card, Chips, EmptyState, ErrorState, Field, InlineError, OptionPicker, Pill, Screen, SectionHeader, SkeletonList, Text } from "@/components";

const CATEGORIES = ["electrical", "plumbing", "carpentry", "cleaning", "internet", "mess", "other"] as const;

export default function MessScreen() {
  const t = useT();
  const [tab, setTab] = useState<"today" | "week" | "complaints">("today");
  return (
    <>
      <Stack.Screen options={{ title: t("h.mess") }} />
      <Chips
        options={[
          { value: "today", label: "Today" },
          { value: "week", label: "This week" },
          { value: "complaints", label: "Hostel complaints" },
        ]}
        value={tab}
        onChange={setTab}
      />
      {tab === "complaints" ? <Complaints /> : <Menu days={tab === "today" ? 1 : 7} />}
    </>
  );
}

function Menu({ days }: { days: number }) {
  const me = useMe();
  const input = { hostel: me.hostel ?? undefined, date: today(), days };
  const q = useApi(api.hostel.menu, input);
  if (q.isPending) return <SkeletonList rows={4} />;
  if (q.isError && !q.data) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;
  const byDate = new Map<string, MealView[]>();
  for (const m of q.data!) byDate.set(m.date, [...(byDate.get(m.date) ?? []), m]);
  return (
    <Screen refreshing={q.isRefetching} onRefresh={() => void q.refetch()} contentStyle={{ paddingTop: 0 }}>
      {q.data!.length === 0 ? (
        <EmptyState icon="restaurant-outline" title="Menu not posted" body={me.hostel ? `The ${me.hostel} mess hasn't posted this menu yet.` : "Add your hostel in Profile to see your mess menu."} />
      ) : (
        [...byDate.entries()].map(([date, meals]) => (
          <View key={date} style={{ gap: space.sm }}>
            {days > 1 ? <SectionHeader title={formatDay(date)} /> : null}
            {meals.map((m) => (
              <MealCard key={m.id} m={m} input={input} rateable={date <= today()} />
            ))}
          </View>
        ))
      )}
    </Screen>
  );
}

function MealCard({ m, input, rateable }: { m: MealView; input: object; rateable: boolean }) {
  const c = useColors();
  const rate = useApiMutation(api.hostel.rate, {
    onSuccess: (updated) => {
      haptic.success();
      queryClient.setQueryData<MealView[]>(qk(api.hostel.menu, input), (list) => list?.map((x) => (x.id === updated.id ? updated : x)));
    },
    onError: (e) => alert("Couldn't save rating", e.message),
  });
  const mine = rate.variables?.rating ?? m.myRating ?? 0;
  return (
    <Card style={{ gap: space.sm }}>
      <View style={{ flexDirection: "row", alignItems: "center" }}>
        <Text variant="h3" style={{ flex: 1 }}>
          {titleCase(m.meal)}
        </Text>
        {m.avgRating ? (
          <Text variant="small" muted>
            ★ {m.avgRating.toFixed(1)} ({m.ratingCount})
          </Text>
        ) : null}
      </View>
      <Text muted>{m.items.join(" · ")}</Text>
      {rateable ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 2 }} accessibilityRole="adjustable" accessibilityLabel={`Your rating: ${mine || "none"} of 5`}>
          {[1, 2, 3, 4, 5].map((n) => (
            <Pressable key={n} accessibilityRole="button" accessibilityLabel={`Rate ${n} star${n > 1 ? "s" : ""}`} hitSlop={4} onPress={() => rate.mutate({ id: m.id, rating: n })} style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}>
              <Text style={{ fontSize: 26, lineHeight: 30 }} color={n <= mine ? c.accent : c.border}>
                ★
              </Text>
            </Pressable>
          ))}
          <Text variant="small" muted>
            {mine ? "Your rating" : "Tap to rate"}
          </Text>
        </View>
      ) : null}
    </Card>
  );
}

function Complaints() {
  const me = useMe();
  const c = useColors();
  const q = useApi(api.hostel.myComplaints);
  const [category, setCategory] = useState<(typeof CATEGORIES)[number]>("electrical");
  const [desc, setDesc] = useState("");
  const [room, setRoom] = useState(me.hostelRoom ?? "");
  const file = useApiMutation(api.hostel.fileComplaint, {
    onSuccess: () => {
      haptic.success();
      setDesc("");
      void invalidate(api.hostel.myComplaints);
    },
    onError: () => haptic.error(),
  });
  return (
    <Screen refreshing={q.isRefetching} onRefresh={() => void q.refetch()} contentStyle={{ paddingTop: 0 }}>
      <Card style={{ gap: space.md }}>
        <Text variant="h3">Report a problem</Text>
        <Text variant="small" muted>
          Goes to the {me.hostel ?? "hostel"} warden's office.
        </Text>
        <OptionPicker options={CATEGORIES.map(titleCase)} value={titleCase(category)} onChange={(v) => setCategory(CATEGORIES.find((x) => titleCase(x) === v) ?? "other")} />
        <Field label="Room" value={room} onChangeText={setRoom} maxLength={20} />
        <Field label="What's wrong?" required multiline value={desc} onChangeText={setDesc} maxLength={2000} placeholder="e.g. Fan in room not working since Monday" />
        <InlineError error={file.error} />
        <Button title="Submit complaint" loading={file.isPending} disabled={!desc.trim()} onPress={() => file.mutate({ category, description: desc.trim(), room: room.trim() || undefined, hostel: me.hostel ?? undefined })} />
      </Card>
      <SectionHeader title="My complaints" />
      {q.isPending ? (
        <SkeletonList rows={2} />
      ) : q.isError && !q.data ? (
        <ErrorState error={q.error} onRetry={() => void q.refetch()} compact />
      ) : q.data!.length === 0 ? (
        <EmptyState icon="construct-outline" title="No complaints filed" body="Anything you report shows up here with its status." />
      ) : (
        q.data!.map((x) => (
          <Card key={x.id} style={{ gap: 4 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: space.sm }}>
              <Text weight="700" style={{ flex: 1 }}>
                {titleCase(x.category)} · {x.room}
              </Text>
              <Pill label={titleCase(x.status)} tone={x.status === "resolved" ? "success" : x.status === "in_progress" ? "accent" : "neutral"} />
            </View>
            <Text variant="small">{x.description}</Text>
            <Text variant="small" muted>
              {timeAgo(x.createdAt)}
              {x.assignedTo ? ` · assigned to ${x.assignedTo}` : ""}
            </Text>
            {x.resolutionNote ? (
              <Text variant="small" color={c.success}>
                {x.resolutionNote}
              </Text>
            ) : null}
          </Card>
        ))
      )}
    </Screen>
  );
}
