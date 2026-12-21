import { useColorScheme } from "react-native";

/** Design tokens shared with the admin console. Do not drift from these values. */
export const palette = {
  brand: "#2F4BE0",
  brandInk: "#0B1430",
  accent: "#F5A524",
  success: "#16A34A",
  warning: "#D97706",
  danger: "#DC2626",
} as const;

const light = {
  ...palette,
  bg: "#F6F7FB",
  surface: "#FFFFFF",
  border: "#E4E7F0",
  text: "#0B1430",
  muted: "#5B6478",
  /** Brand used as text/icon on surface; same as brand in light mode. */
  brandText: "#2F4BE0",
  brandSoft: "#E9EDFD",
  accentSoft: "#FEF4E1",
  accentText: "#9A5B00",
  successSoft: "#E6F6EC",
  warningSoft: "#FDF1E2",
  dangerSoft: "#FDECEC",
  skeleton: "#E9ECF3",
  onBrand: "#FFFFFF",
  scrim: "rgba(11,20,48,0.45)",
};

const dark: typeof light = {
  ...palette,
  bg: "#0A0F1E",
  surface: "#121A2E",
  border: "#222B45",
  text: "#E8ECF7",
  muted: "#93A0BD",
  // The cobalt is too dark to read as text on the dark surface; lift it for text and icons only.
  brandText: "#9AABFF",
  brandSoft: "#1A2552",
  accentSoft: "#33270F",
  accentText: "#F5A524",
  successSoft: "#0F2A1B",
  warningSoft: "#2E2210",
  dangerSoft: "#33151A",
  skeleton: "#1B2440",
  onBrand: "#FFFFFF",
  scrim: "rgba(0,0,0,0.6)",
};

export type Colors = typeof light;

export const radius = { card: 14, control: 10, pill: 999 } as const;
export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
export const type = {
  title: { fontSize: 28, lineHeight: 34, fontWeight: "700" as const, letterSpacing: -0.4 },
  h2: { fontSize: 22, lineHeight: 28, fontWeight: "700" as const, letterSpacing: -0.2 },
  h3: { fontSize: 17, lineHeight: 22, fontWeight: "600" as const },
  body: { fontSize: 15, lineHeight: 21, fontWeight: "400" as const },
  small: { fontSize: 13, lineHeight: 18, fontWeight: "400" as const },
};

export function useColors(): Colors {
  return useColorScheme() === "dark" ? dark : light;
}

export function useIsDark(): boolean {
  return useColorScheme() === "dark";
}

export type Tone = "brand" | "accent" | "success" | "warning" | "danger" | "neutral";

export function toneColors(c: Colors, tone: Tone): { fg: string; bg: string } {
  switch (tone) {
    case "brand":
      return { fg: c.brandText, bg: c.brandSoft };
    case "accent":
      return { fg: c.accentText, bg: c.accentSoft };
    case "success":
      return { fg: c.success, bg: c.successSoft };
    case "warning":
      return { fg: c.warning, bg: c.warningSoft };
    case "danger":
      return { fg: c.danger, bg: c.dangerSoft };
    default:
      return { fg: c.muted, bg: c.bg };
  }
}

/** Building category colours for the campus map. */
export const categoryColor: Record<string, string> = {
  academic: "#2F4BE0",
  admin: "#6D28D9",
  hostel: "#0EA5E9",
  food: "#F5A524",
  sports: "#16A34A",
  library: "#B45309",
  medical: "#DC2626",
  other: "#64748B",
};
