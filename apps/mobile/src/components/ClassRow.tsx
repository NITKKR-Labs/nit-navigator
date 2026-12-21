import { Pressable, View } from "react-native";
import type { ClassView } from "@nav/contracts";
import { formatClock } from "@nav/core";
import { radius, space, useColors } from "@/lib/theme";
import { haptic } from "@/lib/haptics";
import { titleCase } from "@/lib/format";
import { Text } from "./Text";
import { Pill } from "./Pill";
import { Icon } from "./Icon";

const statusLabel: Record<ClassView["status"], string | null> = {
  scheduled: null,
  cancelled: "Cancelled",
  rescheduled: "Rescheduled",
  room_changed: "Room changed",
  extra: "Extra class",
};

/** One class in a day list: time rail, course, room, faculty, status. */
export function ClassRow({ cls, onPress, right, showFaculty = true }: { cls: ClassView; onPress?: () => void; right?: React.ReactNode; showFaculty?: boolean }) {
  const c = useColors();
  const cancelled = cls.status === "cancelled";
  const roomChanged = cls.status === "room_changed";
  const label = statusLabel[cls.status];
  const room = cls.room ? `${cls.room.code} · ${cls.room.building}` : "Room TBA";
  const content = (
    <View style={{ flexDirection: "row", gap: space.md, paddingVertical: space.md, paddingHorizontal: space.lg, minHeight: 64 }}>
      <View style={{ width: 64 }}>
        <Text variant="small" weight="700" style={cancelled ? { textDecorationLine: "line-through", color: c.muted } : undefined}>
          {formatClock(cls.startTime)}
        </Text>
        <Text variant="small" muted>
          {formatClock(cls.endTime)}
        </Text>
      </View>
      <View style={{ width: 3, borderRadius: 2, backgroundColor: cancelled ? c.border : roomChanged ? c.accent : cls.kind === "lab" ? c.success : c.brand }} />
      <View style={{ flex: 1, gap: 3 }}>
        <Text weight="600" numberOfLines={2} style={cancelled ? { textDecorationLine: "line-through", color: c.muted } : undefined}>
          {cls.course.code} · {cls.course.name}
        </Text>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
          <View
            style={
              roomChanged
                ? { flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: c.accentSoft, paddingHorizontal: 6, borderRadius: radius.control - 4 }
                : { flexDirection: "row", alignItems: "center", gap: 4 }
            }
          >
            <Icon name="location-outline" size={13} color={roomChanged ? c.accentText : c.muted} />
            <Text variant="small" color={roomChanged ? c.accentText : c.muted} weight={roomChanged ? "600" : "400"}>
              {room}
            </Text>
          </View>
          <Text variant="small" muted>
            {titleCase(cls.kind)}
          </Text>
        </View>
        {showFaculty && cls.faculty.length ? (
          <Text variant="small" muted numberOfLines={1}>
            {cls.faculty.map((f) => f.name).join(", ")}
          </Text>
        ) : null}
        {label || cls.myAttendance ? (
          <View style={{ flexDirection: "row", gap: 6, marginTop: 2, flexWrap: "wrap" }}>
            {label ? <Pill label={label} tone={cancelled ? "danger" : roomChanged ? "accent" : "brand"} /> : null}
            {cls.myAttendance ? (
              <Pill
                label={titleCase(cls.myAttendance)}
                tone={cls.myAttendance === "absent" ? "danger" : cls.myAttendance === "excused" ? "neutral" : "success"}
                icon={cls.myAttendance === "absent" ? "close" : "checkmark"}
              />
            ) : null}
          </View>
        ) : null}
        {cls.note ? (
          <Text variant="small" muted numberOfLines={2}>
            {cls.note}
          </Text>
        ) : null}
      </View>
      {right}
    </View>
  );
  if (!onPress) return content;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${cls.course.name}, ${formatClock(cls.startTime)} to ${formatClock(cls.endTime)}, ${room}${label ? `, ${label}` : ""}`}
      onPress={() => {
        haptic.tap();
        onPress();
      }}
      style={({ pressed }) => ({ backgroundColor: pressed ? c.bg : "transparent" })}
    >
      {content}
    </Pressable>
  );
}
