# AGENTS.md — how to work in this repo

Read this before changing anything. It applies to humans and coding agents alike.

## Map

| Folder | What | Owner |
| --- | --- | --- |
| `packages/db` | Drizzle schema, migrations, seed, RLS + outbox helpers | Backend |
| `packages/core` | Pure domain logic (bunk calculator, grades, eligibility, timetable expansion, roles). No I/O, runs everywhere. | Backend |
| `packages/contracts` | The API contract: every endpoint's method, path, Zod input and response type + typed client | Backend (changes reviewed by app + admin owners) |
| `packages/server` | Server-only shared code: signing, storage, AI, push, PDFs | Backend |
| `apps/api` | Hono HTTP + WebSocket server. One folder per module under `src/modules`. | Backend |
| `apps/worker` | Background jobs from the `jobs` table: notifications, push, PDFs, AI indexing, reminders | Backend |
| `apps/admin` | Next.js staff console | Admin |
| `apps/mobile` | Expo app (Android, iOS, web) for students and faculty | App |

## Rules

1. **Contract first.** A new or changed endpoint starts in `packages/contracts`. The API, admin and app all import from there. Never hand-write a fetch URL in a client.
2. **One database.** Everything durable lives in Postgres. No Redis, no second store. Realtime is `pg_notify`; background work is the `jobs` table.
3. **Side effects go through the outbox.** Inside the transaction that causes them, call `enqueue(tx, kind, payload)` for background work and `publish(tx, topic, type, data)` for realtime. Both fire only if the transaction commits.
4. **Sensitive tables need an RLS context.** `marks`, `grade_publications`, `attendance_records`, `academic_records`, `requests`, `issued_documents` are invisible unless you use `withRls(db, { userId, bypass }, fn)`. Students get `userId = self`; set `bypass: true` only after an explicit policy check for staff.
5. **Authorise in the handler, scope in the query.** Check roles with `hasRole(actor, role, scope)` from `@nav/core`, then filter rows to that scope. Never trust ids from the client to imply permission.
6. **Pure logic goes in `packages/core` with tests.** If it doesn't need the database or network, it belongs there.
7. **Times are IST.** Use `campusDate()` / `campusTime()` from core. Store instants as `timestamptz`, calendar dates as `date`, wall-clock times as `time`.
8. **Audit staff writes.** Call `audit(...)` in every handler that a non-student role uses to change data.
9. **No secrets in the repo.** `.env` is local; `.env.example` documents every variable.

## Commands

```bash
pnpm install
pnpm db:migrate && pnpm db:seed   # fresh dev database with demo data
pnpm dev                          # api :4000, worker, admin :3000
pnpm dev:mobile                   # Expo
pnpm test && pnpm typecheck
```

## Dev accounts (seeded, DEV_LOGIN=true only)

| Email | Role |
| --- | --- |
| admin@nitkkr.ac.in | Super admin |
| hod.cse@nitkkr.ac.in | Dept admin, CSE |
| prof.sharma@nitkkr.ac.in | Faculty, CSE |
| prof.mehta@nitkkr.ac.in | Faculty, Mathematics |
| tpo@nitkkr.ac.in | Placement coordinator |
| warden.h4@nitkkr.ac.in | Hostel warden, Hostel 4 |
| aarav@nitkkr.ac.in | Student, CSE 2027 section A |
| riya@nitkkr.ac.in | Student + club coordinator (Coding Club) + class rep |
| kabir@nitkkr.ac.in | Student, Mathematics & Computing 2027 |
