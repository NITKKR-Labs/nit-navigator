import { useMemo, useState } from "react";
import { View } from "react-native";
import { Stack } from "expo-router";
import type { CourseCard, GradesView } from "@nav/contracts";
import { GRADE_SCALE, cgpaFromSemesters, requiredSgpa, weightedGpa } from "@nav/core";
import { api } from "@/lib/api";
import { useApi } from "@/lib/query";
import { useT } from "@/lib/i18n";
import { titleCase } from "@/lib/format";
import { radius, space, useColors } from "@/lib/theme";
import { Card, Chips, EmptyState, ErrorState, Field, ListRow, OptionPicker, Pill, Screen, SectionHeader, SkeletonList, Stat, StatRow, Text } from "@/components";

export default function GradesScreen() {
  const t = useT();
  const q = useApi(api.grades.mine);
  const courses = useApi(api.courses.mine);
  const [tab, setTab] = useState<"record" | "whatif">("record");
  return (
    <>
      <Stack.Screen options={{ title: t("h.grades") }} />
      {q.isPending ? (
        <SkeletonList rows={4} />
      ) : q.isError && !q.data ? (
        <ErrorState error={q.error} onRetry={() => void q.refetch()} />
      ) : (
        <Screen refreshing={q.isRefetching} onRefresh={() => void (q.refetch(), courses.refetch())}>
          <Summary g={q.data!} />
          <Chips
            padded={false}
            options={[
              { value: "record", label: "Semesters" },
              { value: "whatif", label: "What-if calculator" },
            ]}
            value={tab}
            onChange={setTab}
          />
          {tab === "record" ? <Record g={q.data!} /> : <WhatIf g={q.data!} current={courses.data ?? []} />}
        </Screen>
      )}
    </>
  );
}

function Summary({ g }: { g: GradesView }) {
  const c = useColors();
  return (
    <Card>
      <StatRow>
        <Stat label="CGPA" value={g.cgpa?.toFixed(2) ?? "–"} color={c.brandText} />
        <Stat label="Credits earned" value={String(g.creditsEarned)} />
        <Stat label="Active backlogs" value={String(g.activeBacklogs)} color={g.activeBacklogs ? c.danger : undefined} />
      </StatRow>
    </Card>
  );
}

function Record({ g }: { g: GradesView }) {
  const c = useColors();
  if (g.semesters.length === 0) return <EmptyState icon="school-outline" title="No grades yet" body="Your semester results appear here once they're published." />;
  return (
    <>
      {g.semesters
        .slice()
        .sort((a, b) => b.semester - a.semester)
        .map((s) => (
          <View key={`${s.semester}-${s.academicYear}`}>
            <SectionHeader title={`Semester ${s.semester} · ${s.academicYear} ${titleCase(s.term)}`} />
            <Card padded={false}>
              <View style={{ flexDirection: "row", padding: space.lg, gap: space.md, borderBottomWidth: 1, borderBottomColor: c.border }}>
                <Stat label="SGPA" value={s.sgpa?.toFixed(2) ?? "–"} color={c.brandText} />
                <Stat label="Credits" value={String(s.credits)} />
              </View>
              {s.courses.map((co, i) => (
                <ListRow
                  key={co.offeringId}
                  title={co.name}
                  subtitle={`${co.code} · ${co.credits} credits`}
                  right={<Pill label={co.grade} tone={co.gradePoints === 0 ? "danger" : co.gradePoints >= 9 ? "success" : "brand"} />}
                  divider={i < s.courses.length - 1}
                />
              ))}
            </Card>
          </View>
        ))}
    </>
  );
}

function WhatIf({ g, current }: { g: GradesView; current: CourseCard[] }) {
  const c = useColors();
  const scale = Object.keys(g.gradeScale).length ? g.gradeScale : GRADE_SCALE;
  const letters = Object.entries(scale)
    .filter(([k]) => k !== "I" && k !== "AB")
    .sort((a, b) => b[1] - a[1])
    .map(([k]) => k);
  // Courses this semester that don't have a final grade yet.
  const graded = new Set(g.semesters.flatMap((s) => s.courses.map((x) => x.offeringId)));
  const pending = current.filter((x) => !graded.has(x.offeringId));
  const [picks, setPicks] = useState<Record<string, string>>({});
  const [target, setTarget] = useState("");

  const projectedSgpa = useMemo(
    () => weightedGpa(pending.filter((p) => picks[p.offeringId]).map((p) => ({ credits: p.course.credits, gradePoints: scale[picks[p.offeringId]!] ?? 0 }))),
    [pending, picks, scale],
  );
  const pickedCredits = pending.filter((p) => picks[p.offeringId]).reduce((n, p) => n + p.course.credits, 0);
  const pastSemesters = g.semesters.filter((s) => s.sgpa != null).map((s) => ({ credits: s.credits, sgpa: s.sgpa! }));
  const pastCredits = pastSemesters.reduce((n, s) => n + s.credits, 0);
  const currentCgpa = g.cgpa ?? cgpaFromSemesters(pastSemesters) ?? 0;
  const projectedCgpa = projectedSgpa != null ? cgpaFromSemesters([...pastSemesters, { credits: pickedCredits, sgpa: projectedSgpa }]) : null;
  const nextCredits = pending.reduce((n, p) => n + p.course.credits, 0) || 20;
  const targetNum = Number(target);
  const needed = target && targetNum > 0 && targetNum <= 10 ? requiredSgpa({ credits: pastCredits, cgpa: currentCgpa }, nextCredits, targetNum) : undefined;

  return (
    <>
      <Card style={{ gap: space.md }}>
        <Text variant="h3">Projected this semester</Text>
        <StatRow>
          <Stat label="SGPA" value={projectedSgpa?.toFixed(2) ?? "–"} color={c.brandText} />
          <Stat label="CGPA" value={projectedCgpa?.toFixed(2) ?? "–"} color={c.brandText} />
        </StatRow>
        <Text variant="small" muted>
          Pick an expected grade for each course below. Nothing is saved.
        </Text>
      </Card>
      {pending.length === 0 ? (
        <EmptyState icon="checkmark-done-outline" title="No ungraded courses" body="Every course you're enrolled in already has a grade." />
      ) : (
        pending.map((p) => (
          <Card key={p.offeringId} style={{ gap: space.sm }}>
            <Text weight="600">
              {p.course.code} · {p.course.name}
            </Text>
            <Text variant="small" muted>
              {p.course.credits} credits
            </Text>
            <OptionPicker options={letters} value={picks[p.offeringId] ?? ""} onChange={(v) => setPicks((x) => ({ ...x, [p.offeringId]: v as string }))} />
          </Card>
        ))
      )}
      <SectionHeader title="Target CGPA" />
      <Card style={{ gap: space.md }}>
        <Field label="I want my CGPA to be" placeholder="e.g. 8.5" keyboardType="decimal-pad" value={target} onChangeText={setTarget} maxLength={4} />
        {needed !== undefined ? (
          <View style={{ padding: space.md, borderRadius: radius.control, backgroundColor: needed == null ? c.dangerSoft : c.brandSoft }} accessibilityLiveRegion="polite">
            <Text weight="700" color={needed == null ? c.danger : c.brandText}>
              {needed == null ? "Not reachable next semester (would need more than 10)." : needed === 0 ? "You're already there." : `You need an SGPA of ${needed.toFixed(2)} next semester.`}
            </Text>
            <Text variant="small" muted>
              Based on {pastCredits} credits so far and {nextCredits} credits next semester.
            </Text>
          </View>
        ) : null}
      </Card>
    </>
  );
}
