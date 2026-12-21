import { enqueue, sql, type Db, type JobKind } from "@nav/db";

export type Job = {
  id: number;
  kind: JobKind;
  payload: Record<string, unknown>;
  attempts: number;
  max_attempts: number;
};

/** Claim up to `n` due jobs. SKIP LOCKED lets several workers share the table safely. */
export async function claim(db: Db, n: number): Promise<Job[]> {
  return db.execute<Job>(sql`
    update jobs set status = 'running', locked_at = now(), attempts = attempts + 1
    where id in (
      select id from jobs where status = 'pending' and run_at <= now()
      order by run_at, id limit ${n} for update skip locked)
    returning id, kind, payload, attempts, max_attempts`);
}

export async function complete(db: Db, id: number) {
  await db.execute(sql`update jobs set status = 'done', finished_at = now(), last_error = null where id = ${id}`);
}

/** Retry with exponential backoff (30s, 1m, 2m, 4m…), then give up. */
export async function fail(db: Db, job: Job, err: unknown) {
  const message = (err instanceof Error ? `${err.message}\n${err.stack ?? ""}` : String(err)).slice(0, 4000);
  if (job.attempts >= job.max_attempts) {
    await db.execute(sql`update jobs set status = 'failed', finished_at = now(), last_error = ${message} where id = ${job.id}`);
  } else {
    const delay = 30 * 2 ** (job.attempts - 1);
    await db.execute(sql`
      update jobs set status = 'pending', locked_at = null, last_error = ${message},
        run_at = now() + make_interval(secs => ${delay}) where id = ${job.id}`);
  }
}

/** Jobs left "running" by a crashed worker go back to the queue. */
export async function reclaimStale(db: Db) {
  await db.execute(sql`update jobs set status = 'pending', locked_at = null where status = 'running' and locked_at < now() - interval '10 minutes'`);
}

export type Schedule = { kind: JobKind; everyMinutes?: number; atIst?: string };

/**
 * Enqueue scheduled jobs. The dedupe key is the time slot, so if several workers run,
 * each slot still produces exactly one job.
 */
export async function tickSchedules(db: Db, schedules: Schedule[], now = new Date()) {
  const ist = new Date(now.getTime() + 330 * 60_000);
  const hhmm = ist.toISOString().slice(11, 16);
  const day = ist.toISOString().slice(0, 10);
  for (const s of schedules) {
    let slot: string | null = null;
    if (s.everyMinutes) {
      const minutes = Math.floor(now.getTime() / 60_000);
      if (minutes % s.everyMinutes === 0) slot = String(minutes);
    } else if (s.atIst && s.atIst === hhmm) {
      slot = day;
    }
    if (slot) await enqueue(db, s.kind, {}, { dedupeKey: `${s.kind}:${slot}`, maxAttempts: 2 });
  }
}
