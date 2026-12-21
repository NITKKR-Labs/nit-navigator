import { api, type AudienceView, type NoticeView } from "@nav/contracts";
import { ROLE_LABELS, grantsOf, hasRole, plainText, type Role } from "@nav/core";
import { and, eq, schema, sql, type DbOrTx, withRls } from "@nav/db";
import {
  enqueue,
  keyForIssuer,
  noticePayload,
  noticeVerifyUrl,
  publish,
  sha256Hex,
  signWith,
  storage,
  verifyWith,
} from "@nav/server";
import { audit, requireActor, type Ctx, type SessionActor } from "../context";
import { badRequest, forbidden, must, notFound } from "../http";
import { implement } from "../route";
import { decodeCursor, encodeCursor, inList, likeTerm } from "../sqlh";
import { userMinis } from "../views";

type IssuerType = "institute" | "department" | "office" | "club" | "placement" | "hostel";
type AudienceIn = { scopeType: AudienceView["scopeType"]; scopeId?: string | null; scopeKey?: string | null };

/** SQL condition: notice `n` is addressed to the actor. */
export function noticeVisibleTo(a: SessionActor) {
  return sql`(
    not exists (select 1 from notice_audiences na where na.notice_id = n.id)
    or exists (select 1 from notice_audiences na where na.notice_id = n.id and (
      na.scope_type = 'institute'
      or (na.scope_type = 'department' and na.scope_id = ${a.departmentId})
      or (na.scope_type = 'program' and na.scope_id = ${a.programId})
      or (na.scope_type = 'batch' and na.scope_id = ${a.batchId})
      or (na.scope_type = 'section' and na.scope_id = ${a.sectionId})
      or (na.scope_type = 'club' and na.scope_id in (select club_id from club_members where user_id = ${a.id}))
      or (na.scope_type = 'hostel' and na.scope_key = ${a.hostel})
      or (na.scope_type = 'role' and na.scope_key in (select role::text from user_roles where user_id = ${a.id}))
    ))
    or n.author_id = ${a.id}
  )`;
}

async function audienceLabels(db: DbOrTx, rows: { noticeId: string; scopeType: string; scopeId: string | null; scopeKey: string | null }[]) {
  const labelRows = rows.length
    ? await db.execute<{ id: string; label: string }>(sql`
        select id, code as label from departments union all
        select id, code from programs union all
        select id, name from batches union all
        select s.id, b.name || ' · ' || s.name from sections s join batches b on b.id = s.batch_id union all
        select id, name from clubs`)
    : [];
  const labels = new Map(labelRows.map((r) => [r.id, r.label]));
  return (r: (typeof rows)[number]): AudienceView => ({
    scopeType: r.scopeType as AudienceView["scopeType"],
    scopeId: r.scopeId,
    scopeKey: r.scopeKey,
    label:
      r.scopeType === "institute"
        ? "Everyone"
        : r.scopeType === "hostel"
          ? (r.scopeKey ?? "Hostel")
          : r.scopeType === "role"
            ? `${ROLE_LABELS[r.scopeKey as Role] ?? r.scopeKey}s`
            : (labels.get(r.scopeId ?? "") ?? r.scopeType),
  });
}

export async function noticeViews(db: DbOrTx, actorId: string, ids: string[]): Promise<NoticeView[]> {
  if (!ids.length) return [];
  const rows = await db
    .select()
    .from(schema.notices)
    .where(sql`${schema.notices.id} in ${inList(ids)}`);
  const auds = await db
    .select()
    .from(schema.noticeAudiences)
    .where(sql`${schema.noticeAudiences.noticeId} in ${inList(ids)}`);
  const reads = await db.execute<{ notice_id: string }>(
    sql`select notice_id from notice_reads where user_id = ${actorId} and notice_id in ${inList(ids)}`,
  );
  const readSet = new Set(reads.map((r) => r.notice_id));
  const minis = await userMinis(db, rows.map((r) => r.authorId));
  const label = await audienceLabels(db, auds);
  const byId = new Map(rows.map((n) => [n.id, n]));
  return ids.flatMap((id) => {
    const n = byId.get(id);
    if (!n) return [];
    return [
      {
        id: n.id,
        title: n.title,
        body: n.body,
        preview: plainText(n.body, 180),
        category: n.category,
        issuer: { type: n.issuerType, id: n.issuerId, label: n.issuerLabel },
        author: minis.get(n.authorId) ?? { id: n.authorId, name: "Former staff", avatarUrl: null, subtitle: null },
        audiences: auds.filter((a) => a.noticeId === n.id).map(label),
        attachments: n.attachments,
        pinned: n.pinned,
        isPublic: n.isPublic,
        publishedAt: n.publishedAt.toISOString(),
        expiresAt: n.expiresAt?.toISOString() ?? null,
        withdrawnAt: n.withdrawnAt?.toISOString() ?? null,
        read: readSet.has(n.id) || n.authorId === actorId,
        signed: Boolean(n.signature),
        verifyUrl: noticeVerifyUrl(n.id),
      },
    ];
  });
}

/** Issuers the actor may sign as, with labels. */
async function allowedIssuers(db: DbOrTx, a: SessionActor): Promise<{ type: IssuerType; id: string | null; label: string }[]> {
  const out: { type: IssuerType; id: string | null; label: string }[] = [];
  const superAdmin = hasRole(a, "super_admin");
  if (superAdmin) {
    out.push({ type: "institute", id: null, label: "NIT Kurukshetra" });
    out.push({ type: "office", id: null, label: "Office of the Dean (Academics)" });
  }
  const deptIds = new Set<string>();
  if (superAdmin) (await db.select({ id: schema.departments.id }).from(schema.departments)).forEach((d) => deptIds.add(d.id));
  for (const g of [...grantsOf(a, "dept_admin"), ...grantsOf(a, "faculty")]) {
    if (g.scopeType === "department" && g.scopeId) deptIds.add(g.scopeId);
    if (g.scopeType === "institute" && a.departmentId) deptIds.add(a.departmentId);
  }
  if (deptIds.size) {
    const depts = await db.execute<{ id: string; code: string; name: string }>(sql`select id, code, name from departments where id in ${inList([...deptIds])} order by code`);
    for (const d of depts) out.push({ type: "department", id: d.id, label: `Department of ${d.name}` });
  }
  if (hasRole(a, "placement_coordinator")) out.push({ type: "placement", id: null, label: "Training & Placement Cell" });
  const clubIds = new Set<string>();
  for (const g of grantsOf(a, "club_coordinator")) if (g.scopeId) clubIds.add(g.scopeId);
  const coordClubs = await db.execute<{ club_id: string }>(sql`select club_id from club_members where user_id = ${a.id} and role = 'coordinator'`);
  coordClubs.forEach((c) => clubIds.add(c.club_id));
  if (superAdmin) (await db.select({ id: schema.clubs.id }).from(schema.clubs)).forEach((c) => clubIds.add(c.id));
  if (clubIds.size) {
    const clubs = await db.execute<{ id: string; name: string }>(sql`select id, name from clubs where id in ${inList([...clubIds])} order by name`);
    for (const c of clubs) out.push({ type: "club", id: c.id, label: c.name });
  }
  for (const g of grantsOf(a, "hostel_warden")) if (g.scopeKey) out.push({ type: "hostel", id: null, label: `${g.scopeKey} Warden` });
  return out;
}

/** Non-super-admins may only address audiences inside their remit. */
async function assertAudienceAllowed(db: DbOrTx, a: SessionActor, issuer: { type: IssuerType; id: string | null; label: string }, auds: AudienceIn[]) {
  if (hasRole(a, "super_admin")) return;
  if (auds.length === 0 && issuer.type !== "placement") throw badRequest("Choose who this notice is for.");
  for (const au of auds) {
    const id = au.scopeId ?? null;
    switch (issuer.type) {
      case "department": {
        const isAdmin = hasRole(a, "dept_admin", { type: "department", id: issuer.id });
        if (isAdmin) {
          const [ok] = await db.execute<{ ok: boolean }>(sql`select (
            (${au.scopeType} = 'department' and ${id}::uuid = ${issuer.id})
            or (${au.scopeType} = 'program' and exists(select 1 from programs where id = ${id} and department_id = ${issuer.id}))
            or (${au.scopeType} = 'batch' and exists(select 1 from batches b join programs p on p.id = b.program_id where b.id = ${id} and p.department_id = ${issuer.id}))
            or (${au.scopeType} = 'section' and exists(select 1 from sections s join batches b on b.id = s.batch_id join programs p on p.id = b.program_id where s.id = ${id} and p.department_id = ${issuer.id}))
            or (${au.scopeType} = 'role')
          ) as ok`);
          if (!ok?.ok) throw forbidden("Department notices can only go to that department's students and staff.");
        } else {
          // Faculty: only the sections they teach.
          const [ok] = await db.execute<{ ok: boolean }>(sql`select (${au.scopeType} = 'section' and exists(
            select 1 from teaching_assignments t join course_offerings o on o.id = t.offering_id where t.faculty_id = ${a.id} and o.section_id = ${id})) as ok`);
          if (!ok?.ok) throw forbidden("Faculty can send notices to the sections they teach.");
        }
        break;
      }
      case "club":
        if (!(au.scopeType === "institute" || (au.scopeType === "club" && id === issuer.id))) throw forbidden("Club notices go to the club or to everyone.");
        break;
      case "placement":
        if (!["institute", "department", "program", "batch", "role"].includes(au.scopeType)) throw forbidden("Placement notices go to departments, programmes or batches.");
        break;
      case "hostel":
        if (!(au.scopeType === "hostel" && issuer.label.startsWith(au.scopeKey ?? "\u0000"))) throw forbidden("Hostel notices go to your hostel.");
        break;
      default:
        throw forbidden();
    }
  }
}

async function visibleNotice(ctx: Ctx, id: string) {
  const a = requireActor(ctx);
  const rows = await ctx.db.execute<{ id: string }>(sql`select n.id from notices n where n.id = ${id} and ${noticeVisibleTo(a)}`);
  if (!rows[0] && !hasRole(a, "super_admin")) throw notFound("Notice");
  return a;
}

export const noticesModule = [
  implement(api.notices.list, async (input, ctx) => {
    const a = requireActor(ctx);
    const cur = decodeCursor(input.cursor);
    const conds = [
      input.mine ? sql`n.author_id = ${a.id}` : sql`${noticeVisibleTo(a)} and n.withdrawn_at is null and (n.expires_at is null or n.expires_at > now())`,
    ];
    if (input.category) conds.push(sql`n.category = ${input.category}`);
    if (input.q) conds.push(sql`(n.title ilike ${likeTerm(input.q)} or to_tsvector('english', n.title || ' ' || n.body) @@ websearch_to_tsquery('english', ${input.q}))`);
    if (input.unreadOnly) conds.push(sql`not exists (select 1 from notice_reads r where r.notice_id = n.id and r.user_id = ${a.id})`);
    if (cur) conds.push(sql`(n.published_at, n.id) < (${cur.at}::timestamptz, ${cur.id}::uuid)`);
    const rows = await ctx.db.execute<{ id: string; published_at: Date }>(sql`
      select n.id, n.published_at from notices n where ${sql.join(conds, sql` and `)}
      order by n.published_at desc, n.id desc limit ${input.limit + 1}`);
    const page = rows.slice(0, input.limit);
    const last = page[page.length - 1];
    return {
      items: await noticeViews(ctx.db, a.id, page.map((r) => r.id)),
      nextCursor: rows.length > input.limit && last ? encodeCursor(last.published_at, last.id) : null,
    };
  }),

  implement(api.notices.get, async (input, ctx) => {
    const a = await visibleNotice(ctx, input.id);
    await ctx.db.insert(schema.noticeReads).values({ noticeId: input.id, userId: a.id }).onConflictDoNothing();
    return must((await noticeViews(ctx.db, a.id, [input.id]))[0], "Notice");
  }),

  implement(api.notices.markRead, async (input, ctx) => {
    const a = await visibleNotice(ctx, input.id);
    await ctx.db.insert(schema.noticeReads).values({ noticeId: input.id, userId: a.id }).onConflictDoNothing();
    return { ok: true };
  }),

  implement(api.notices.issuers, async (_input, ctx) => allowedIssuers(ctx.db, requireActor(ctx))),

  implement(api.notices.create, async (input, ctx) => {
    const a = requireActor(ctx);
    const issuers = await allowedIssuers(ctx.db, a);
    const issuer = issuers.find((i) => i.type === input.issuer.type && (i.id ?? null) === (input.issuer.id ?? null));
    if (!issuer) throw forbidden("You can't publish notices as that issuer.");
    await assertAudienceAllowed(ctx.db, a, issuer, input.audiences);
    for (const att of input.attachments) {
      const [f] = await ctx.db.select().from(schema.files).where(eq(schema.files.id, att.fileId)).limit(1);
      if (!f || f.ownerId !== a.id || f.status !== "ready") throw badRequest(`Attachment "${att.name}" isn't uploaded yet.`);
    }
    const id = crypto.randomUUID();
    const publishedAt = new Date();
    await ctx.db.transaction(async (tx) => {
      const key = await keyForIssuer(tx, issuer.type, issuer.id, issuer.label);
      const signed = signWith(
        key,
        noticePayload({
          id,
          title: input.title,
          body: input.body,
          category: input.category,
          issuerType: issuer.type,
          issuerId: issuer.id,
          issuerLabel: issuer.label,
          attachments: input.attachments,
          publishedAt,
        }),
      );
      await tx.insert(schema.notices).values({
        id,
        title: input.title,
        body: input.body,
        category: input.category,
        authorId: a.id,
        issuerType: issuer.type,
        issuerId: issuer.id,
        issuerLabel: issuer.label,
        attachments: input.attachments,
        pinned: input.pinned,
        isPublic: input.isPublic,
        supersedesId: input.supersedesId ?? null,
        expiresAt: input.expiresAt ? new Date(input.expiresAt) : null,
        publishedAt,
        ...signed,
      });
      if (input.audiences.length) {
        await tx.insert(schema.noticeAudiences).values(
          input.audiences.map((au) => ({ noticeId: id, scopeType: au.scopeType, scopeId: au.scopeId ?? null, scopeKey: au.scopeKey ?? null })),
        );
      }
      if (input.supersedesId) {
        await tx.update(schema.notices).set({ withdrawnAt: publishedAt }).where(and(eq(schema.notices.id, input.supersedesId), eq(schema.notices.authorId, a.id)));
      }
      await enqueue(tx, "notify.audience", { noticeId: id });
      await enqueue(tx, "ai.index", { kind: "notice", refId: id });
      await publish(tx, "notices", "notice.published", { id, title: input.title, category: input.category });
      await audit(tx, a, "notice.publish", "notice", id, { title: input.title, issuer: issuer.label, audiences: input.audiences.length });
    });
    return must((await noticeViews(ctx.db, a.id, [id]))[0]);
  }),

  implement(api.notices.withdraw, async (input, ctx) => {
    const a = requireActor(ctx);
    const [n] = await ctx.db.select().from(schema.notices).where(eq(schema.notices.id, input.id)).limit(1);
    const notice = must(n, "Notice");
    if (notice.authorId !== a.id && !hasRole(a, "super_admin")) throw forbidden();
    await ctx.db.update(schema.notices).set({ withdrawnAt: new Date() }).where(eq(schema.notices.id, notice.id));
    await audit(ctx.db, a, "notice.withdraw", "notice", notice.id);
    return { ok: true };
  }),

  // ───────────── Verification (public) ─────────────
  implement(api.verify.notice, async (input, ctx) => verifyNotice(ctx.db, input.id)),
  implement(api.verify.document, async (input, ctx) => verifyDocument(ctx, input.token)),

  implement(api.verify.resolve, async (input) => {
    const p = input.payload.trim();
    const n = p.match(/\/verify\/notice\/([0-9a-f-]{36})/i);
    if (n?.[1]) return { kind: "notice" as const, id: n[1] };
    const d = p.match(/\/verify\/document\/([A-Za-z0-9_-]{8,64})/);
    if (d?.[1]) return { kind: "document" as const, id: d[1] };
    if (/^[0-9a-f-]{36}$/i.test(p)) return { kind: "notice" as const, id: p };
    return { kind: "unknown" as const };
  }),

  implement(api.verify.keys, async (_input, ctx) => {
    const rows = await ctx.db.select().from(schema.signingKeys).orderBy(schema.signingKeys.createdAt);
    return rows.map((k) => ({
      id: k.id,
      issuerType: k.issuerType,
      issuerId: k.issuerId,
      label: k.label,
      publicKey: k.publicKey,
      createdAt: k.createdAt.toISOString(),
      retiredAt: k.retiredAt?.toISOString() ?? null,
    }));
  }),
];

export async function verifyNotice(db: DbOrTx, id: string) {
  const [row] = await db
    .select({ n: schema.notices, k: schema.signingKeys })
    .from(schema.notices)
    .leftJoin(schema.signingKeys, eq(schema.signingKeys.id, schema.notices.keyId))
    .where(eq(schema.notices.id, id))
    .limit(1);
  if (!row) return { valid: false, reason: "No notice with this ID was issued through Navigator.", notice: null, key: null, contentHash: null };
  const { n, k } = row;
  const notice = { id: n.id, title: n.title, issuerLabel: n.issuerLabel, publishedAt: n.publishedAt.toISOString(), withdrawnAt: n.withdrawnAt?.toISOString() ?? null };
  if (!k || !n.signature || !n.contentHash) return { valid: false, reason: "This notice was not signed.", notice, key: null, contentHash: null };
  const check = verifyWith(k.publicKey, noticePayload(n), n.signature, n.contentHash);
  return {
    valid: check.valid && !n.withdrawnAt,
    reason: check.reason ?? (n.withdrawnAt ? "This notice has been withdrawn by the issuer." : null),
    notice,
    key: { id: k.id, label: k.label, publicKey: k.publicKey, retiredAt: k.retiredAt?.toISOString() ?? null },
    contentHash: n.contentHash,
  };
}

export async function verifyDocument(ctx: { db: Ctx["db"] }, token: string) {
  return withRls(ctx.db, { userId: null, bypass: true }, async (tx) => {
    const [row] = await tx
      .select({ d: schema.issuedDocuments, k: schema.signingKeys, u: schema.users, f: schema.files })
      .from(schema.issuedDocuments)
      .innerJoin(schema.signingKeys, eq(schema.signingKeys.id, schema.issuedDocuments.keyId))
      .innerJoin(schema.users, eq(schema.users.id, schema.issuedDocuments.holderId))
      .leftJoin(schema.files, eq(schema.files.id, schema.issuedDocuments.fileId))
      .where(eq(schema.issuedDocuments.verifyToken, token))
      .limit(1);
    if (!row) return { valid: false, reason: "No document with this code was issued through Navigator.", document: null, key: null };
    const { d, k, f } = row;
    const payload = d.payload as { file?: string | null; holder?: { name?: string; rollNo?: string | null } };
    let check = verifyWith(k.publicKey, d.payload, d.signature, d.contentHash);
    if (check.valid && f && payload.file) {
      try {
        const actual = sha256Hex(await storage().get(f.key, f.visibility));
        if (actual !== payload.file) check = { valid: false, reason: "The stored PDF no longer matches what was signed." };
      } catch {
        // Storage unreachable: the signature over the payload is still checked.
      }
    }
    return {
      valid: check.valid && !d.revokedAt,
      reason: check.reason ?? (d.revokedAt ? "This document has been revoked." : null),
      document: {
        title: d.title,
        kind: d.kind,
        holderName: payload.holder?.name ?? row.u.name,
        holderRollNo: payload.holder?.rollNo ?? row.u.rollNo,
        issuedAt: d.issuedAt.toISOString(),
        revokedAt: d.revokedAt?.toISOString() ?? null,
      },
      key: { label: k.label, publicKey: k.publicKey },
    };
  });
}
