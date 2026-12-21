# NIT Navigator — architecture spec

Locked on 21 October 2026. The living product spec (features, roles, decisions) is the "NIT Navigator — Build Spec" doc; this file records how the code implements it.

## Shape

```
 Admin console (Next.js)     Student app (Expo: Android, iOS, web)
            \                      /
             HTTPS + WebSocket (/ws)
                      |
   ┌──────────── Backend: one TypeScript codebase ─────────────┐
   │  API (Hono)                          Worker                │
   │  identity · academics · attendance   push and email        │
   │  notices · events · community        PDFs and signing      │
   │  placement · requests · hostel · AI  reminders · AI index  │
   └──────────────────────┬─────────────────────────────────────┘
                          |
   PostgreSQL: records, RLS, audit · pgvector + full-text · jobs table · LISTEN/NOTIFY
   Object store: local disk or S3/R2/MinIO (private + public)
   External: Google OAuth · OpenAI-compatible LLM gateway · Expo push
```

## Principles

- **Contract first.** `packages/contracts` defines all 195 endpoints (method, path, Zod input, response type). The API registers a handler for each (a test fails if one is missing); clients call `client.call(api.group.name, input)`.
- **One database.** No Redis or broker. `enqueue()` writes background jobs in the same transaction as the change that caused them (transactional outbox); the worker claims them with `FOR UPDATE SKIP LOCKED`. `publish()` sends realtime events via `pg_notify`, delivered only on commit.
- **Defence in depth.** Handlers check roles with scoped grants (`hasRole(actor, role, scope)`); sensitive tables (marks, grades, attendance records, academic records, requests, issued documents) also have `FORCE ROW LEVEL SECURITY`, and the API connects as a non-owner role so a forgotten filter returns nothing instead of someone else's data.
- **Signed, verifiable output.** Notices and documents are signed with per-issuer Ed25519 keys (private keys sealed with AES-256-GCM at rest). Verification re-hashes the canonical payload; documents also bind the PDF's SHA-256.
- **Pure logic is shared.** Bunk calculator, SGPA/CGPA, eligibility, timetable expansion, approval routing and audience matching live in `packages/core`, run on the server and in the app, and are unit-tested.

## Modules (API)

| Module | Endpoints | Notes |
| --- | --- | --- |
| identity | 16 | Auth, profile, files, notifications, people search. Google ID-token verification (jose), hashed session tokens, dev login gated by `DEV_LOGIN` |
| dashboard | 1 | Today's classes, now/next, at-risk attendance, unread notices, deadlines, events, meals |
| timetable | 9 | Recurring slots + dated exceptions; clash detection; CSV import; students notified of changes |
| academics | 26 | Courses, offerings, materials with votes, assessments, versioned marks and grades, exam seating |
| attendance | 8 | Manual roll call and rotating HMAC QR check-in (15 s windows) |
| notices | 10 | Audience targeting, per-issuer signing, public verify pages, RSS and ICS feeds |
| events | 23 | Events, RSVP tickets, venue QR and ticket scanning, certificates; clubs and recruitment forms |
| community | 24 | Derived channels (campus, dept, batch, section, hostel, club, course), DMs, threads, polls, reactions, moderation, listings |
| placement | 18 | Drives, eligibility rules, applications, rounds, offers, interview experiences, stats |
| services | 27 | Request workflows → signed PDFs, mess menus and ratings, hostel complaints, grievances, faculty finder |
| admin | 24 | Org tree, map, users, CSV imports, roles, audit log, signing keys |
| ai | 9 | Hybrid retrieval (full-text + pgvector, reciprocal rank fusion), user-scoped tools, citations |

## Deviations from the first spec draft (and why)

| Draft said | Built | Why |
| --- | --- | --- |
| oRPC / tRPC | Contract package + Hono | Same end-to-end types, no RPC-specific runtime in the app |
| pg-boss | `jobs` table + SKIP LOCKED | Enqueue inside the domain transaction; one less dependency |
| Better Auth | Google ID-token verification + session table | One flow for app and console, no auth vendor |
| Vercel AI SDK | Plain OpenAI-compatible client | Works with any gateway (Routstr, Ollama) with tool calling |
| MapLibre | SVG campus schematic + Google Maps directions | Works in Expo Go, no tile server |

## Data ownership

v1 is the system of record for attendance, marks it collects, notices, events, chat and requests. Rolls, timetables, results and CGPA can be imported by CSV. `academic_records.source = 'imported'` marks ERP data as authoritative; computed CGPA never overwrites it.
