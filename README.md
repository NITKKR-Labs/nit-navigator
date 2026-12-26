# NIT Navigator

**[Open the interactive demo](https://nitkkr-navigator.pages.dev/)** · [Demo guide](apps/demo/README.md) · No sign-in required

Try **Request document → Submit request → Review as staff → Approve**. Switch back to **Student** and open **Requests** to see the result. The demo keeps changes in your browser tab and uses the project's [shared calculation and approval logic](packages/core/src).

Students can check their timetable, plan attendance and request documents. Faculty can record attendance, enter marks and share signed notices. Staff manage placements, approvals and hostel services through a separate console.

An independent student project from [NITKKR Labs](https://github.com/NITKKR-Labs). The demo uses fictional people, student records and policies. It has no official affiliation with NIT Kurukshetra.

![Staff console showing demo attendance, requests and placements](docs/admin.png)

## Architecture

```
apps/
  demo/     Standalone browser demo with sample data
  mobile/   Expo app (Android, iOS, web) for students and faculty
  admin/    Next.js console for staff
  api/      Hono HTTP + WebSocket API (195 endpoints)
  worker/   Background jobs: notifications, push, signed PDFs, AI indexing, reminders
packages/
  contracts/  The API contract: every endpoint's path, Zod input and response type + typed client
  core/       Pure domain logic (bunk calculator, grades, eligibility, timetable, roles) with tests
  db/         Drizzle schema (68 tables), migrations with row-level security, outbox helpers
  server/     Server-only shared code: env, Ed25519 signing, storage, AI, push, PDFs
```

One codebase, one database. Everything durable is in PostgreSQL: records, chat, the job queue (`jobs` table), realtime fan-out (`LISTEN/NOTIFY`), full-text search and AI embeddings (`pgvector`). See the [architecture notes](SPEC.md) and [development guide](AGENTS.md).

## Run it locally

Use Node.js 22 or 24, pnpm 10 and PostgreSQL 16 with pgvector. Start from the repository root. The following example creates a disposable local database. Use a free port 5432 and keep development sign-in on a trusted machine.

```bash
pnpm install --frozen-lockfile
cp .env.example .env
grep '^EXPO_PUBLIC_' .env.example > apps/mobile/.env

docker run --name navigator-demo -d -p 127.0.0.1:5432:5432 \
  -e POSTGRES_USER=nav -e POSTGRES_PASSWORD=nav -e POSTGRES_DB=navigator \
  pgvector/pgvector:pg16
until docker exec navigator-demo pg_isready -h 127.0.0.1 -U nav -d navigator; do sleep 1; done
pnpm db:migrate
pnpm db:seed
pnpm dev
```

In another terminal, run `pnpm dev:mobile` and press **w** for the Expo web app. The staff console runs at [localhost:3000](http://localhost:3000) and the API at [localhost:4000](http://localhost:4000). For a physical device, follow the [Expo guide](apps/mobile/README.md). No external AI service or Google account is required for this demo.

### A short walkthrough

1. Choose **Aarav Malhotra** on the student sign-in screen. Open the timetable and compare his attendance in Engineering Economics with the 75% threshold. The example shows how many consecutive classes he needs to attend.
2. Use **Ask AI** to look up an attendance policy and open the source. With no model configured, the assistant uses full-text search.
3. Open the staff console and select the **Super admin** demo. Review a pending certificate request, then inspect the audit log.

[Student home](docs/student.png) · [Timetable](docs/timetable.png) · [Staff dashboard](docs/admin.png)

### Demo accounts

With `DEV_LOGIN=true` (the default in `.env.example`) the login screens list these. They don't need passwords and only work in development.

| Email | Who |
| --- | --- |
| admin@nitkkr.ac.in | Super admin |
| hod.cse@nitkkr.ac.in | HOD and faculty, Computer Engineering |
| prof.sharma@nitkkr.ac.in | Faculty, CSE (Machine Learning, Information Security) |
| prof.mehta@nitkkr.ac.in | Faculty and dept admin, Mathematics |
| tpo@nitkkr.ac.in | Training & Placement |
| warden.h4@nitkkr.ac.in | Warden, Hostel 4 |
| aarav@nitkkr.ac.in | Student, CSE 2027 A, Hostel 4, Coding Club core |
| riya@nitkkr.ac.in | Student, class rep, Coding Club coordinator |
| kabir@nitkkr.ac.in | Student, Mathematics & Computing 2027 |

## Tests

Create a separate test database once in the demo container. The integration suite resets this database on each run. Never point it at a database you need to keep.

```bash
docker exec navigator-demo createdb -U nav navigator_test
pnpm test        # core unit tests, worker tests, and the API integration suite
pnpm typecheck
```

The API suite rebuilds a `navigator_test` database (reset → migrate → seed) and drives every role's main flows through the real typed client: signed-notice tampering, QR attendance, RLS isolation, placement eligibility, approvals, chat moderation, uploads and more. Point it elsewhere with `TEST_DATABASE_ADMIN_URL` and `TEST_DATABASE_URL`.

## Going live

1. **Google sign-in.** In Google Cloud Console create OAuth client IDs (Web for the admin console and Expo web, Android and iOS for the app). Put them in `GOOGLE_CLIENT_IDS` (comma-separated), `NEXT_PUBLIC_GOOGLE_CLIENT_ID`, and the `EXPO_PUBLIC_GOOGLE_*` variables. Keep `ALLOWED_EMAIL_DOMAINS=nitkkr.ac.in`.
2. **Bootstrap an admin.** Put your institute email in `BOOTSTRAP_ADMINS`; you become super admin on first sign-in. Import students and staff from CSV in the admin console (People → Import).
3. **Secrets.** Generate `KEY_ENCRYPTION_SECRET` and `FILE_URL_SECRET` with `openssl rand -base64 32`. Losing `KEY_ENCRYPTION_SECRET` means old signing keys can't sign again (old signatures still verify). Set `DEV_LOGIN=false`, `NEXT_PUBLIC_DEV_LOGIN=false` and `EXPO_PUBLIC_DEV_LOGIN=false`. Replace all development credentials before deploying.
4. **Deploy.** `docker compose up -d --build` on one VPS runs Postgres, migrations, the API, the worker and the admin console. Put Caddy or Nginx in front for HTTPS. For files at scale set `STORAGE_DRIVER=s3` with Cloudflare R2 or MinIO.
5. **AI (optional).** Set `LLM_BASE_URL`, `LLM_API_KEY` and `LLM_MODEL` to any OpenAI-compatible endpoint (Routstr, OpenRouter, a local Ollama). Add `EMBEDDING_*` for vector search; otherwise the assistant uses full-text search and still cites sources.
6. **Push.** Build the app with EAS (`eas build`) so Expo push tokens work; Expo Go supports push only partially.

## Verifying a notice or document

Every notice and issued PDF is signed with an Ed25519 key that belongs to its issuer (a department, the T&P cell, a club). The QR on a PDF and the "Verified" badge on a notice open `/verify/notice/<id>` or `/verify/document/<token>`, which re-checks the signature and content hash. Public keys are listed at `/verify/keys`, so anyone can verify independently.

## Data from the institute ERP

v1 owns its data: faculty take attendance in the app, admins import timetables, rolls, results and CGPA by CSV. When the institute can provide a scheduled export or read API from Samarth, add an importer job in `apps/worker` that writes the same tables.
