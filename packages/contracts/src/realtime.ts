import type { MessageView, NotificationView } from "./models";

/**
 * WebSocket protocol at GET /ws?token=<session token>.
 * Client → server: { op: "sub", topics: string[] } | { op: "unsub", topics: string[] } | { op: "ping" }
 * Server → client: RealtimeEvent | { op: "pong" } | { op: "error", message }
 *
 * Topics a client may subscribe to:
 *   user:<own id>        personal notifications, request/application updates
 *   channel:<id>         messages in a channel the user belongs to
 *   notices              new notices (the client filters by fetching; payload is minimal)
 *   attendance:<sessionId>  live roster while a faculty member takes attendance
 *   event:<id>           live check-in counts
 * The server always subscribes the socket to `user:<own id>` on connect.
 */
export type RealtimeEvent =
  | { topic: string; type: "message.created"; data: MessageView }
  | { topic: string; type: "message.updated"; data: MessageView }
  | { topic: string; type: "message.deleted"; data: { id: number; channelId: string } }
  | { topic: string; type: "notification"; data: NotificationView }
  | { topic: string; type: "notice.published"; data: { id: string; title: string; category: string } }
  | { topic: string; type: "attendance.marked"; data: { sessionId: string; studentId: string; status: string } }
  | { topic: string; type: "event.checkin"; data: { eventId: string; checkedIn: number } }
  | { topic: string; type: "typing"; data: { channelId: string; userId: string; name: string } }
  | { topic: string; type: string; data: unknown };

export type ClientFrame =
  | { op: "sub"; topics: string[] }
  | { op: "unsub"; topics: string[] }
  | { op: "typing"; channelId: string }
  | { op: "ping" };
