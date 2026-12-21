# Contract notes from the mobile app

Things the app relies on that aren't fully expressed by `packages/contracts`, plus mismatches found while building. The app works around each of these; nothing in `packages/` was edited.

## QR payload scheme (agreed with API)

- Attendance: QR content = `nav:att:<token>` where `<token>` is `attendance.qr().token` (raw). Scanner strips the prefix and calls `attendance.checkin { token }`.
- Event venue: `events.checkinCode().payload` is already `nav:evt:<eventId>:<secret>`; rendered verbatim. Scanner splits on the first `:` after the prefix → `events.selfCheckin { id, secret }`. **`secret` may contain `:`; `eventId` must not.**
- Ticket: QR content = `nav:tkt:<ticketCode>` (app-rendered from `EventView.myRsvp.ticketCode`). Organiser scanning (`events.scanTicket`) should strip the prefix (the app does not have an organiser scan flow yet).
- Verify: any payload containing `/verify/notice/<id>` or `/verify/document/<token>` is routed locally; anything else goes to `verify.resolve`.

## Realtime assumptions

- Client sends `{ op: "typing", channelId }`; the app expects the server to broadcast `{ topic: "channel:<id>", type: "typing", data: { channelId, userId, name } }` to other members.
- Faculty screens subscribe to `attendance:<sessionId>` and expect `attendance.marked` when a student checks in by QR.
- Event detail subscribes to `event:<id>` and expects `event.checkin { checkedIn }`.
- `message.created` for thread replies arrives on `channel:<id>` with `replyToId` set; the app bumps the root's `replyCount` locally.

## Notification routing

`NotificationView.data.route` (and push `data.route`) should be one of the app paths: `/notices/<id>`, `/requests/<id>`, `/chat/<channelId>`, `/chat/thread/<messageId>`, `/placement/<driveId>`, `/placement/applications`, `/events/<id>`, `/courses/<offeringId>`, `/forms/<id>`, `/grievances`, `/mess`. Anything not starting with `/` is ignored.

## Mismatches / gaps

1. **`DeadlineView` (kind `assignment`) has no `offeringId`.** The Home "Coming up" row for an assignment can only open the Courses list, not the specific course. Suggest adding `offeringId?: string` (or a `route`) to `DeadlineView`.
2. **`placement.drives` uses `z.coerce.boolean()` for `eligibleOnly`.** A query string `"false"` coerces to `true`. The app only ever sends `true` or omits it; consider `qBool` like other endpoints. Same for `requests.queue.includeDecided`.
3. **Google ID tokens on native.** Android/iOS OAuth clients can't use the implicit `id_token` flow, so the app uses code + PKCE and exchanges the code on-device. The resulting ID token's `aud` is the Android/iOS client id; `GOOGLE_CLIENT_IDS` on the API must include all three ids. The `nonce` is only checked on web (Google echoes it in the implicit flow); the API should not require a nonce.
4. **Push token platform.** `me.registerPush` takes `platform: ios|android|web`; the app never registers on web (no Expo push on web).
5. **No unread-notification count endpoint.** The header badge reads `Dashboard.unreadNotifications` (and `notifications.list().unread`). Realtime `notification` events bump it locally.
6. **`channels.messages` order.** The app sorts each page newest-first itself and passes `before = oldest id held`; thread replies are treated as oldest-first. Both match the API notes.
7. **`Ok` is `{ ok: boolean }`.** No app code depends on the literal `true`.
8. **Faculty "Take attendance now" from a course page** (no timetable slot) sends the current IST time as `startTime` with `slotId: null`. The API should accept ad-hoc sessions or return a clear error.
9. **`listings.create` photos** are uploaded with `visibility: "public"` so `ListingView.photos[].url` can be a plain URL; avatars too. Notes/resumes/attachments are private and opened via `files.url`.
10. **Exam seating / mess menu for faculty**: the app hides seating/grades/attendance for non-students; `courses.mine` for faculty is assumed to return taught offerings with `attendance: null`.
11. **Absolute URLs from the API use its own configured origin** (`http://localhost:4000/...` for `uploadUrl`, `files.url`, `verifyUrl`, avatars). A phone on the LAN or the Android emulator can't reach `localhost`, so the app rewrites loopback origins to `EXPO_PUBLIC_API_URL`'s origin (`fixUrl` in `src/lib/api.ts`, also injected as the client's `fetch`). Better long-term: build these URLs from a `PUBLIC_API_URL` setting or the request's Host header.
