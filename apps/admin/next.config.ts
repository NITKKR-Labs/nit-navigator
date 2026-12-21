import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { NextConfig } from "next";

/**
 * The monorepo keeps one `.env` at the repo root, but Next only reads env files from this app's
 * folder. Pick up NEXT_PUBLIC_* values from the root file as a fallback, so `pnpm dev` from the root
 * works without copying env files around. Values set in the shell or apps/admin/.env* still win.
 */
function rootPublicEnv(): Record<string, string> {
  const file = resolve(__dirname, "../../.env");
  if (!existsSync(file)) return {};
  const out: Record<string, string> = {};
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = /^\s*(NEXT_PUBLIC_[A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
    if (!m) continue;
    const [, key, raw] = m as unknown as [string, string, string];
    if (process.env[key] !== undefined) continue;
    out[key] = raw.replace(/^(['"])(.*)\1$/, "$2");
  }
  return out;
}

const nextConfig: NextConfig = {
  transpilePackages: ["@nav/contracts", "@nav/core"],
  reactStrictMode: true,
  poweredByHeader: false,
  env: rootPublicEnv(),
};

export default nextConfig;
