# Navigator — student & faculty app

Expo SDK 58 (React Native 0.88, React 19.3, Expo Router with typed routes). Android, iOS and web.

## Run it

```bash
# from the repo root, once
pnpm install
# start the API (and seed it) — see AGENTS.md
pnpm db:migrate && pnpm db:seed && pnpm dev

# then the app
cd apps/mobile
grep '^EXPO_PUBLIC_' ../../.env.example > .env    # public client settings for a fresh install
npx expo start                    # press a (Android), i (iOS), w (web), or scan the QR with Expo Go
```

### On a real phone

The phone can't reach `localhost` on your laptop. Point the app at your laptop's LAN IP:

```bash
EXPO_PUBLIC_API_URL=http://192.168.1.23:4000 npx expo start
```

Phone and laptop must be on the same Wi-Fi, and the API must listen on `0.0.0.0` and allow the origin in `WEB_ORIGINS` (only matters for web).

### Android emulator

`localhost` / `127.0.0.1` in `EXPO_PUBLIC_API_URL` is rewritten to `10.0.2.2` automatically on Android (see `src/lib/config.ts`), so the default `http://localhost:4000` works.

### Expo Go vs a development build

| Feature | Expo Go | Dev build (`npx expo run:android` / `eas build --profile development`) |
| --- | --- | --- |
| Everything except below | ✅ | ✅ |
| QR scanning (expo-camera) | ✅ | ✅ |
| Push notifications | ❌ Android (SDK 53+ removed remote push from Expo Go); iOS works only with an EAS `projectId` | ✅ (needs `extra.eas.projectId` in app config) |
| Google sign-in on Android/iOS | ❌ — needs the `in.ac.nitkkr.navigator` package/bundle id that your Google OAuth Android/iOS client is registered for | ✅ |
| Dev login | ✅ | ✅ |

Use dev login (`EXPO_PUBLIC_DEV_LOGIN=true`) for day-to-day work in Expo Go.

## Environment

| Variable | Default | What |
| --- | --- | --- |
| `EXPO_PUBLIC_API_URL` | `http://localhost:4000` | API base URL. WebSocket uses the same host at `/ws`. |
| `EXPO_PUBLIC_DEV_LOGIN` | — | `true` shows the seeded-account picker + email login (API must have `DEV_LOGIN=true`). |
| `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` | — | Google OAuth client for web. |
| `EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID` | — | Google OAuth Android client (package `in.ac.nitkkr.navigator`). |
| `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID` | — | Google OAuth iOS client (bundle id `in.ac.nitkkr.navigator`). |

The Google button is hidden when the client id for the current platform is empty. All three client ids must be listed in the API's `GOOGLE_CLIENT_IDS` (the ID token's `aud` is the platform client id). Sign-in requests `hd=nitkkr.ac.in` and a nonce. Web uses the implicit `id_token` flow; Android/iOS use authorization code + PKCE (Google doesn't allow implicit flow for native clients) and exchange the code for the ID token on the device.

## QR payloads

One scanner (`/scan`) handles every Navigator code. The scheme matches the API exactly:

| Payload | Shown by | Scanner does |
| --- | --- | --- |
| `nav:att:<token>` | Faculty "Show QR" (token from `attendance.qr`, rotated every 15 s) | `attendance.checkin { token }` |
| `nav:evt:<eventId>:<secret>` | Organiser venue code (`events.checkinCode` returns it verbatim) | `events.selfCheckin { id: eventId, secret }` |
| `nav:tkt:<ticketCode>` | A student's RSVP ticket on the event screen | Says "This is an event ticket" (organisers scan these) |
| anything containing `/verify/notice/<id>` | Printed/signed notices | Opens `/verify?kind=notice&id=…` (`verify.notice`) |
| anything containing `/verify/document/<token>` | Issued certificates | Opens `/verify?kind=document&id=…` (`verify.document`) |
| any other text | — | `verify.resolve { payload }`, then routes by `kind`; `unknown` → "Not a Navigator code" |

Parser: `src/lib/scan.ts`. On web, the scanner also has a paste field.

## Deep links & notification routing

Scheme `navigator://`. Push notifications whose `data.route` is an app path (e.g. `/notices/<id>`, `/requests/<id>`, `/chat/<channelId>`, `/placement/<driveId>`, `/events/<id>`, `/courses/<offeringId>`) open that screen when tapped, including on cold start. The notifications list does the same.

## Structure

```
app/                 thin route files only (re-export a screen from src/features)
src/lib/             api client, auth, query client + persistence, realtime, push, i18n, theme, upload, scan parser
src/components/      Card, ListRow, Pill, Button, EmptyState/ErrorState/Skeleton, Avatar, QR, Scanner, MarkdownText,
                     AttendanceRing, Countdown, Chips/Segmented, Field, Sheet, ClassRow, CompassMark…
src/features/<area>/ screen bodies
```

- Data: TanStack Query; dashboard, timetable, attendance, notices, courses, grades, seating, mess menu and profile are persisted to AsyncStorage so they show offline.
- Realtime: one WebSocket per session (`RealtimeProvider`, `useTopic(topic, handler)`), exponential backoff with jitter, reconnects on foreground.
- All network calls go through `client.call(api.x.y, input)` from `@nav/contracts`. Loopback URLs the API returns (upload tickets, signed file URLs) are rewritten to `EXPO_PUBLIC_API_URL`, so a LAN phone works against a dev API that thinks it is `localhost`.
- Bunk calculator, SGPA/CGPA what-if and target-CGPA run on the device via `@nav/core`.

## Checks

```bash
npx tsc --noEmit                    # strict, zero errors (run `npx expo start` once to generate typed-route types)
npx expo export --platform web      # proves Metro resolves the monorepo and every route bundles
npx expo-doctor
```
