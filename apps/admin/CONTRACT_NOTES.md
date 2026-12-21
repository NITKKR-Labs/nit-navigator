# Contract notes from the admin console

Gaps and mismatches found while building `apps/admin` against `packages/contracts`. None of these
block the console; each has a workaround in place. Suggested contract changes are listed so the
backend owner can decide.

## 1. `OfferingDetail` has no `minAttendancePct` / `isActive` for staff

`offerings.get` returns `OfferingDetail` (extends `CourseCard`), whose `attendance` is the
**student's** stats and is `null` for staff. The offering's own minimum attendance and active flag
only exist on `OfferingAdminView`.

- Workaround: the offering settings tab calls `offerings.list({ sectionId, courseId })` and picks the
  matching row.
- Suggest: add `minAttendancePct: number` and `isActive: boolean` to `OfferingDetail`.
- Also note `OfferingDetail` uses `offeringId` (from `CourseCard`) rather than `id`, unlike every
  other detail view.

## 2. No staff read-back of published grades

`offerings.publishGrades` writes grades but no endpoint returns the current grade sheet for an
offering. The grades tab therefore starts empty each time, and republishing means re-entering or
re-pasting every grade.

- Suggest: `GET /offerings/:id/grades → { version, publishedAt, entries: { student, grade }[] }`.

## 3. No way to edit a club member's title without re-adding

`clubs.addMember` is used as an upsert to change a member's role (confirmed against the running API:
re-adding an existing member updates role and title). That works but isn't documented.

- Suggest: document upsert semantics on `addMember`, or add `PATCH /clubs/:id/members/:userId`.

## 4. Recruitment forms can't be edited, closed early or deleted

Only `clubs.createForm` exists. A typo in a question, or closing a form early, needs a new form.

- Suggest: `PATCH /forms/:id` (title, description, closesAt) at minimum.

## 5. Request field labels aren't on `RequestView`

`RequestView.data` is keyed by field id. To show labels, the console also loads `requests.types`
and looks up `fields` by `type.id`.

- Suggest: include `fields: RequestField[]` (or a `{ id, label, value }[]`) on `RequestView`.

## 6. Several admin objects are create-only

- Companies: create only (`placement.createCompany`); no edit for name, website or logo.
- Rounds: `placement.addRound` only; no edit or delete.
- Courses, buildings, rooms, departments, programmes, batches, sections: create only (courses also
  have update). Renames have to happen in the database.

## 7. `notices.list` doesn't say whether a notice can be withdrawn

The console shows "Withdraw" to the author and super admins; anyone else who clicks would get the
API's forbidden message. A `canWithdraw` (or `canManage`) flag on `NoticeView` would make the UI exact.

## 8. Boolean query params use two different coercions

`qBool` (accepts `"true"`/`"false"`) is used by notices/events/listings, but `placement.drives`
(`eligibleOnly`) and `requests.queue` (`includeDecided`) use `z.coerce.boolean()`, which turns the
string `"false"` into `true` if the server parses with the contract schema as written. (The running
API returned the same rows for `includeDecided=false` and no param, so it may already special-case
this.) The console sidesteps it by sending `true` or omitting the param, never `false`.

- Suggest: switch both to `qBool`.

## 9. QR payload prefixes aren't in the contract

Ticket QR codes are `nav:tkt:<ticketCode>` and venue check-in codes are `nav:evt:<eventId>:<secret>`
(confirmed by the coordinator). The scanner strips `nav:tkt:` before calling `events.scanTicket`.
These formats live only in prose.

- Suggest: export the prefixes (and a tiny parse/format helper) from `@nav/contracts` or `@nav/core`
  so the app, API and console can't drift.

## 10. Small type nits

- `RecruitmentFormView.responseCount` is `number | null` with no note on when it is null (the
  console treats null as 0).
- `ai.addSource` `audience[].scopeType` is a plain `string`, while notices use `audienceScopeEnum`.
  The console sends the same values as notices.
