import type { ClientFrame, RealtimeEvent } from "@nav/contracts";
import { hasRole } from "@nav/core";
import { REALTIME_CHANNEL, sql, type Db } from "@nav/db";
import type postgres from "postgres";
import type { WSContext } from "hono/ws";
import type { SessionActor } from "./context";

type Socket = { ws: WSContext; actor: SessionActor; topics: Set<string> };

/**
 * One LISTEN connection per API process fans Postgres notifications out to sockets.
 * Several API processes can run side by side: each LISTENs, so no broker is needed.
 */
export class RealtimeHub {
  private sockets = new Set<Socket>();
  private byTopic = new Map<string, Set<Socket>>();
  private unlisten: (() => Promise<void>) | null = null;

  constructor(
    private db: Db,
    private client: postgres.Sql,
  ) {}

  async start() {
    const sub = await this.client.listen(REALTIME_CHANNEL, (payload) => {
      try {
        this.dispatch(JSON.parse(payload) as RealtimeEvent);
      } catch {
        /* ignore malformed */
      }
    });
    this.unlisten = sub.unlisten;
  }

  async stop() {
    await this.unlisten?.();
    for (const s of this.sockets) s.ws.close(1001, "Server restarting");
  }

  get size() {
    return this.sockets.size;
  }

  add(ws: WSContext, actor: SessionActor): Socket {
    const s: Socket = { ws, actor, topics: new Set() };
    this.sockets.add(s);
    this.subscribe(s, [`user:${actor.id}`]);
    return s;
  }

  remove(s: Socket) {
    this.sockets.delete(s);
    for (const t of s.topics) this.byTopic.get(t)?.delete(s);
  }

  private subscribe(s: Socket, topics: string[]) {
    for (const t of topics) {
      s.topics.add(t);
      if (!this.byTopic.has(t)) this.byTopic.set(t, new Set());
      this.byTopic.get(t)?.add(s);
    }
  }

  private unsubscribe(s: Socket, topics: string[]) {
    for (const t of topics) {
      if (t === `user:${s.actor.id}`) continue;
      s.topics.delete(t);
      this.byTopic.get(t)?.delete(s);
    }
  }

  /** Only allow topics the user may see. */
  private async allowed(s: Socket, topic: string): Promise<boolean> {
    const [kind, id] = topic.split(":");
    const a = s.actor;
    switch (kind) {
      case "user":
        return id === a.id;
      case "notices":
        return true;
      case "channel": {
        if (hasRole(a, "super_admin")) return true;
        const r = await this.db.execute<{ ok: boolean }>(sql`select exists(select 1 from channel_members where channel_id = ${id} and user_id = ${a.id}) as ok`);
        return Boolean(r[0]?.ok);
      }
      case "attendance": {
        const r = await this.db.execute<{ ok: boolean }>(sql`
          select exists(select 1 from attendance_sessions s join teaching_assignments t on t.offering_id = s.offering_id
                        where s.id = ${id} and t.faculty_id = ${a.id}) as ok`);
        return Boolean(r[0]?.ok) || hasRole(a, "dept_admin");
      }
      case "event":
        return true;
      default:
        return false;
    }
  }

  async onFrame(s: Socket, raw: string) {
    let frame: ClientFrame;
    try {
      frame = JSON.parse(raw) as ClientFrame;
    } catch {
      return s.ws.send(JSON.stringify({ op: "error", message: "Invalid JSON" }));
    }
    if (frame.op === "ping") return s.ws.send(JSON.stringify({ op: "pong" }));
    if (frame.op === "unsub") return this.unsubscribe(s, frame.topics.slice(0, 50));
    if (frame.op === "sub") {
      const ok: string[] = [];
      for (const t of frame.topics.slice(0, 50)) if (typeof t === "string" && (await this.allowed(s, t))) ok.push(t);
      this.subscribe(s, ok);
      return s.ws.send(JSON.stringify({ op: "subscribed", topics: ok }));
    }
    if (frame.op === "typing") {
      const topic = `channel:${frame.channelId}`;
      if (!s.topics.has(topic)) return;
      const evt: RealtimeEvent = { topic, type: "typing", data: { channelId: frame.channelId, userId: s.actor.id, name: s.actor.name } };
      for (const peer of this.byTopic.get(topic) ?? []) if (peer !== s) peer.ws.send(JSON.stringify(evt));
    }
  }

  private dispatch(evt: RealtimeEvent) {
    const subs = this.byTopic.get(evt.topic);
    if (!subs?.size) return;
    const msg = JSON.stringify(evt);
    for (const s of subs) {
      try {
        s.ws.send(msg);
      } catch {
        /* socket closing */
      }
    }
  }
}
