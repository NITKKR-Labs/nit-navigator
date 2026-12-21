/**
 * QR payload scheme shared with the API (see README "QR payloads").
 *
 *   nav:att:<token>                 classroom attendance (faculty screen shows it; token from attendance.qr)
 *   nav:evt:<eventId>:<secret>      event venue self check-in (payload from events.checkinCode)
 *   nav:tkt:<ticketCode>            a student's event ticket (organisers scan it)
 *   …/verify/notice/<id>            signed notice verification URL
 *   …/verify/document/<token>       issued document verification URL
 *   anything else                   sent to verify.resolve and routed by its result
 */
export type ScanTarget =
  | { kind: "attendance"; token: string }
  | { kind: "event"; eventId: string; secret: string }
  | { kind: "ticket"; ticketCode: string }
  | { kind: "verifyNotice"; id: string }
  | { kind: "verifyDocument"; token: string }
  | { kind: "unknown"; payload: string };

export const QR_PREFIX = { attendance: "nav:att:", event: "nav:evt:", ticket: "nav:tkt:" } as const;

export const attendancePayload = (token: string) => `${QR_PREFIX.attendance}${token}`;
export const ticketPayload = (code: string) => `${QR_PREFIX.ticket}${code}`;

export function parseScan(raw: string): ScanTarget {
  const data = raw.trim();
  if (data.startsWith(QR_PREFIX.attendance)) {
    const token = data.slice(QR_PREFIX.attendance.length);
    if (token) return { kind: "attendance", token };
  }
  if (data.startsWith(QR_PREFIX.event)) {
    const rest = data.slice(QR_PREFIX.event.length);
    const i = rest.indexOf(":");
    if (i > 0 && i < rest.length - 1) return { kind: "event", eventId: rest.slice(0, i), secret: rest.slice(i + 1) };
  }
  if (data.startsWith(QR_PREFIX.ticket)) {
    const ticketCode = data.slice(QR_PREFIX.ticket.length);
    if (ticketCode) return { kind: "ticket", ticketCode };
  }
  const notice = data.match(/\/verify\/notice\/([^/?#\s]+)/);
  if (notice?.[1]) return { kind: "verifyNotice", id: decodeURIComponent(notice[1]) };
  const doc = data.match(/\/verify\/document\/([^/?#\s]+)/);
  if (doc?.[1]) return { kind: "verifyDocument", token: decodeURIComponent(doc[1]) };
  return { kind: "unknown", payload: data };
}
