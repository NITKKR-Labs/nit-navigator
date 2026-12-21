import { useCallback, useEffect, useState } from "react";
import { View, useWindowDimensions } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { QrToken } from "@nav/contracts";
import { api, client, errorMessage } from "@/lib/api";
import { useApi } from "@/lib/query";
import { useTopic } from "@/lib/realtime";
import { attendancePayload } from "@/lib/scan";
import { palette, space } from "@/lib/theme";
import { Countdown, IconButton, QR, Text } from "@/components";

const ROTATE_MS = 15_000;

/** Full-screen rotating attendance QR for the projector or the teacher's phone. */
export default function AttendanceQrScreen() {
  const { sessionId, title } = useLocalSearchParams<{ sessionId: string; title?: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const [qr, setQr] = useState<QrToken | null>(null);
  const [nextAt, setNextAt] = useState(() => new Date(Date.now() + ROTATE_MS));
  const [err, setErr] = useState<string | null>(null);
  const [count, setCount] = useState<number | null>(null);
  const session = useApi(api.attendance.session, { id: sessionId }, { refetchInterval: 20_000 });

  useEffect(() => {
    if (session.data) setCount(session.data.summary.present + session.data.summary.late);
  }, [session.data]);

  const refresh = useCallback(async () => {
    try {
      setQr(await client.call(api.attendance.qr, { id: sessionId }));
      setNextAt(new Date(Date.now() + ROTATE_MS));
      setErr(null);
    } catch (e) {
      setErr(errorMessage(e));
    }
  }, [sessionId]);

  useEffect(() => {
    void refresh();
    const id = setInterval(() => void refresh(), ROTATE_MS);
    return () => clearInterval(id);
  }, [refresh]);

  useTopic(`attendance:${sessionId}`, (ev) => {
    if (ev.type === "attendance.marked") void session.refetch();
  });

  const size = Math.min(width - 64, height * 0.55, 520);
  const total = session.data?.records.length ?? 0;

  return (
    <View style={{ flex: 1, backgroundColor: palette.brandInk, paddingTop: insets.top, paddingBottom: insets.bottom, alignItems: "center" }}>
      <View style={{ alignSelf: "stretch", flexDirection: "row", alignItems: "center", paddingHorizontal: space.sm }}>
        <IconButton icon="close" label="Close QR" color="#FFFFFF" size={28} onPress={() => router.back()} />
        <Text variant="h3" color="#FFFFFF" style={{ flex: 1 }} numberOfLines={1}>
          {title ?? "Attendance"}
        </Text>
      </View>
      <View style={{ flex: 1, justifyContent: "center", alignItems: "center", gap: space.xl }}>
        <Text color="#FFFFFFCC" center>
          Open Navigator → Scan, and point at this code
        </Text>
        {qr ? <QR value={attendancePayload(qr.token)} size={size} /> : <View style={{ width: size + 24, height: size + 24, borderRadius: 14, backgroundColor: "#FFFFFF22" }} />}
        {err ? (
          <Text color={palette.accent} center>
            {err}
          </Text>
        ) : qr ? (
          <View style={{ flexDirection: "row", gap: 6, alignItems: "baseline" }}>
            <Text variant="small" color="#FFFFFF99">
              New code in
            </Text>
            <Countdown target={nextAt} color="#FFFFFF" variant="small" doneLabel="…" />
          </View>
        ) : null}
        <View style={{ alignItems: "center" }} accessibilityLiveRegion="polite">
          <Text variant="title" color={palette.accent} style={{ fontSize: 48, lineHeight: 54 }}>
            {count ?? "–"}
            <Text variant="h2" color="#FFFFFF99">
              {total ? ` / ${total}` : ""}
            </Text>
          </Text>
          <Text color="#FFFFFFCC">checked in</Text>
        </View>
      </View>
    </View>
  );
}
