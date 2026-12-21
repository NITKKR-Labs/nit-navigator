import { useState } from "react";
import { View } from "react-native";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api, client, errorMessage } from "@/lib/api";
import { invalidate } from "@/lib/query";
import { parseScan } from "@/lib/scan";
import { haptic } from "@/lib/haptics";
import { radius, space, useColors } from "@/lib/theme";
import { Button, Icon, IconButton, Scanner, Text, type IconName } from "@/components";

type Result = { tone: "success" | "danger" | "info"; title: string; body?: string };

/**
 * One scanner for everything: classroom attendance, event venue check-in, verification codes.
 * The payload scheme lives in src/lib/scan.ts and the README.
 */
export default function ScanScreen() {
  const router = useRouter();
  const c = useColors();
  const insets = useSafeAreaInsets();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result | null>(null);

  const handle = async (raw: string) => {
    if (busy || result) return;
    setBusy(true);
    haptic.press();
    const target = parseScan(raw);
    try {
      switch (target.kind) {
        case "attendance": {
          const r = await client.call(api.attendance.checkin, { token: target.token });
          haptic.success();
          void invalidate(api.attendance.mine, api.dashboard.get, api.timetable.day);
          setResult({ tone: "success", title: "You're marked present", body: r.course });
          break;
        }
        case "event": {
          const ev = await client.call(api.events.selfCheckin, { id: target.eventId, secret: target.secret });
          haptic.success();
          void invalidate(api.events.get, api.events.list);
          setResult({ tone: "success", title: "Checked in", body: ev.title });
          break;
        }
        case "ticket":
          haptic.error();
          setResult({ tone: "info", title: "This is an event ticket", body: "Tickets are scanned by the event's organisers at the entry. Show it to them instead." });
          break;
        case "verifyNotice":
          router.replace(`/verify?kind=notice&id=${encodeURIComponent(target.id)}`);
          return;
        case "verifyDocument":
          router.replace(`/verify?kind=document&id=${encodeURIComponent(target.token)}`);
          return;
        case "unknown": {
          const r = await client.call(api.verify.resolve, { payload: target.payload.slice(0, 500) });
          if (r.kind === "notice" || r.kind === "document") {
            router.replace(`/verify?kind=${r.kind}&id=${encodeURIComponent(r.id)}`);
            return;
          }
          haptic.error();
          setResult({ tone: "danger", title: "Not a Navigator code", body: "This QR code isn't one Navigator recognises." });
        }
      }
    } catch (e) {
      haptic.error();
      setResult({ tone: "danger", title: "Didn't work", body: errorMessage(e) });
    } finally {
      setBusy(false);
    }
  };

  const icon: IconName = result?.tone === "success" ? "checkmark-circle" : result?.tone === "info" ? "information-circle" : "close-circle";
  const color = result?.tone === "success" ? c.success : result?.tone === "info" ? c.brandText : c.danger;

  return (
    <View style={{ flex: 1, backgroundColor: "#000" }}>
      <Scanner onScan={(d) => void handle(d)} paused={busy || !!result} hint={busy ? "Checking…" : "Classroom, event or verification QR"} />
      <View style={{ position: "absolute", top: insets.top + 4, left: 4 }}>
        <IconButton icon="close" label="Close scanner" color="#FFFFFF" size={28} onPress={() => router.back()} />
      </View>
      {result ? (
        <View style={{ position: "absolute", left: space.lg, right: space.lg, bottom: insets.bottom + space.xl, backgroundColor: c.surface, borderRadius: radius.card, padding: space.lg, gap: space.md }} accessibilityLiveRegion="assertive">
          <View style={{ flexDirection: "row", gap: space.md, alignItems: "center" }}>
            <Icon name={icon} size={36} color={color} />
            <View style={{ flex: 1 }}>
              <Text variant="h3">{result.title}</Text>
              {result.body ? <Text muted>{result.body}</Text> : null}
            </View>
          </View>
          <View style={{ flexDirection: "row", gap: space.sm }}>
            <Button title="Scan another" variant="secondary" style={{ flex: 1 }} onPress={() => setResult(null)} />
            <Button title="Done" style={{ flex: 1 }} onPress={() => router.back()} />
          </View>
        </View>
      ) : null}
    </View>
  );
}
