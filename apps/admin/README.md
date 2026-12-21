# Navigator staff console (`@nav/admin`)

The Next.js console that faculty, department admins, the placement cell, wardens and club
coordinators use to run NIT Navigator. It is a client-side app (App Router, TanStack Query) that
talks only to the API through the typed contract in `@nav/contracts`.

## Run it

```bash
# from the repo root
pnpm install
pnpm dev                              # api :4000, worker, admin :3000

# or just the console (expects the API on NEXT_PUBLIC_API_URL)
pnpm --filter @nav/admin dev          # http://localhost:3000

# checks
pnpm --filter @nav/admin typecheck
cd apps/admin && npx next build && npx next start --port 3000
```

With the API seeded (`pnpm db:migrate && pnpm db:seed`) and `NEXT_PUBLIC_DEV_LOGIN=true`, the login
page lists the seeded accounts. `admin@nitkkr.ac.in` is a super admin and sees every page.

The API must allow the console's origin in `WEB_ORIGINS` (the default includes
`http://localhost:3000`).

## Environment

Set these in the repo-root `.env` (picked up automatically by `next.config.ts`), in
`apps/admin/.env.local`, or in the shell. Shell and `apps/admin/.env*` values win over the root file.
They are inlined at build time, so rebuild after changing them.

| Variable | Default | Purpose |
| --- | --- | --- |
| `NEXT_PUBLIC_API_URL` | `http://localhost:4000` | Base URL of `apps/api`. |
| `NEXT_PUBLIC_DEV_LOGIN` | unset (off) | `true` shows the seeded-account picker and email sign-in on `/login`. Must match `DEV_LOGIN=true` on the API. Never enable in production. |
| `NEXT_PUBLIC_GOOGLE_CLIENT_ID` | unset | Google OAuth web client id. When set, `/login` loads Google Identity Services and shows the Google button; the ID token goes to `POST /auth/google` with `client: "admin"`. |

## How it fits together

- `src/lib/auth.tsx` creates the API client (`createClient`) with the bearer token kept in
  `localStorage` (`nav.admin.token`). Any 401 clears the token and returns to `/login`. Only users
  whose `me.isStaff` is true get past the console gate; others see a "this console is for staff"
  screen.
- `src/lib/query.ts` has `useApi(api.x.y, input)` and `useApiMutation(api.x.y, { invalidate, success })`.
  Query keys start with the endpoint's method and path, so invalidating an endpoint refreshes every
  cached call to it. Mutation errors surface `ApiError.message` in a toast, or inline when a form
  passes `silent: true` and renders `<InlineError>`.
- `src/lib/permissions.ts` hides navigation and actions with `hasRole` from `@nav/core`. It is a
  convenience only: the API is the gate, and a `forbidden` response is shown as-is.
- Dates are formatted in IST (`src/lib/format.ts`); `datetime-local` inputs are read and written as
  IST wall-clock time.
- Shared building blocks live in `src/components`: `DataTable`, `Dialog`/`Drawer`/`ConfirmButton`,
  form controls, `StatusPill`, `EmptyState`, `PageHeader`, `CsvImportDialog` (dry run first),
  `AudienceBuilder`, `UserPicker`, `RoleGrantForm`, `FileUploader` (via `client.upload`).
- Design tokens (brand cobalt, amber accent, light and dark surfaces) are CSS variables in
  `src/app/globals.css`, mapped to Tailwind v4 utilities with `@theme`. Inter is self-hosted from
  `src/app/fonts` (SIL OFL) with `next/font/local`, so builds don't need network access.

## Pages

| Route | What it does |
| --- | --- |
| `/login` | Dev account picker and email sign-in, Google sign-in |
| `/` | KPIs, requests waiting for you, open reports, recent notices |
| `/users` | People table (search, role/department/section filters, pagination), person drawer (edit, grant/revoke roles), add person, CSV import of people and academic records |
| `/org` | Department → programme → batch → section tree with create forms |
| `/map` | Buildings and rooms tables with create forms |
| `/courses` | Course catalogue: search, create, edit |
| `/offerings`, `/offerings/[id]` | Offerings list and create; detail with roster and attendance, assessments, marks grid (spreadsheet paste), final grade publishing, faculty and settings |
| `/timetable` | Weekly grid per section, slot create/edit/delete, one-off exceptions, CSV import |
| `/exams` | Exam seating CSV import |
| `/notices`, `/notices/new`, `/notices/[id]` | Notices list; composer with Markdown preview, audience builder and attachments; detail with signature check, verify QR and withdraw |
| `/events`, `/events/[id]` | Events list and create/edit; detail with attendees, ticket scanner, full-screen check-in QR (refreshes every 60 s) and certificates |
| `/clubs`, `/clubs/[slug]` | Clubs list and create; members, recruitment form builder, responses, profile |
| `/placement`, `/placement/[id]`, `/placement/companies` | Drives with season stats; drive editor, eligibility rules, rounds, applicants with bulk status and CSV export; companies |
| `/requests`, `/requests/types` | Approval queue with decision panel; request type builder (fields and approval chain) |
| `/hostel/mess`, `/hostel/complaints` | Weekly mess menu editor with ratings; complaints board |
| `/moderation` | Community reports queue and derived-channel sync |
| `/grievances` | Grievance list and responses |
| `/ai` | Assistant knowledge sources and model status |
| `/security/keys`, `/security/audit` | Signing keys; audit log |
| `/verify` | Public check of a notice or document from its verify link or code |
