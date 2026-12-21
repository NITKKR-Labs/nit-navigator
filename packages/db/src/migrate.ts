import { config } from "dotenv";
import { fileURLToPath } from "node:url";
import path from "node:path";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";

config({ path: path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../.env"), quiet: true });

/**
 * Applies migrations as the schema owner (DATABASE_ADMIN_URL), then makes sure the
 * application role from DATABASE_URL exists with data-only privileges. Because the app role
 * does not own the tables, row-level security always applies to it.
 */
export async function runMigrations(
  adminUrl = process.env.DATABASE_ADMIN_URL ?? process.env.DATABASE_URL,
  appUrl = process.env.DATABASE_URL,
) {
  if (!adminUrl) throw new Error("DATABASE_ADMIN_URL (or DATABASE_URL) is not set");
  const client = postgres(adminUrl, { max: 1, onnotice: () => {} });
  try {
    await client.unsafe(`
      create extension if not exists citext;
      create extension if not exists pg_trgm;
      create extension if not exists vector;
    `);
    const migrationsFolder = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../migrations");
    await migrate(drizzle(client), { migrationsFolder });

    if (appUrl && appUrl !== adminUrl) {
      const app = new URL(appUrl);
      const owner = new URL(adminUrl);
      const role = decodeURIComponent(app.username);
      if (role && role !== decodeURIComponent(owner.username)) {
        const password = decodeURIComponent(app.password);
        const ident = client(role);
        const exists = await client`select 1 from pg_roles where rolname = ${role}`;
        if (exists.length === 0) {
          await client.unsafe(`create role ${quoteIdent(role)} login password ${quoteLiteral(password)}`);
        }
        await client`grant usage on schema public to ${ident}`;
        await client`grant select, insert, update, delete on all tables in schema public to ${ident}`;
        await client`grant usage, select on all sequences in schema public to ${ident}`;
        await client`grant execute on all functions in schema public to ${ident}`;
      }
    }
  } finally {
    await client.end();
  }
}

function quoteIdent(s: string) {
  return `"${s.replace(/"/g, '""')}"`;
}
function quoteLiteral(s: string) {
  return `'${s.replace(/'/g, "''")}'`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  runMigrations()
    .then(() => console.log("✔ migrations applied"))
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
