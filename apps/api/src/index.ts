import { serve } from "@hono/node-server";
import { createDb } from "@nav/db";
import { env } from "@nav/server";
import { createApp } from "./app";
import { RealtimeHub } from "./realtime";

const e = env();
const { db, client } = createDb(e.DATABASE_URL, { max: 20 });
const hub = new RealtimeHub(db, client);
await hub.start();

const { app, injectWebSocket } = createApp({ db, hub });
const server = serve({ fetch: app.fetch, port: e.API_PORT, hostname: "0.0.0.0" }, (info) => {
  console.log(`▲ Navigator API on http://localhost:${info.port}  (public: ${e.PUBLIC_API_URL}, storage: ${e.STORAGE_DRIVER}, dev login: ${e.DEV_LOGIN ? "on" : "off"})`);
});
injectWebSocket(server);

async function shutdown(signal: string) {
  console.log(`\n${signal} received, shutting down…`);
  server.close();
  await hub.stop();
  await client.end({ timeout: 5 });
  process.exit(0);
}
process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));
