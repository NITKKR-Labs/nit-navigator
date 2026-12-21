import { config } from "dotenv";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");

// Load the repo-root .env regardless of which app imports this.
config({ path: path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../.env"), quiet: true });

const list = (v: string | undefined) =>
  (v ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  DATABASE_URL: z.string().min(1),
  PUBLIC_API_URL: z.string().url().default("http://localhost:4000"),
  API_PORT: z.coerce.number().int().default(4000),
  WEB_ORIGINS: z.string().default("http://localhost:3000,http://localhost:8081"),
  GOOGLE_CLIENT_IDS: z.string().default(""),
  ALLOWED_EMAIL_DOMAINS: z.string().default(""),
  DEV_LOGIN: z
    .string()
    .default("false")
    .transform((v) => v === "true"),
  SESSION_TTL_DAYS: z.coerce.number().int().min(1).max(365).default(30),
  BOOTSTRAP_ADMINS: z.string().default(""),
  KEY_ENCRYPTION_SECRET: z.string().min(16),
  FILE_URL_SECRET: z.string().min(16),
  STORAGE_DRIVER: z.enum(["local", "s3"]).default("local"),
  LOCAL_STORAGE_DIR: z.string().default("./data/uploads"),
  S3_ENDPOINT: z.string().optional(),
  S3_REGION: z.string().default("auto"),
  S3_ACCESS_KEY_ID: z.string().optional(),
  S3_SECRET_ACCESS_KEY: z.string().optional(),
  S3_PRIVATE_BUCKET: z.string().default("navigator-private"),
  S3_PUBLIC_BUCKET: z.string().default("navigator-public"),
  S3_PUBLIC_BASE_URL: z.string().optional(),
  MAX_UPLOAD_MB: z.coerce.number().default(25),
  LLM_BASE_URL: z.string().default(""),
  LLM_API_KEY: z.string().default(""),
  LLM_MODEL: z.string().default(""),
  EMBEDDING_BASE_URL: z.string().default(""),
  EMBEDDING_API_KEY: z.string().default(""),
  EMBEDDING_MODEL: z.string().default(""),
  AI_DAILY_LIMIT_PER_USER: z.coerce.number().int().default(60),
  EXPO_ACCESS_TOKEN: z.string().default(""),
});

export type Env = z.infer<typeof schema> & {
  webOrigins: string[];
  googleClientIds: string[];
  allowedDomains: string[];
  bootstrapAdmins: string[];
};

let cached: Env | null = null;

export function env(): Env {
  if (cached) return cached;
  const parsed = schema.safeParse(process.env);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `  ${i.path.join(".")}: ${i.message}`).join("\n");
    throw new Error(`Invalid environment:\n${issues}`);
  }
  const e = parsed.data;
  if (e.NODE_ENV === "production") {
    if (e.DEV_LOGIN) throw new Error("DEV_LOGIN must be false in production");
    if (e.KEY_ENCRYPTION_SECRET.startsWith("dev-only")) throw new Error("Set a real KEY_ENCRYPTION_SECRET in production");
    if (e.FILE_URL_SECRET.startsWith("dev-only")) throw new Error("Set a real FILE_URL_SECRET in production");
  }
  cached = {
    ...e,
    PUBLIC_API_URL: e.PUBLIC_API_URL.replace(/\/+$/, ""),
    // Relative paths are relative to the repo root, so the API and worker share one folder.
    LOCAL_STORAGE_DIR: path.isAbsolute(e.LOCAL_STORAGE_DIR) ? e.LOCAL_STORAGE_DIR : path.resolve(REPO_ROOT, e.LOCAL_STORAGE_DIR),
    webOrigins: list(e.WEB_ORIGINS),
    googleClientIds: list(e.GOOGLE_CLIENT_IDS),
    allowedDomains: list(e.ALLOWED_EMAIL_DOMAINS).map((d) => d.toLowerCase()),
    bootstrapAdmins: list(e.BOOTSTRAP_ADMINS).map((d) => d.toLowerCase()),
  };
  return cached;
}

/** For tests. */
export function resetEnvCache() {
  cached = null;
}
