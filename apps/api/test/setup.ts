import { execSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Global setup: rebuild the test database from scratch (reset → migrate → seed).
 * Uses TEST_DATABASE_ADMIN_URL / TEST_DATABASE_URL, defaulting to a `navigator_test` database
 * next to the dev one.
 */
export default function setup() {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
  const admin = process.env.TEST_DATABASE_ADMIN_URL ?? "postgres://nav:nav@localhost:5432/navigator_test";
  const app = process.env.TEST_DATABASE_URL ?? "postgres://nav_app:nav_app@localhost:5432/navigator_test";
  const env = { ...process.env, DATABASE_ADMIN_URL: admin, DATABASE_URL: app, DEV_LOGIN: "true", NODE_ENV: "test", LOCAL_STORAGE_DIR: "/tmp/nav-test-uploads", LLM_BASE_URL: "", EMBEDDING_BASE_URL: "" };
  execSync("npx tsx packages/db/src/reset.ts && npx tsx packages/db/src/migrate.ts && npx tsx apps/api/scripts/seed.ts", { cwd: root, env, stdio: "inherit" });
  process.env.DATABASE_URL = app;
}
