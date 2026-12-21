import QRCode from "react-native-qrcode-svg";
import { View } from "react-native";
import { radius } from "@/lib/theme";

/** Always black-on-white with a quiet zone so scanners read it in dark mode too. */
export function QR({ value, size = 220 }: { value: string; size?: number }) {
  return (
    <View style={{ backgroundColor: "#FFFFFF", padding: 12, borderRadius: radius.card, alignSelf: "center" }} accessibilityLabel="QR code">
      <QRCode value={value || " "} size={size} color="#0B1430" backgroundColor="#FFFFFF" ecl="M" />
    </View>
  );
}
