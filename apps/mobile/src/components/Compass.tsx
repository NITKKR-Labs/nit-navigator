import Svg, { Circle, G, Path } from "react-native-svg";
import { palette } from "@/lib/theme";

/**
 * The Navigator mark: a rounded tile with a four-point compass rose whose north needle is amber.
 * Original geometry; no third-party logos.
 */
export function CompassMark({ size = 32, tile = true }: { size?: number; tile?: boolean }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 64 64" accessibilityLabel="Navigator">
      {tile ? <Path d="M14 0h36a14 14 0 0 1 14 14v36a14 14 0 0 1-14 14H14A14 14 0 0 1 0 50V14A14 14 0 0 1 14 0z" fill={palette.brand} /> : null}
      <Circle cx={32} cy={32} r={21} fill="none" stroke="#FFFFFF" strokeOpacity={0.28} strokeWidth={2} />
      <G>
        {/* east / west / south needles */}
        <Path d="M32 32 L52 32 L36 36 Z" fill="#FFFFFF" fillOpacity={0.55} />
        <Path d="M32 32 L12 32 L28 28 Z" fill="#FFFFFF" fillOpacity={0.55} />
        <Path d="M32 32 L28 36 L32 52 L36 36 Z" fill="#FFFFFF" />
        {/* north needle */}
        <Path d="M32 32 L36 28 L32 10 L28 28 Z" fill={palette.accent} />
      </G>
      <Circle cx={32} cy={32} r={3} fill={palette.brandInk} stroke="#FFFFFF" strokeWidth={1.5} />
    </Svg>
  );
}
