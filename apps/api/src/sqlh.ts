import { sql, type SQL } from "@nav/db";
import { badRequest } from "./http";

/** `(v1, v2, …)` for use with `in`. Never call with an empty list; use `inOrFalse`. */
export function inList(values: readonly (string | number)[]): SQL {
  return sql`(${sql.join(
    values.map((v) => sql`${v}`),
    sql`, `,
  )})`;
}

/** `col in (…)`, or `false` for an empty list. */
export function inOrFalse(col: SQL, values: readonly (string | number)[]): SQL {
  return values.length ? sql`${col} in ${inList(values)}` : sql`false`;
}

/** Keyset cursor over (timestamp, id), encoded opaque for clients. */
export function encodeCursor(at: Date | string, id: string | number): string {
  return Buffer.from(`${new Date(at).toISOString()}|${id}`).toString("base64url");
}

export function decodeCursor(cursor: string | undefined): { at: string; id: string } | null {
  if (!cursor) return null;
  const raw = Buffer.from(cursor, "base64url").toString("utf8");
  const [at, id] = raw.split("|");
  if (!at || !id || Number.isNaN(Date.parse(at))) throw badRequest("Invalid cursor");
  return { at, id };
}

/** Escape LIKE wildcards in user search input. */
export function likeTerm(q: string): string {
  return `%${q.replace(/[\\%_]/g, (m) => `\\${m}`)}%`;
}

/** Bind a JS array as ONE Postgres array parameter (plain `${arr}` would expand to a list). */
export function pgArr(values: readonly unknown[]): SQL {
  return sql`${sql.param(values)}`;
}
