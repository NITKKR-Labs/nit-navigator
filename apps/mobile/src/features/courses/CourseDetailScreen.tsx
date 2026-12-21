import { alert } from "@/lib/dialog";
import { useState } from "react";
import { View } from "react-native";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import type { MaterialView, OfferingDetail } from "@nav/contracts";
import { formatClock } from "@nav/core";
import { api, client, errorMessage } from "@/lib/api";
import { invalidate, useApi, useApiMutation } from "@/lib/query";
import { formatDate, formatDateTime, titleCase, today } from "@/lib/format";
import { openFile, openUrl } from "@/lib/files";
import { haptic } from "@/lib/haptics";
import { pickDocument, uploadLocalFile } from "@/lib/upload";
import { radius, space, useColors } from "@/lib/theme";
import {
  AttendanceRing,
  Avatar,
  Button,
  Card,
  Chips,
  EmptyState,
  ErrorState,
  Field,
  IconButton,
  InlineError,
  ListRow,
  OptionPicker,
  Pill,
  Screen,
  SectionHeader,
  Sheet,
  SkeletonList,
  Stat,
  StatRow,
  Text,
} from "@/components";
import { BunkCalculator } from "./BunkCalculator";
import { bunkVerdict } from "../home/AttendanceRiskCard";

type Tab = "overview" | "attendance" | "assessments" | "materials" | "grade";
const DOW = ["", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export default function CourseDetailScreen() {
  const { id, tab: initialTab } = useLocalSearchParams<{ id: string; tab?: Tab }>();
  const [tab, setTab] = useState<Tab>(initialTab ?? "overview");
  const c = useColors();
  const q = useApi(api.offerings.get, { id });
  const title = q.data ? q.data.course.code : "Course";
  return (
    <>
      <Stack.Screen options={{ title }} />
      {q.isPending ? (
        <SkeletonList rows={4} />
      ) : q.isError && !q.data ? (
        <ErrorState error={q.error} onRetry={() => void q.refetch()} />
      ) : (
        <Screen
          refreshing={q.isRefetching}
          onRefresh={() => void q.refetch()}
          padded={false}
          stickyHeaderIndices={[1]}
          contentStyle={{ gap: 0 }}
        >
          <Header o={q.data!} />
          <View style={{ backgroundColor: c.bg }}>
          <Chips<Tab>
            options={[
              { value: "overview", label: "Overview" },
              { value: "attendance", label: "Attendance" },
              { value: "assessments", label: "Assessments", count: q.data!.assessments.length },
              { value: "materials", label: "Materials", count: q.data!.materials.length },
              ...(q.data!.canManage ? [] : [{ value: "grade" as Tab, label: "Grade" }]),
            ]}
            value={tab}
            onChange={setTab}
          />
          </View>
          <View style={{ padding: space.lg, gap: space.md }}>
            {tab === "overview" ? <Overview o={q.data!} onAttendance={() => setTab("attendance")} /> : null}
            {tab === "attendance" ? (q.data!.canManage ? <FacultyAttendance o={q.data!} /> : <StudentAttendance o={q.data!} />) : null}
            {tab === "assessments" ? <Assessments o={q.data!} /> : null}
            {tab === "materials" ? <Materials o={q.data!} /> : null}
            {tab === "grade" ? <Grade o={q.data!} /> : null}
          </View>
        </Screen>
      )}
    </>
  );
}

function Header({ o }: { o: OfferingDetail }) {
  const c = useColors();
  return (
    <View style={{ padding: space.lg, paddingBottom: space.sm, gap: 4, backgroundColor: c.bg }}>
      <Text variant="small" weight="700" color={c.brandText}>
        {o.course.code} · {o.course.credits} credits{o.course.ltp ? ` · L-T-P ${o.course.ltp}` : ""}
      </Text>
      <Text variant="h2">{o.course.name}</Text>
      <Text variant="small" muted>
        Semester {o.semester} · {o.academicYear} {titleCase(o.term)} · {o.section.label}
      </Text>
    </View>
  );
}

function Overview({ o, onAttendance }: { o: OfferingDetail; onAttendance: () => void }) {
  const c = useColors();
  const router = useRouter();
  return (
    <>
      {o.attendance ? (
        <Card onPress={onAttendance}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: space.md }}>
            <AttendanceRing pct={o.attendance.pct} minPct={o.attendance.minPct} status={o.attendance.status} />
            <View style={{ flex: 1 }}>
              <Text weight="600">Attendance</Text>
              <Text variant="small" muted>
                {bunkVerdict(o.attendance).text}
              </Text>
            </View>
          </View>
        </Card>
      ) : null}
      {o.course.description ? (
        <Card>
          <Text muted>{o.course.description}</Text>
        </Card>
      ) : null}
      <SectionHeader title="Faculty" />
      <Card padded={false}>
        {o.faculty.length === 0 ? (
          <ListRow title="Not assigned yet" divider={false} />
        ) : (
          o.faculty.map((f, i) => <ListRow key={f.id} left={<Avatar name={f.name} url={f.avatarUrl} size={36} />} title={f.name} subtitle={f.subtitle} divider={i < o.faculty.length - 1} onPress={() => router.push(`/faculty?q=${encodeURIComponent(f.name)}`)} />)
        )}
      </Card>
      <SectionHeader title="Weekly slots" />
      <Card padded={false}>
        {o.slots.length === 0 ? (
          <ListRow title="No slots published" divider={false} />
        ) : (
          o.slots
            .slice()
            .sort((a, b) => a.dayOfWeek - b.dayOfWeek || a.startTime.localeCompare(b.startTime))
            .map((s, i, arr) => (
              <ListRow
                key={s.id}
                icon={s.kind === "lab" ? "flask-outline" : "time-outline"}
                iconColor={s.kind === "lab" ? c.success : undefined}
                title={`${DOW[s.dayOfWeek]} · ${formatClock(s.startTime)} – ${formatClock(s.endTime)}`}
                subtitle={`${titleCase(s.kind)}${s.room ? ` · ${s.room.code}` : ""}`}
                divider={i < arr.length - 1}
              />
            ))
        )}
      </Card>
    </>
  );
}

function StudentAttendance({ o }: { o: OfferingDetail }) {
  const c = useColors();
  const q = useApi(api.attendance.offeringHistory, { id: o.offeringId });
  if (q.isPending) return <SkeletonList rows={3} />;
  if (q.isError && !q.data) return <ErrorState error={q.error} onRetry={() => void q.refetch()} compact />;
  const { stats, history } = q.data!;
  const v = bunkVerdict(stats);
  return (
    <>
      <Card>
        <View style={{ flexDirection: "row", alignItems: "center", gap: space.lg }}>
          <AttendanceRing pct={stats.pct} minPct={stats.minPct} status={stats.status} size={88} stroke={8} />
          <View style={{ flex: 1, gap: 4 }}>
            <Text weight="700" color={v.tone === "danger" ? c.danger : v.tone === "warning" ? c.warning : v.tone === "success" ? c.success : c.muted}>
              {v.text}
            </Text>
            <StatRow>
              <Stat label="Attended" value={String(stats.attended)} />
              <Stat label="Held" value={String(stats.held)} />
              <Stat label="Minimum" value={`${stats.minPct}%`} />
            </StatRow>
          </View>
        </View>
      </Card>
      <BunkCalculator stats={stats} />
      <SectionHeader title="History" />
      <Card padded={false}>
        {history.length === 0 ? (
          <EmptyState icon="calendar-outline" title="No classes marked yet" body="Each class appears here once your teacher takes attendance." />
        ) : (
          history
            .slice()
            .sort((a, b) => (b.date + b.startTime).localeCompare(a.date + a.startTime))
            .map((h, i, arr) => (
              <ListRow
                key={`${h.date}-${h.startTime}`}
                title={formatDate(h.date)}
                subtitle={formatClock(h.startTime)}
                right={<Pill label={titleCase(h.status)} tone={h.status === "absent" ? "danger" : h.status === "excused" ? "neutral" : "success"} />}
                divider={i < arr.length - 1}
              />
            ))
        )}
      </Card>
    </>
  );
}

function FacultyAttendance({ o }: { o: OfferingDetail }) {
  const router = useRouter();
  const q = useApi(api.attendance.sessions, { id: o.offeringId });
  return (
    <>
      <Button
        title="Take attendance now"
        icon="checkbox-outline"
        onPress={() => {
          const now = new Date();
          const hh = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hour12: false }).format(now);
          router.push({ pathname: "/attendance/take", params: { offeringId: o.offeringId, date: today(), startTime: `${hh}:00`, title: `${o.course.code} · ${o.section.label}` } });
        }}
      />
      <SectionHeader title="Past sessions" />
      {q.isPending ? (
        <SkeletonList rows={3} />
      ) : q.isError && !q.data ? (
        <ErrorState error={q.error} onRetry={() => void q.refetch()} compact />
      ) : (
        <Card padded={false}>
          {q.data!.length === 0 ? (
            <EmptyState icon="people-outline" title="No sessions yet" body="Open today's class from Home to take attendance." />
          ) : (
            q.data!.map((s, i, arr) => (
              <ListRow
                key={s.id}
                title={`${formatDate(s.date)} · ${formatClock(s.startTime)}`}
                subtitle={`${s.present} of ${s.total} present`}
                divider={i < arr.length - 1}
                onPress={() => router.push({ pathname: "/attendance/take", params: { offeringId: o.offeringId, date: s.date, startTime: s.startTime, title: `${o.course.code} · ${o.section.label}` } })}
              />
            ))
          )}
        </Card>
      )}
    </>
  );
}

function Assessments({ o }: { o: OfferingDetail }) {
  const c = useColors();
  if (o.assessments.length === 0) return <EmptyState icon="create-outline" title="No assessments yet" body="Quizzes, assignments and exams appear here when your teacher adds them." />;
  return (
    <Card padded={false}>
      {o.assessments.map((a, i) => {
        const marks = a.myMarks;
        const right = marks ? (
          marks.absent ? (
            <Pill label="Absent" tone="danger" />
          ) : marks.marks != null ? (
            <Text weight="700" color={c.brandText}>
              {marks.marks}/{a.maxMarks}
            </Text>
          ) : (
            <Pill label="Pending" />
          )
        ) : a.stats ? (
          <Text variant="small" muted>
            avg {a.stats.avg?.toFixed(1) ?? "–"}
          </Text>
        ) : undefined;
        return (
          <ListRow
            key={a.id}
            icon={a.kind === "assignment" ? "document-text-outline" : a.kind === "lab" ? "flask-outline" : "ribbon-outline"}
            title={a.name}
            subtitle={[titleCase(a.kind), `max ${a.maxMarks}`, a.weightPct != null ? `${a.weightPct}%` : null, a.dueAt ? `due ${formatDateTime(a.dueAt)}` : null, marks?.remarks].filter(Boolean).join(" · ")}
            right={right}
            divider={i < o.assessments.length - 1}
            onPress={a.attachment ? () => void openFile(a.attachment!.fileId).catch((e) => alert("Couldn't open file", errorMessage(e))) : undefined}
          />
        );
      })}
    </Card>
  );
}

function Materials({ o }: { o: OfferingDetail }) {
  const c = useColors();
  const [filter, setFilter] = useState<"all" | "official" | "crowd">("all");
  const [adding, setAdding] = useState(false);
  const q = useApi(api.courses.materials, { id: o.course.id }, { initialData: o.materials });
  const list = (q.data ?? []).filter((m) => (filter === "all" ? true : filter === "official" ? m.isOfficial : !m.isOfficial)).sort((a, b) => Number(b.isOfficial) - Number(a.isOfficial) || b.score - a.score);
  return (
    <>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <Chips
          padded={false}
          options={[
            { value: "all", label: "All" },
            { value: "official", label: "Official" },
            { value: "crowd", label: "From students" },
          ]}
          value={filter}
          onChange={setFilter}
        />
      </View>
      <Button title="Share notes or a PYQ" icon="cloud-upload-outline" variant="secondary" onPress={() => setAdding(true)} />
      {list.length === 0 ? (
        <EmptyState icon="folder-open-outline" title="Nothing here yet" body="Be the first to share class notes or past papers for this course." />
      ) : (
        <Card padded={false}>
          {list.map((m, i) => (
            <MaterialRow key={m.id} m={m} courseId={o.course.id} divider={i < list.length - 1} />
          ))}
        </Card>
      )}
      <AddMaterialSheet visible={adding} onClose={() => setAdding(false)} courseId={o.course.id} offeringId={o.offeringId} />
      {q.isError ? <InlineError error={q.error} /> : null}
      <Text variant="small" muted center style={{ color: c.muted }}>
        Student uploads are moderated. Report anything that breaks the rules.
      </Text>
    </>
  );
}

function MaterialRow({ m, courseId, divider }: { m: MaterialView; courseId: string; divider: boolean }) {
  const c = useColors();
  const [score, setScore] = useState({ score: m.score, myVote: m.myVote });
  const vote = useApiMutation(api.courses.voteMaterial, {
    onSuccess: (r) => {
      setScore(r);
      void invalidate(api.courses.materials);
    },
    onError: (e) => alert("Vote failed", e.message),
  });
  const cast = (v: 1 | -1) => {
    const value = score.myVote === v ? 0 : v;
    haptic.tap();
    setScore((s) => ({ score: s.score - s.myVote + value, myVote: value }));
    vote.mutate({ id: m.id, value });
  };
  const open = () => {
    if (m.file) void openFile(m.file.id).catch((e) => alert("Couldn't open file", errorMessage(e)));
    else if (m.url) void openUrl(m.url);
  };
  return (
    <ListRow
      icon={m.kind === "pyq" ? "albums-outline" : m.kind === "slides" ? "easel-outline" : m.url && !m.file ? "link-outline" : "document-outline"}
      iconColor={m.isOfficial ? c.brandText : c.muted}
      title={m.title}
      subtitle={[m.isOfficial ? "Official" : m.uploadedBy.name, titleCase(m.kind), m.year ? String(m.year) : null].filter(Boolean).join(" · ")}
      divider={divider}
      chevron={false}
      onPress={open}
      right={
        m.isOfficial ? undefined : (
          <View style={{ flexDirection: "row", alignItems: "center" }}>
            <IconButton icon={score.myVote === 1 ? "arrow-up-circle" : "arrow-up-circle-outline"} label="Upvote" color={score.myVote === 1 ? c.success : c.muted} onPress={() => cast(1)} />
            <Text weight="700" style={{ minWidth: 20, textAlign: "center" }}>
              {score.score}
            </Text>
            <IconButton icon={score.myVote === -1 ? "arrow-down-circle" : "arrow-down-circle-outline"} label="Downvote" color={score.myVote === -1 ? c.danger : c.muted} onPress={() => cast(-1)} />
          </View>
        )
      }
    />
  );
}

const KINDS = ["note", "pyq", "slides", "lab", "reference"] as const;

function AddMaterialSheet({ visible, onClose, courseId, offeringId }: { visible: boolean; onClose: () => void; courseId: string; offeringId: string }) {
  const [kind, setKind] = useState<(typeof KINDS)[number]>("note");
  const [title, setTitle] = useState("");
  const [year, setYear] = useState("");
  const [url, setUrl] = useState("");
  const [file, setFile] = useState<{ uri: string; name: string; mime: string; size?: number | null } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      const uploaded = file ? await uploadLocalFile(file, { purpose: "note", visibility: "private" }) : null;
      await client.call(api.courses.addMaterial, {
        id: courseId,
        offeringId,
        kind,
        title: title.trim(),
        fileId: uploaded?.id ?? null,
        url: !uploaded && url.trim() ? url.trim() : null,
        year: year ? Number(year) : null,
      });
      haptic.success();
      await invalidate(api.courses.materials, api.offerings.get);
      setTitle("");
      setFile(null);
      setUrl("");
      setYear("");
      onClose();
    } catch (e) {
      haptic.error();
      setError(e);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Sheet visible={visible} onClose={onClose} title="Share material">
      <OptionPicker options={[...KINDS].map((k) => titleCase(k === "pyq" ? "PYQ" : k))} value={titleCase(kind === "pyq" ? "PYQ" : kind)} onChange={(v) => setKind((KINDS.find((k) => titleCase(k === "pyq" ? "PYQ" : k) === v) ?? "note") as (typeof KINDS)[number])} />
      <Field label="Title" required placeholder="e.g. Unit 3 handwritten notes" value={title} onChangeText={setTitle} maxLength={160} />
      {kind === "pyq" ? <Field label="Year" placeholder="2025" keyboardType="number-pad" value={year} onChangeText={setYear} maxLength={4} /> : null}
      <Button title={file ? file.name : "Choose a file (PDF, image…)"} icon="attach" variant="secondary" onPress={() => void pickDocument(["application/pdf", "image/*", "*/*"]).then((f) => f && setFile(f))} />
      {!file ? <Field label="…or a link" placeholder="https://" autoCapitalize="none" keyboardType="url" value={url} onChangeText={setUrl} /> : null}
      <InlineError error={error} />
      <Button title="Upload" loading={busy} disabled={!title.trim() || (!file && !url.trim())} onPress={() => void submit()} />
    </Sheet>
  );
}

function Grade({ o }: { o: OfferingDetail }) {
  const c = useColors();
  if (!o.myGrade) return <EmptyState icon="hourglass-outline" title="Grade not published yet" body="Your final grade shows here as soon as the department publishes it." />;
  return (
    <Card>
      <View style={{ alignItems: "center", gap: space.sm, paddingVertical: space.lg }}>
        <View style={{ width: 96, height: 96, borderRadius: radius.card, backgroundColor: c.brandSoft, alignItems: "center", justifyContent: "center" }}>
          <Text variant="title" color={c.brandText} style={{ fontSize: 40, lineHeight: 46 }}>
            {o.myGrade.grade}
          </Text>
        </View>
        <Text muted>{o.myGrade.gradePoints} grade points × {o.course.credits} credits</Text>
      </View>
    </Card>
  );
}
