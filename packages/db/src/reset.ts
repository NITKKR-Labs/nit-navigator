import { config } from "dotenv";
import { fileURLToPath } from "node:url";
import path from "node:path";
import postgres from "postgres";

config({ path: path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../.env"), quiet: true });

/** Drops every table in the public schema. Development only. */
async function main() {
  const url = process.env.DATABASE_ADMIN_URL ?? process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  if (process.env.NODE_ENV === "production") throw new Error("Refusing to reset a production database");
  const client = postgres(url, { max: 1, onnotice: () => {} });
  await client.unsafe(`
    drop schema if exists drizzle cascade;
    drop schema public cascade;
    create schema public;
  `);
  await client.end();
  console.log("✔ database reset");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
