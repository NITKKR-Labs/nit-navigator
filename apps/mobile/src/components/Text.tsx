import { Text as RNText, type TextProps } from "react-native";
import { type, useColors } from "@/lib/theme";

type Variant = keyof typeof type;
type Props = TextProps & { variant?: Variant; color?: string; muted?: boolean; weight?: "400" | "500" | "600" | "700"; center?: boolean };

/** Themed text on the 28/22/17/15/13 scale. */
export function Text({ variant = "body", color, muted, weight, center, style, ...rest }: Props) {
  const c = useColors();
  return (
    <RNText
      {...rest}
      style={[
        type[variant],
        { color: color ?? (muted ? c.muted : c.text) },
        weight ? { fontWeight: weight } : null,
        center ? { textAlign: "center" } : null,
        style,
      ]}
    />
  );
}
