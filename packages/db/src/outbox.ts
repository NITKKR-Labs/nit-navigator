import { sql } from "drizzle-orm";
import type { DbOrTx } from "./client";
import { jobs } from "./schema";

export const REALTIME_CHANNEL = "nav_events";

/** Max NOTIFY payload is 8000 bytes; keep a margin for the envelope. */
const MAX_NOTIFY_BYTES = 7000;

export type RealtimeEnvelope = {
  topic: string;
  type: string;
  data: unknown;
};

/**
 * Publish a realtime event. Postgres delivers NOTIFY only when the surrounding transaction
 * commits, so subscribers never see events for writes that rolled back.
 * Topics: `user:<id>`, `channel:<id>`, `notices`, `event:<id>`, `drive:<id>`.
 */
export async function publish(db: DbOrTx, topic: string, type: string, data: unknown): Promise<void> {
  let payload = JSON.stringify({ topic, type, data } satisfies RealtimeEnvelope);
  if (Buffer.byteLength(payload, "utf8") > MAX_NOTIFY_BYTES) {
    // Too big to inline: tell clients to refetch instead.
    payload = JSON.stringify({ topic, type, data: { truncated: true } } satisfies RealtimeEnvelope);
  }
  await db.execute(sql`select pg_notify(${REALTIME_CHANNEL}, ${payload})`);
}

export type JobKind =
  | "notify.users" // fan out an in-app notification + push to a list of users
  | "notify.audience" // resolve a notice audience, then notify.users
  | "document.issue" // render + sign a PDF for an approved request
  | "ai.index" // chunk + embed an ai_source
  | "push.send" // deliver queued Expo push messages
  | "reminders.events"
  | "reminders.drives"
  | "reminders.classes"
  | "listings.expire"
  | "records.recompute" // recompute CGPA/backlogs for a student
  | "channels.sync" // rebuild derived community channels and memberships
  | "cleanup"; // nightly housekeeping

export type EnqueueOptions = { runAt?: Date; dedupeKey?: string; maxAttempts?: number };

/** Enqueue background work inside the caller's transaction (transactional outbox). */
export async function enqueue(
  db: DbOrTx,
  kind: JobKind,
  payload: Record<string, unknown> = {},
  opts: EnqueueOptions = {},
): Promise<void> {
  await db
    .insert(jobs)
    .values({
      kind,
      payload,
      runAt: opts.runAt ?? new Date(),
      dedupeKey: opts.dedupeKey ?? null,
      maxAttempts: opts.maxAttempts ?? 5,
    })
    .onConflictDoNothing();
  // Wake the worker immediately instead of waiting for its poll interval.
  await db.execute(sql`select pg_notify('nav_jobs', ${kind})`);
}
