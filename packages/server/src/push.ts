import { env } from "./env";

export type PushMessage = {
  to: string;
  title: string;
  body: string;
  data?: Record<string, unknown>;
  sound?: "default" | null;
  priority?: "default" | "high";
  channelId?: string;
};

export type PushResult = { sent: number; invalidTokens: string[]; errors: string[] };

const EXPO_PUSH_URL = "https://exp.host/--/api/v2/push/send";

export function isExpoToken(token: string): boolean {
  return /^Expo(nent)?PushToken\[.+\]$/.test(token);
}

/** Sends through Expo's push service in chunks of 100. Returns tokens Expo says are no longer valid. */
export async function sendPush(messages: PushMessage[]): Promise<PushResult> {
  const valid = messages.filter((m) => isExpoToken(m.to));
  const result: PushResult = { sent: 0, invalidTokens: [], errors: [] };
  for (let i = 0; i < valid.length; i += 100) {
    const chunk = valid.slice(i, i + 100);
    try {
      const res = await fetch(EXPO_PUSH_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
          ...(env().EXPO_ACCESS_TOKEN ? { Authorization: `Bearer ${env().EXPO_ACCESS_TOKEN}` } : {}),
        },
        body: JSON.stringify(chunk.map((m) => ({ sound: "default", priority: "high", channelId: "default", ...m }))),
        signal: AbortSignal.timeout(20_000),
      });
      if (!res.ok) {
        result.errors.push(`Expo push HTTP ${res.status}`);
        continue;
      }
      const json = (await res.json()) as { data?: { status: string; details?: { error?: string } }[] };
      (json.data ?? []).forEach((ticket, idx) => {
        if (ticket.status === "ok") result.sent++;
        else if (ticket.details?.error === "DeviceNotRegistered") result.invalidTokens.push((chunk[idx] as PushMessage).to);
        else result.errors.push(ticket.details?.error ?? "unknown");
      });
    } catch (err) {
      result.errors.push(err instanceof Error ? err.message : String(err));
    }
  }
  return result;
}
