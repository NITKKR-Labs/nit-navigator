import { api } from "@nav/contracts";
import { ROLE_LABELS, isStaff, type Role } from "@nav/core";
import { and, desc, eq, schema, sql } from "@nav/db";
import { env, makeFilePublic, mimeAllowed, objectKey, storage } from "@nav/server";
import { stat } from "node:fs/promises";
import path from "node:path";
import { assertAllowedDomain, createSession, invalidateActor, revokeSession, upsertUserForIdentity, verifyGoogleIdToken } from "../auth";
import { requireActor, type Ctx } from "../context";
import { badRequest, forbidden, must, notFound } from "../http";
import { implement } from "../route";
import { decodeCursor, encodeCursor, likeTerm, pgArr } from "../sqlh";
import { iso, isoReq, meView, userMinis } from "../views";

export const DEV_ACCOUNTS = [
  "admin@nitkkr.ac.in",
  "hod.cse@nitkkr.ac.in",
  "prof.sharma@nitkkr.ac.in",
  "prof.mehta@nitkkr.ac.in",
  "tpo@nitkkr.ac.in",
  "warden.h4@nitkkr.ac.in",
  "aarav@nitkkr.ac.in",
  "riya@nitkkr.ac.in",
  "kabir@nitkkr.ac.in",
];

async function authResult(ctx: Ctx, userId: string, client: string) {
  const { token, expiresAt } = await createSession(ctx.db, userId, client, ctx.userAgent);
  return { token, expiresAt: expiresAt.toISOString(), user: await meView(ctx.db, userId) };
}

/** Can the actor download this file? Public files: anyone signed in. Private: owner, staff, or someone the content was shared with. */
export async function canReadFile(ctx: Ctx, file: typeof schema.files.$inferSelect): Promise<boolean> {
  const a = requireActor(ctx);
  if (file.visibility === "public" || file.ownerId === a.id || isStaff(a)) return true;
  const fid = file.id;
  const rows = await ctx.db.execute<{ ok: boolean }>(sql`
    select (
      exists (select 1 from notices n where n.withdrawn_at is null and n.attachments @> ${JSON.stringify([{ fileId: fid }])}::jsonb)
      or exists (select 1 from course_materials m where m.file_id = ${fid})
      or exists (select 1 from assessments s join enrollments e on e.offering_id = s.offering_id where s.attachment_file_id = ${fid} and e.student_id = ${a.id})
      or exists (select 1 from messages msg join channel_members cm on cm.channel_id = msg.channel_id
                 where cm.user_id = ${a.id} and msg.deleted_at is null and msg.attachments @> ${JSON.stringify([{ fileId: fid }])}::jsonb)
      or exists (select 1 from listing_photos lp where lp.file_id = ${fid})
      or exists (select 1 from drives d where d.jd_file_id = ${fid})
      or exists (select 1 from events ev where ev.cover_file_id = ${fid})
      or exists (select 1 from clubs c where c.logo_file_id = ${fid})
      or exists (select 1 from companies co where co.logo_file_id = ${fid})
    ) as ok`);
  return Boolean(rows[0]?.ok);
}

export const identityModule = [
  // ───────────── Auth ─────────────
  implement(api.auth.google, async (input, ctx) => {
    const identity = await verifyGoogleIdToken(input.idToken);
    const userId = await upsertUserForIdentity(ctx.db, identity);
    return authResult(ctx, userId, input.client);
  }),

  implement(api.auth.dev, async (input, ctx) => {
    if (!env().DEV_LOGIN) throw forbidden("Dev login is disabled.");
    const email = input.email.toLowerCase();
    assertAllowedDomain(email);
    const [u] = await ctx.db.select().from(schema.users).where(eq(schema.users.email, email)).limit(1);
    if (!u) throw notFound("An account with that email");
    if (u.status !== "active") throw forbidden("This account is disabled.");
    return authResult(ctx, u.id, input.client);
  }),

  implement(api.auth.devAccounts, async (_input, ctx) => {
    if (!env().DEV_LOGIN) return [];
    const rows = await ctx.db.execute<{ email: string; name: string; roles: Role[] }>(sql`
      select u.email, u.name, array(select ur.role::text from user_roles ur where ur.user_id = u.id order by ur.role) as roles
      from users u where u.email = any(${pgArr(DEV_ACCOUNTS)}::citext[]) order by array_position(${pgArr(DEV_ACCOUNTS)}::text[], u.email::text)`);
    return rows.map((r) => {
      const main = r.roles.find((x) => x !== "student") ?? "student";
      const extra = r.roles.filter((x) => x !== main && x !== "student").map((x) => ROLE_LABELS[x]);
      return { email: r.email, name: r.name, label: [ROLE_LABELS[main], ...extra].join(" + ") };
    });
  }),

  implement(api.auth.logout, async (_input, ctx) => {
    const a = requireActor(ctx);
    await revokeSession(ctx.db, a.sessionId);
    return { ok: true };
  }),

  // ───────────── Me ─────────────
  implement(api.me.get, async (_input, ctx) => meView(ctx.db, requireActor(ctx).id)),

  implement(api.me.update, async (input, ctx) => {
    const a = requireActor(ctx);
    const patch: Partial<typeof schema.users.$inferInsert> = {};
    if (input.phone !== undefined) patch.phone = input.phone;
    if (input.bio !== undefined) patch.bio = input.bio;
    if (input.hostel !== undefined) patch.hostel = input.hostel;
    if (input.hostelRoom !== undefined) patch.hostelRoom = input.hostelRoom;
    if (input.avatarFileId !== undefined) {
      if (input.avatarFileId === null) patch.avatarUrl = null;
      else {
        const [f] = await ctx.db.select().from(schema.files).where(eq(schema.files.id, input.avatarFileId)).limit(1);
        if (!f || f.ownerId !== a.id || f.status !== "ready") throw badRequest("Upload the avatar first.");
        if (!f.mime.startsWith("image/")) throw badRequest("Avatar must be an image.");
        if (f.visibility !== "public") {
          await makeFilePublic(f);
          await ctx.db.update(schema.files).set({ visibility: "public" }).where(eq(schema.files.id, f.id));
        }
        patch.avatarUrl = (await storage().downloadUrl({ ...f, visibility: "public" })).url;
      }
    }
    if (Object.keys(patch).length) await ctx.db.update(schema.users).set(patch).where(eq(schema.users.id, a.id));
    invalidateActor(a.id);
    return meView(ctx.db, a.id);
  }),

  implement(api.me.prefs, async (_input, ctx) => {
    const a = requireActor(ctx);
    const [p] = await ctx.db.select().from(schema.userPrefs).where(eq(schema.userPrefs.userId, a.id)).limit(1);
    return {
      quietHoursStart: p?.quietHoursStart ?? null,
      quietHoursEnd: p?.quietHoursEnd ?? null,
      mutedCategories: p?.mutedCategories ?? [],
      language: (p?.language as "en" | "hi") ?? "en",
      classReminders: p?.classReminders ?? true,
    };
  }),

  implement(api.me.updatePrefs, async (input, ctx) => {
    const a = requireActor(ctx);
    await ctx.db
      .insert(schema.userPrefs)
      .values({ userId: a.id, ...input, updatedAt: new Date() })
      .onConflictDoUpdate({ target: schema.userPrefs.userId, set: { ...input, updatedAt: new Date() } });
    return input;
  }),

  implement(api.me.registerPush, async (input, ctx) => {
    const a = requireActor(ctx);
    await ctx.db
      .insert(schema.pushTokens)
      .values({ userId: a.id, token: input.token, platform: input.platform })
      .onConflictDoUpdate({ target: schema.pushTokens.token, set: { userId: a.id, platform: input.platform, lastUsedAt: new Date() } });
    return { ok: true };
  }),

  implement(api.me.unregisterPush, async (input, ctx) => {
    const a = requireActor(ctx);
    await ctx.db.delete(schema.pushTokens).where(and(eq(schema.pushTokens.token, input.token), eq(schema.pushTokens.userId, a.id)));
    return { ok: true };
  }),

  // ───────────── Files ─────────────
  implement(api.files.createUpload, async (input, ctx) => {
    const a = requireActor(ctx);
    const maxBytes = env().MAX_UPLOAD_MB * 1024 * 1024;
    if (input.size > maxBytes) throw badRequest(`Files can be at most ${env().MAX_UPLOAD_MB} MB.`);
    if (!mimeAllowed(input.mime)) throw badRequest("That file type isn't allowed. Use images, PDFs, Office documents or text.");
    const id = crypto.randomUUID();
    const key = objectKey(id, input.name, input.visibility);
    const [f] = await ctx.db
      .insert(schema.files)
      .values({ id, ownerId: a.id, key, name: input.name, mime: input.mime, size: input.size, purpose: input.purpose, visibility: input.visibility })
      .returning();
    const file = must(f);
    const target = await storage().uploadTarget({ id, key, mime: file.mime, size: file.size, visibility: file.visibility, name: file.name });
    return { fileId: id, uploadUrl: target.url, method: "PUT" as const, headers: target.headers, maxBytes };
  }),

  implement(api.files.complete, async (input, ctx) => {
    const a = requireActor(ctx);
    const [f] = await ctx.db.select().from(schema.files).where(eq(schema.files.id, input.id)).limit(1);
    const file = must(f, "File");
    if (file.ownerId !== a.id) throw forbidden();
    if (storage().driver === "local") {
      const p = path.resolve(env().LOCAL_STORAGE_DIR, file.key);
      const s = await stat(p).catch(() => null);
      if (!s) throw badRequest("Upload the file before completing it.");
    }
    const [updated] = await ctx.db.update(schema.files).set({ status: "ready" }).where(eq(schema.files.id, file.id)).returning();
    const u = must(updated);
    return { id: u.id, name: u.name, mime: u.mime, size: u.size, visibility: u.visibility, status: u.status, createdAt: isoReq(u.createdAt) };
  }),

  implement(api.files.url, async (input, ctx) => {
    const [f] = await ctx.db.select().from(schema.files).where(eq(schema.files.id, input.id)).limit(1);
    const file = must(f, "File");
    if (file.status !== "ready") throw notFound("File");
    if (!(await canReadFile(ctx, file))) throw forbidden("You can't open this file.");
    return storage().downloadUrl({ id: file.id, key: file.key, mime: file.mime, size: file.size, visibility: file.visibility, name: file.name });
  }),

  // ───────────── Notifications ─────────────
  implement(api.notifications.list, async (input, ctx) => {
    const a = requireActor(ctx);
    const cur = decodeCursor(input.cursor);
    const rows = await ctx.db
      .select()
      .from(schema.notifications)
      .where(
        and(
          eq(schema.notifications.userId, a.id),
          cur ? sql`(${schema.notifications.createdAt}, ${schema.notifications.id}) < (${cur.at}::timestamptz, ${cur.id}::uuid)` : undefined,
        ),
      )
      .orderBy(desc(schema.notifications.createdAt), desc(schema.notifications.id))
      .limit(input.limit + 1);
    const [unread] = await ctx.db.execute<{ n: number }>(
      sql`select count(*)::int as n from notifications where user_id = ${a.id} and read_at is null`,
    );
    const page = rows.slice(0, input.limit);
    const last = page[page.length - 1];
    return {
      items: page.map((n) => ({ id: n.id, kind: n.kind, title: n.title, body: n.body, data: n.data, readAt: iso(n.readAt), createdAt: isoReq(n.createdAt) })),
      nextCursor: rows.length > input.limit && last ? encodeCursor(last.createdAt, last.id) : null,
      unread: unread?.n ?? 0,
    };
  }),

  implement(api.notifications.markRead, async (input, ctx) => {
    const a = requireActor(ctx);
    if (input.all) {
      await ctx.db.execute(sql`update notifications set read_at = now() where user_id = ${a.id} and read_at is null`);
    } else if (input.ids?.length) {
      await ctx.db.execute(
        sql`update notifications set read_at = now() where user_id = ${a.id} and read_at is null and id = any(${pgArr(input.ids)}::uuid[])`,
      );
    }
    return { ok: true };
  }),

  // ───────────── People ─────────────
  implement(api.users.search, async (input, ctx) => {
    requireActor(ctx);
    const q = input.q.trim();
    const rows = await ctx.db.execute<{ id: string }>(sql`
      select id from users
      where status = 'active' and (name ilike ${likeTerm(q)} or roll_no ilike ${q + "%"} or email ilike ${q + "%"} or employee_id ilike ${q + "%"})
      order by similarity(name, ${q}) desc, name
      limit ${input.limit}`);
    const minis = await userMinis(ctx.db, rows.map((r) => r.id));
    return rows.map((r) => minis.get(r.id)).filter((m) => m !== undefined);
  }),
];
