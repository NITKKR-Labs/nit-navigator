import type { Actor, Role, Scope } from "@nav/core";
import { hasRole, isStaff } from "@nav/core";
import { schema, withRls, type Db, type DbOrTx, type Tx } from "@nav/db";
import { forbidden, unauthorized } from "./http";

export type SessionActor = Actor & { sessionId: string };

export type Ctx = {
  db: Db;
  actor: SessionActor | null;
  ip: string | null;
  userAgent: string | null;
};

export function requireActor(ctx: Ctx): SessionActor {
  if (!ctx.actor) throw unauthorized();
  return ctx.actor;
}

export function requireStaff(ctx: Ctx): SessionActor {
  const a = requireActor(ctx);
  if (!isStaff(a)) throw forbidden("Staff only.");
  return a;
}

export function requireRole(ctx: Ctx, role: Role | Role[], scope?: Scope, message?: string): SessionActor {
  const a = requireActor(ctx);
  if (!hasRole(a, role, scope)) throw forbidden(message);
  return a;
}

/** Run with the actor's own RLS context (sees only their own sensitive rows). */
export function asSelf<T>(ctx: Ctx, fn: (tx: Tx) => Promise<T>): Promise<T> {
  const a = requireActor(ctx);
  return withRls(ctx.db, { userId: a.id, bypass: false }, fn);
}

/** Run with RLS bypassed. Call only after an explicit permission check. */
export function asAuthorized<T>(ctx: Ctx, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return withRls(ctx.db, { userId: ctx.actor?.id ?? null, bypass: true }, fn);
}

export async function audit(
  db: DbOrTx,
  actor: { id: string } | null,
  action: string,
  entity: string,
  entityId: string | number | null,
  data?: Record<string, unknown>,
): Promise<void> {
  await db.insert(schema.auditLog).values({
    actorId: actor?.id ?? null,
    action,
    entity,
    entityId: entityId === null ? null : String(entityId),
    data: data ?? null,
  });
}
