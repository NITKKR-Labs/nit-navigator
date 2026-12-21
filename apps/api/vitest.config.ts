import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    globalSetup: ["./test/setup.ts"],
    testTimeout: 30_000,
    hookTimeout: 120_000,
    fileParallelism: false,
    env: {
      DATABASE_URL: process.env.TEST_DATABASE_URL ?? "postgres://nav_app:nav_app@localhost:5432/navigator_test",
      DEV_LOGIN: "true",
      NODE_ENV: "test",
      LOCAL_STORAGE_DIR: "/tmp/nav-test-uploads",
      LLM_BASE_URL: "",
      EMBEDDING_BASE_URL: "",
      ALLOWED_EMAIL_DOMAINS: "nitkkr.ac.in",
    },
  },
});
