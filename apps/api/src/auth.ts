import { createRemoteJWKSet, jwtVerify } from "jose";
import type { RoleGrant } from "@nav/core";
import { and, eq, gt, schema, sql, type Db } from "@nav/db";
import { env, randomToken, sha256Hex } from "@nav/server";
import type { SessionActor } from "./context";
import { forbidden, unauthorized } from "./http";

const GOOGLE_JWKS = createRemoteJWKSet(new URL("https://www.googleapis.com/oauth2/v3/certs"));

export type GoogleIdentity = { email: string; name: string; picture: string | null; hd: string | null };

/** Verify a Google ID token: signature, issuer, audience, email verified, allowed domain. */
export async function verifyGoogleIdToken(idToken: string): Promise<GoogleIdentity> {
  const e = env();
  if (e.googleClientIds.length === 0) throw forbidden("Google sign-in is not configured on this server.");
  let payload: Record<string, unknown>;
  try {
    ({ payload } = await jwtVerify(idToken, GOOGLE_JWKS, {
      issuer: ["https://accounts.google.com", "accounts.google.com"],
      audience: e.googleClientIds,
    }));
  } catch {
    throw unauthorized("That Google sign-in could not be verified. Try again.");
  }
  const email = String(payload.email ?? "").toLowerCase();
  if (!email || payload.email_verified !== true) throw unauthorized("Your Google email is not verified.");
  assertAllowedDomain(email);
  return {
    email,
    name: String(payload.name ?? email.split("@")[0]),
    picture: typeof payload.picture === "string" ? payload.picture : null,
    hd: typeof payload.hd === "string" ? payload.hd : null,
  };
}

export function assertAllowedDomain(email: string) {
  const domains = env().allowedDomains;
  if (domains.length === 0) return;
  const domain = email.split("@")[1]?.toLowerCase() ?? "";
  if (!domains.includes(domain)) throw forbidden(`Sign in with your institute account (${domains.map((d) => `@${d}`).join(", ")}).`);
}

/** Create a session and return the raw token. Only its hash is stored. */
export async function createSession(db: Db, userId: string, client: string, userAgent: string | null) {
  const token = randomToken(32);
  const expiresAt = new Date(Date.now() + env().SESSION_TTL_DAYS * 86400_000);
  await db.insert(schema.sessions).values({ userId, tokenHash: sha256Hex(token), client, userAgent, expiresAt });
  await db.update(schema.users).set({ lastSeenAt: new Date() }).where(eq(schema.users.id, userId));
  return { token, expiresAt };
}

/**
 * Find or create the user for a verified identity. New users start as students; emails in
 * BOOTSTRAP_ADMINS become super admins. Accounts pre-created by an admin import are matched by email.
 */
export async function upsertUserForIdentity(db: Db, id: GoogleIdentity): Promise<string> {
  const existing = await db.select().from(schema.users).where(eq(schema.users.email, id.email)).limit(1);
  if (existing[0]) {
    if (existing[0].status === "disabled") throw forbidden("This account has been disabled. Contact the administration.");
    if (!existing[0].avatarUrl && id.picture) {
      await db.update(schema.users).set({ avatarUrl: id.picture }).where(eq(schema.users.id, existing[0].id));
    }
    return existing[0].id;
  }
  return db.transaction(async (tx) => {
    const [u] = await tx.insert(schema.users).values({ email: id.email, name: id.name, avatarUrl: id.picture }).returning({ id: schema.users.id });
    const userId = (u as { id: string }).id;
    const isAdmin = env().bootstrapAdmins.includes(id.email);
    await tx.insert(schema.userRoles).values({ userId, role: isAdmin ? "super_admin" : "student", scopeType: "institute" });
    return userId;
  });
}

const actorCache = new Map<string, { actor: SessionActor; at: number }>();
const ACTOR_TTL_MS = 15_000;

/** Drop cached actors after role or profile changes. */
export function invalidateActor(userId?: string) {
  if (!userId) actorCache.clear();
  else for (const [k, v] of actorCache) if (v.actor.id === userId) actorCache.delete(k);
}

export async function actorFromToken(db: Db, token: string): Promise<SessionActor | null> {
  const hash = sha256Hex(token);
  const cached = actorCache.get(hash);
  if (cached && Date.now() - cached.at < ACTOR_TTL_MS) return cached.actor;

  const rows = await db
    .select({ session: schema.sessions, user: schema.users })
    .from(schema.sessions)
    .innerJoin(schema.users, eq(schema.users.id, schema.sessions.userId))
    .where(and(eq(schema.sessions.tokenHash, hash), gt(schema.sessions.expiresAt, new Date())))
    .limit(1);
  const row = rows[0];
  if (!row || row.user.status !== "active") return null;

  const grants = await db.select().from(schema.userRoles).where(eq(schema.userRoles.userId, row.user.id));
  const actor: SessionActor = {
    id: row.user.id,
    sessionId: row.session.id,
    email: row.user.email,
    name: row.user.name,
    roles: grants.map(
      (g): RoleGrant => ({ role: g.role, scopeType: g.scopeType, scopeId: g.scopeId, scopeKey: g.scopeKey }),
    ),
    departmentId: row.user.departmentId,
    programId: row.user.programId,
    batchId: row.user.batchId,
    sectionId: row.user.sectionId,
    hostel: row.user.hostel,
  };
  actorCache.set(hash, { actor, at: Date.now() });

  // Touch lastUsedAt at most every 5 minutes.
  if (Date.now() - row.session.lastUsedAt.getTime() > 5 * 60_000) {
    void Promise.all([
      db.execute(sql`update sessions set last_used_at = now() where id = ${row.session.id}`),
      db.execute(sql`update users set last_seen_at = now() where id = ${row.user.id}`),
    ]).catch(() => {});
  }
  return actor;
}

export async function revokeSession(db: Db, sessionId: string) {
  await db.delete(schema.sessions).where(eq(schema.sessions.id, sessionId));
  actorCache.clear();
}
