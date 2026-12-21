import { useEffect, useState } from "react";
import { durationShort } from "@/lib/format";
import { Text } from "./Text";

/** Re-renders every `intervalMs` and returns the current time. */
export function useNow(intervalMs = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}

/** "2h 14m" until `target`; shows `doneLabel` once passed. */
export function Countdown({ target, doneLabel = "now", prefix = "", color, variant = "body", weight = "600" }: { target: Date | string; doneLabel?: string; prefix?: string; color?: string; variant?: "title" | "h2" | "h3" | "body" | "small"; weight?: "400" | "500" | "600" | "700" }) {
  const now = useNow(1000);
  const t = typeof target === "string" ? new Date(target).getTime() : target.getTime();
  const secs = Math.floor((t - now) / 1000);
  return (
    <Text variant={variant} weight={weight} color={color} accessibilityLiveRegion="polite">
      {secs <= 0 ? doneLabel : `${prefix}${durationShort(secs)}`}
    </Text>
  );
}
