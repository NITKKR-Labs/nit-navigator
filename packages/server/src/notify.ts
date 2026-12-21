import { enqueue, publish, schema, sql, type DbOrTx } from "@nav/db";

export type NotificationInput = {
  kind: string;
  title: string;
  body?: string;
  /** `route` is opened in the app when the notification is tapped, e.g. "/notices/<id>". */
  data?: Record<string, unknown> & { route?: string; category?: string };
  push?: boolean;
};

/**
 * Create in-app notifications for users, publish them live, and queue push delivery.
 * Must run inside the transaction of the change that caused it.
 * For large audiences (> 500), enqueue "notify.users" instead and let the worker batch it.
 */
export async function notifyUsers(db: DbOrTx, userIds: string[], n: NotificationInput): Promise<void> {
  const unique = [...new Set(userIds)];
  if (unique.length === 0) return;
  if (unique.length > 500) {
    for (let i = 0; i < unique.length; i += 500) {
      await enqueue(db, "notify.users", { userIds: unique.slice(i, i + 500), notification: n });
    }
    return;
  }
  const rows = await db
    .insert(schema.notifications)
    .values(unique.map((userId) => ({ userId, kind: n.kind, title: n.title, body: n.body ?? "", data: n.data ?? {} })))
    .returning();
  for (const row of rows) {
    await publish(db, `user:${row.userId}`, "notification", {
      id: row.id,
      kind: row.kind,
      title: row.title,
      body: row.body,
      data: row.data,
      readAt: null,
      createdAt: row.createdAt.toISOString(),
    });
  }
  if (n.push !== false) {
    await enqueue(db, "push.send", {
      userIds: unique,
      title: n.title,
      body: n.body ?? "",
      data: n.data ?? {},
      category: n.data?.category ?? n.kind,
    });
  }
}

export type AudienceRow = { scopeType: string; scopeId: string | null; scopeKey: string | null };

/**
 * User ids matching a notice audience. Empty audience = every active user.
 * Mirrors `audienceIncludes` in @nav/core, but in SQL.
 */
export async function resolveAudience(db: DbOrTx, audiences: AudienceRow[]): Promise<string[]> {
  if (audiences.length === 0) {
    const rows = await db.execute<{ id: string }>(sql`select id from users where status = 'active'`);
    return rows.map((r) => r.id);
  }
  const parts = audiences.map((a) => {
    switch (a.scopeType) {
      case "institute":
        return sql`select id from users where status = 'active'`;
      case "department":
        return sql`select id from users where department_id = ${a.scopeId}`;
      case "program":
        return sql`select id from users where program_id = ${a.scopeId}`;
      case "batch":
        return sql`select id from users where batch_id = ${a.scopeId}`;
      case "section":
        return sql`select id from users where section_id = ${a.scopeId}`;
      case "club":
        return sql`select user_id as id from club_members where club_id = ${a.scopeId}`;
      case "hostel":
        return sql`select id from users where hostel = ${a.scopeKey}`;
      case "role":
        return sql`select user_id as id from user_roles where role::text = ${a.scopeKey}`;
      default:
        return sql`select null::uuid as id where false`;
    }
  });
  const union = sql.join(parts, sql` union `);
  const rows = await db.execute<{ id: string }>(sql`select distinct u.id from (${union}) x join users u on u.id = x.id where u.status = 'active'`);
  return rows.map((r) => r.id);
}
