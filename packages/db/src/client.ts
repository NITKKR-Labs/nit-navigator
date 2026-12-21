import postgres from "postgres";
import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { sql } from "drizzle-orm";
import * as schema from "./schema";

export type Schema = typeof schema;
export type Db = PostgresJsDatabase<Schema>;
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
export type DbOrTx = Db | Tx;

export type DbHandle = { db: Db; client: postgres.Sql };

export function createDb(url = process.env.DATABASE_URL, opts: { max?: number } = {}): DbHandle {
  if (!url) throw new Error("DATABASE_URL is not set");
  const client = postgres(url, {
    max: opts.max ?? 10,
    onnotice: () => {},
    // Return numerics/bigints as JS numbers where drizzle's mode says so; dates stay as strings for date columns.
  });
  const db = drizzle(client, { schema, casing: "snake_case" });
  return { db, client };
}

/**
 * Row-level security context. Sensitive tables (marks, grades, attendance records, academic records,
 * requests, issued documents) have FORCE ROW LEVEL SECURITY: a query sees only the rows of
 * `app.user_id`, unless `app.bypass_rls` is on. Bypass is only set after the app-level policy layer
 * has authorised a staff action, so RLS is the safety net under the API's own checks.
 */
export type RlsContext = { userId: string | null; bypass: boolean };

export async function withRls<T>(db: Db, ctx: RlsContext, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.execute(
      sql`select set_config('app.user_id', ${ctx.userId ?? ""}, true), set_config('app.bypass_rls', ${ctx.bypass ? "on" : "off"}, true)`,
    );
    return fn(tx);
  });
}

/** Shorthand for system processes (worker, seed, imports). */
export function asSystem<T>(db: Db, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return withRls(db, { userId: null, bypass: true }, fn);
}
