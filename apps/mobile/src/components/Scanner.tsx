import { useEffect, useRef, useState } from "react";
import { Platform, StyleSheet, View } from "react-native";
import { CameraView, useCameraPermissions } from "expo-camera";
import { radius, space, useColors } from "@/lib/theme";
import { Text } from "./Text";
import { Button } from "./Button";
import { Field } from "./Field";

/**
 * Full-bleed QR scanner. Calls `onScan` once per distinct code (debounced) while `paused` is false.
 * Falls back to a paste field when the camera is unavailable (web without camera, denied permission).
 */
export function Scanner({ onScan, paused, hint }: { onScan: (data: string) => void; paused?: boolean; hint?: string }) {
  const c = useColors();
  const [permission, requestPermission] = useCameraPermissions();
  const last = useRef<{ data: string; at: number } | null>(null);
  const [manual, setManual] = useState("");

  useEffect(() => {
    if (permission && !permission.granted && permission.canAskAgain) void requestPermission();
  }, [permission, requestPermission]);

  const handle = (data: string) => {
    if (paused) return;
    const now = Date.now();
    if (last.current && last.current.data === data && now - last.current.at < 3000) return;
    last.current = { data, at: now };
    onScan(data);
  };

  const manualEntry = (
    <View style={{ gap: space.sm, width: "100%" }}>
      <Field placeholder="Or paste a code / verify link" value={manual} onChangeText={setManual} autoCapitalize="none" autoCorrect={false} />
      <Button title="Use this code" variant="secondary" disabled={!manual.trim()} onPress={() => handle(manual.trim())} />
    </View>
  );

  if (!permission) {
    return <View style={{ flex: 1, backgroundColor: "#000" }} />;
  }

  if (!permission.granted) {
    return (
      <View style={{ flex: 1, padding: space.xl, justifyContent: "center", alignItems: "center", gap: space.md, backgroundColor: c.bg }}>
        <Text variant="h3" center>
          Camera access needed
        </Text>
        <Text muted center>
          Navigator uses the camera only to read classroom, event and verification QR codes.
        </Text>
        {permission.canAskAgain ? <Button title="Allow camera" icon="camera" onPress={() => void requestPermission()} /> : <Text muted center>Turn on camera access for Navigator in your phone's Settings.</Text>}
        {manualEntry}
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: "#000" }}>
      <CameraView
        style={StyleSheet.absoluteFill}
        facing="back"
        barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
        onBarcodeScanned={paused ? undefined : (r) => handle(r.data)}
      />
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, { alignItems: "center", justifyContent: "center" }]}>
        <View style={{ width: 240, height: 240, borderRadius: radius.card + 6, borderWidth: 3, borderColor: c.accent }} />
        <Text color="#FFFFFF" weight="600" center style={{ marginTop: space.lg, paddingHorizontal: space.xl, textShadowColor: "#000", textShadowRadius: 6 }}>
          {hint ?? "Point at a Navigator QR code"}
        </Text>
      </View>
      {Platform.OS === "web" ? (
        <View style={{ position: "absolute", left: space.lg, right: space.lg, bottom: space.xl, backgroundColor: c.surface, padding: space.md, borderRadius: radius.card }}>{manualEntry}</View>
      ) : null}
    </View>
  );
}
