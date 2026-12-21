import { createNodeWebSocket } from "@hono/node-ws";
import { listEndpoints, pathParams, type Endpoint } from "@nav/contracts";
import { plainText } from "@nav/core";
import { eq, schema, sql, type Db } from "@nav/db";
import { checkBlobSignature, env, noticeVerifyUrl, sha256Hex, storage } from "@nav/server";
import { Hono, type Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import { cors } from "hono/cors";
import { secureHeaders } from "hono/secure-headers";
import { actorFromToken } from "./auth";
import type { Ctx, SessionActor } from "./context";
import { HttpError, rateLimited, unauthorized } from "./http";
import { verifyDocument, verifyNotice } from "./modules/notices";
import { documentPage, icsFeed, noticePage, rssFeed } from "./pages";
import type { RealtimeHub } from "./realtime";
import { invoke } from "./registry";

/** Fixed-window limiter per key. Enough for a single-node deployment; swap for a shared store if you scale out. */
function limiter(limit: number, windowMs: number) {
  const hits = new Map<string, { n: number; reset: number }>();
  return (key: string) => {
    const now = Date.now();
    const h = hits.get(key);
    if (!h || h.reset < now) {
      hits.set(key, { n: 1, reset: now + windowMs });
      if (hits.size > 50_000) for (const [k, v] of hits) if (v.reset < now) hits.delete(k);
      return true;
    }
    h.n++;
    return h.n <= limit;
  };
}

/** Static segments before params, so "/requests/queue" wins over "/requests/:id". */
function routeOrder(a: Endpoint, b: Endpoint) {
  const sa = a.path.split("/");
  const sb = b.path.split("/");
  for (let i = 0; i < Math.max(sa.length, sb.length); i++) {
    const x = sa[i];
    const y = sb[i];
    if (x === undefined) return -1;
    if (y === undefined) return 1;
    const px = x.startsWith(":");
    const py = y.startsWith(":");
    if (px !== py) return px ? 1 : -1;
  }
  return 0;
}

export function createApp(deps: { db: Db; hub?: RealtimeHub }) {
  const { db } = deps;
  const e = env();
  const app = new Hono();
  const { injectWebSocket, upgradeWebSocket } = createNodeWebSocket({ app });
  const authLimit = limiter(30, 60_000);
  const apiLimit = limiter(600, 60_000);

  app.use("*", secureHeaders({ crossOriginResourcePolicy: "cross-origin" }));
  app.use(
    "*",
    cors({
      origin: (origin) => (!origin || e.webOrigins.includes(origin) || e.NODE_ENV !== "production" ? origin : null),
      allowHeaders: ["Authorization", "Content-Type"],
      allowMethods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
      maxAge: 86400,
    }),
  );

  app.onError((err, c) => {
    if (err instanceof HttpError) return c.json(err.toBody(), err.status as 400);
    console.error(`[api] ${c.req.method} ${c.req.path}`, err);
    return c.json({ error: { code: "internal", message: "Something went wrong on our side. Please try again." } }, 500);
  });
  app.notFound((c) => c.json({ error: { code: "not_found", message: `No route for ${c.req.method} ${c.req.path}` } }, 404));

  const ipOf = (c: Context) => c.req.header("x-forwarded-for")?.split(",")[0]?.trim() ?? c.req.header("x-real-ip") ?? "local";

  async function ctxFor(c: Context): Promise<Ctx> {
    const auth = c.req.header("authorization");
    const token = auth?.startsWith("Bearer ") ? auth.slice(7).trim() : null;
    const actor: SessionActor | null = token ? await actorFromToken(db, token) : null;
    return { db, actor, ip: ipOf(c), userAgent: c.req.header("user-agent") ?? null };
  }

  // ───────────── Health ─────────────
  app.get("/health", async (c) => {
    const [r] = await db.execute<{ ok: number }>(sql`select 1 as ok`);
    return c.json({ ok: r?.ok === 1, sockets: deps.hub?.size ?? 0, time: new Date().toISOString() });
  });

  // ───────────── Human-readable verification pages (same URLs as the JSON API, chosen by Accept) ─────────────
  app.get("/verify/notice/:id", async (c, next) => {
    if (!c.req.header("accept")?.includes("text/html")) return next();
    const id = c.req.param("id");
    const v = /^[0-9a-f-]{36}$/i.test(id)
      ? await verifyNotice(db, id)
      : { valid: false, reason: "That isn't a notice ID.", notice: null, key: null, contentHash: null };
    return c.html(noticePage(v));
  });
  app.get("/verify/document/:token", async (c, next) => {
    if (!c.req.header("accept")?.includes("text/html")) return next();
    return c.html(documentPage(await verifyDocument({ db }, c.req.param("token"))));
  });

  // ───────────── Public feeds ─────────────
  app.get("/public/notices.json", async (c) => c.json(await publicNotices(db)));
  app.get("/public/notices.rss", async (c) => {
    const items = await publicNotices(db);
    return c.body(rssFeed(items, e.PUBLIC_API_URL), 200, { "Content-Type": "application/rss+xml; charset=utf-8" });
  });
  app.get("/public/events.ics", async (c) => {
    const rows = await db
      .select()
      .from(schema.events)
      .where(sql`${schema.events.isPublic} and ${schema.events.status} = 'published' and ${schema.events.endsAt} > now() - interval '30 days'`)
      .orderBy(schema.events.startsAt)
      .limit(500);
    return c.body(icsFeed(rows), 200, { "Content-Type": "text/calendar; charset=utf-8", "Content-Disposition": 'inline; filename="nitkkr-events.ics"' });
  });

  // ───────────── Local-disk file transfer (STORAGE_DRIVER=local) ─────────────
  app.put("/files/:id/blob", bodyLimit({ maxSize: e.MAX_UPLOAD_MB * 1024 * 1024, onError: (c) => c.json({ error: { code: "bad_request", message: "File too large" } }, 413) }), async (c) => {
    const id = c.req.param("id");
    const exp = Number(c.req.query("exp"));
    const sig = c.req.query("sig") ?? "";
    if (!checkBlobSignature("put", id, exp, sig)) return c.json({ error: { code: "forbidden", message: "Upload link expired" } }, 403);
    const [f] = await db.select().from(schema.files).where(eq(schema.files.id, id)).limit(1);
    if (!f) return c.json({ error: { code: "not_found", message: "File not found" } }, 404);
    const body = Buffer.from(await c.req.arrayBuffer());
    if (body.length > f.size * 1.05 + 1024) return c.json({ error: { code: "bad_request", message: "File is larger than declared" } }, 400);
    await storage().put(f.key, f.visibility, body, f.mime);
    await db.update(schema.files).set({ size: body.length, sha256: sha256Hex(body) }).where(eq(schema.files.id, id));
    return c.body(null, 204);
  });
  app.get("/files/:id/blob", async (c) => {
    const id = c.req.param("id");
    const exp = Number(c.req.query("exp"));
    const sig = c.req.query("sig") ?? "";
    if (!checkBlobSignature("get", id, exp, sig)) return c.json({ error: { code: "forbidden", message: "Link expired" } }, 403);
    const [f] = await db.select().from(schema.files).where(eq(schema.files.id, id)).limit(1);
    if (!f || f.status !== "ready") return c.json({ error: { code: "not_found", message: "File not found" } }, 404);
    const data = await storage()
      .get(f.key, f.visibility)
      .catch(() => null);
    if (!data) return c.json({ error: { code: "not_found", message: "File is missing from storage" } }, 404);
    return c.body(new Uint8Array(data), 200, {
      "Content-Type": f.mime,
      "Content-Disposition": `inline; filename="${f.name.replace(/["\\]/g, "")}"`,
      "Cache-Control": f.visibility === "public" ? "public, max-age=31536000, immutable" : "private, max-age=3600",
    });
  });

  // ───────────── Realtime ─────────────
  app.get(
    "/ws",
    upgradeWebSocket(async (c) => {
      const token = c.req.query("token") ?? "";
      const actor = token ? await actorFromToken(db, token) : null;
      let sock: ReturnType<RealtimeHub["add"]> | null = null;
      return {
        onOpen(_evt, ws) {
          if (!actor || !deps.hub) {
            ws.close(4401, "Unauthorized");
            return;
          }
          sock = deps.hub.add(ws, actor);
          ws.send(JSON.stringify({ op: "ready", userId: actor.id }));
        },
        onMessage(evt) {
          if (sock && deps.hub && typeof evt.data === "string") void deps.hub.onFrame(sock, evt.data);
        },
        onClose() {
          if (sock && deps.hub) deps.hub.remove(sock);
        },
      };
    }),
  );

  // ───────────── Contract routes ─────────────
  const endpoints = listEndpoints()
    .map(([, ep]) => ep)
    .sort(routeOrder);
  for (const ep of endpoints) {
    const params = pathParams(ep.path);
    app.on(ep.method, ep.path, bodyLimit({ maxSize: 1024 * 1024 }), async (c) => {
      const ip = ipOf(c);
      if (ep.path.startsWith("/auth/") && !authLimit(ip)) throw rateLimited();
      const ctx = await ctxFor(c);
      if (!ep.public && !ctx.actor) throw unauthorized();
      if (!apiLimit(ctx.actor?.id ?? ip)) throw rateLimited();
      let input: Record<string, unknown> = {};
      if (ep.method === "GET" || ep.method === "DELETE") {
        const q = c.req.queries();
        for (const [k, v] of Object.entries(q)) input[k] = v.length === 1 ? v[0] : v;
      } else {
        const text = await c.req.text();
        if (text) {
          try {
            input = JSON.parse(text);
          } catch {
            throw new HttpError("bad_request", "Body must be JSON");
          }
        }
      }
      for (const p of params) input[p] = c.req.param(p);
      const out = await invoke(ep, input, ctx);
      return c.json(out ?? { ok: true });
    });
  }

  return { app, injectWebSocket };
}

async function publicNotices(db: Db) {
  const rows = await db
    .select()
    .from(schema.notices)
    .where(sql`${schema.notices.isPublic} and ${schema.notices.withdrawnAt} is null`)
    .orderBy(sql`${schema.notices.publishedAt} desc`)
    .limit(50);
  return rows.map((n) => ({
    id: n.id,
    title: n.title,
    preview: plainText(n.body, 400),
    issuer: n.issuerLabel,
    publishedAt: n.publishedAt.toISOString(),
    url: noticeVerifyUrl(n.id),
    signature: n.signature,
    contentHash: n.contentHash,
  }));
}
