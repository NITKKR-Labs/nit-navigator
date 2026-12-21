import { createDb } from "@nav/db";
import { env } from "@nav/server";
import { handlers } from "./handlers";
import { claim, complete, fail, reclaimStale, tickSchedules, type Schedule } from "./queue";

const e = env();
const { db, client } = createDb(e.DATABASE_URL, { max: 8 });
const CONCURRENCY = Number(process.env.WORKER_CONCURRENCY ?? 4);
const POLL_MS = 5_000;

const SCHEDULES: Schedule[] = [
  { kind: "reminders.classes", everyMinutes: 5 },
  { kind: "reminders.events", everyMinutes: 15 },
  { kind: "listings.expire", everyMinutes: 60 },
  { kind: "channels.sync", atIst: "03:10" },
  { kind: "reminders.drives", atIst: "09:00" },
  { kind: "cleanup", atIst: "03:30" },
];

let running = 0;
let stopping = false;
let wake: (() => void) | null = null;

async function drain() {
  while (!stopping) {
    const free = CONCURRENCY - running;
    if (free <= 0) return;
    const jobs = await claim(db, free);
    if (!jobs.length) return;
    for (const job of jobs) {
      running++;
      const handler = handlers[job.kind];
      const started = Date.now();
      (async () => {
        try {
          if (!handler) throw new Error(`No handler for job kind "${job.kind}"`);
          await handler(db, job.payload);
          await complete(db, job.id);
          if (process.env.WORKER_VERBOSE) console.log(`✓ ${job.kind} #${job.id} ${Date.now() - started}ms`);
        } catch (err) {
          console.error(`✗ ${job.kind} #${job.id} (attempt ${job.attempts}/${job.max_attempts}):`, err instanceof Error ? err.message : err);
          await fail(db, job, err).catch(() => {});
        } finally {
          running--;
          wake?.();
        }
      })();
    }
  }
}

async function loop() {
  while (!stopping) {
    try {
      await drain();
    } catch (err) {
      console.error("worker loop error:", err);
    }
    await new Promise<void>((resolve) => {
      wake = resolve;
      setTimeout(resolve, POLL_MS);
    });
    wake = null;
  }
}

async function main() {
  // Wake immediately when the API enqueues something.
  const sub = await client.listen("nav_jobs", () => wake?.());
  await reclaimStale(db);
  const scheduler = setInterval(() => {
    tickSchedules(db, SCHEDULES).catch((err) => console.error("scheduler:", err));
    reclaimStale(db).catch(() => {});
  }, 60_000);
  await tickSchedules(db, SCHEDULES);
  console.log(`▲ Navigator worker running (concurrency ${CONCURRENCY})`);

  const shutdown = async () => {
    if (stopping) return;
    stopping = true;
    clearInterval(scheduler);
    wake?.();
    const deadline = Date.now() + 15_000;
    while (running > 0 && Date.now() < deadline) await new Promise((r) => setTimeout(r, 200));
    await sub.unlisten();
    await client.end({ timeout: 5 });
    process.exit(0);
  };
  process.on("SIGINT", () => void shutdown());
  process.on("SIGTERM", () => void shutdown());
  await loop();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
