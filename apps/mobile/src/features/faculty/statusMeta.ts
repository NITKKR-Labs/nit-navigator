import type { FacultyView } from "@nav/contracts";
import type { Tone } from "@/lib/theme";

export const statusMeta: Record<FacultyView["status"], { label: string; tone: Tone }> = {
  in_cabin: { label: "In cabin", tone: "success" },
  in_class: { label: "In class", tone: "brand" },
  in_meeting: { label: "In a meeting", tone: "warning" },
  away: { label: "Away", tone: "neutral" },
  on_leave: { label: "On leave", tone: "danger" },
};
