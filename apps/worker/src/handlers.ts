import { FAILING_GRADES, campusDate, campusTime, chunkText, classesOn, isoWeekday, plainText, toMinutes, weightedGpa, type SlotException, type SlotRule } from "@nav/core";
import { asSystem, enqueue, eq, schema, sql, type Db, type JobKind, type Tx } from "@nav/db";
import {
  documentPayload,
  documentVerifyUrl,
  embed,
  embeddingsConfigured,
  keyForIssuer,
  notifyUsers,
  objectKey,
  randomCode,
  randomToken,
  renderDocument,
  resolveAudience,
  sendPush,
  sha256Hex,
  signWith,
  storage,
  syncDerivedChannels,
  vectorLiteral,
  type DocumentTemplate,
  type NotificationInput,
} from "@nav/server";

type Handler = (db: Db, payload: Record<string, unknown>) => Promise<void>;

const inIds = (ids: string[]) => sql`(${sql.join(ids.map((i) => sql`${i}`), sql`, `)})`;

// ───────────── notifications ─────────────

const notifyUsersJob: Handler = async (db, p) => {
  const userIds = (p.userIds as string[]) ?? [];
  await db.transaction((tx) => notifyUsers(tx, userIds, p.notification as NotificationInput));
};

const notifyAudience: Handler = async (db, p) => {
  const noticeId = String(p.noticeId);
  const [n] = await db.select().from(schema.notices).where(eq(schema.notices.id, noticeId)).limit(1);
  if (!n || n.withdrawnAt) return;
  const auds = await db.select().from(schema.noticeAudiences).where(eq(schema.noticeAudiences.noticeId, noticeId));
  const ids = (await resolveAudience(db, auds)).filter((id) => id !== n.authorId);
  const notification: NotificationInput = {
    kind: "notice",
    title: `${n.category === "urgent" ? "Urgent: " : ""}${n.title}`,
    body: `${n.issuerLabel} · ${plainText(n.body, 120)}`,
    data: { route: `/notices/${n.id}`, noticeId: n.id, category: n.category },
  };
  for (let i = 0; i < ids.length; i += 500) {
    const chunk = ids.slice(i, i + 500);
    await db.transaction((tx) => notifyUsers(tx, chunk, notification));
  }
};

/** Quiet hours wrap past midnight (e.g. 23:00–07:00). */
function inQuietHours(start: string | null, end: string | null, now: string): boolean {
  if (!start || !end) return false;
  const s = toMinutes(start);
  const e = toMinutes(end);
  const t = toMinutes(now);
  return s <= e ? t >= s && t < e : t >= s || t < e;
}

const pushSend: Handler = async (db, p) => {
  const userIds = (p.userIds as string[]) ?? [];
  if (!userIds.length) return;
  const category = String(p.category ?? "general");
  const urgent = category === "urgent";
  const rows = await db.execute<{ token: string; user_id: string; quiet_hours_start: string | null; quiet_hours_end: string | null; muted: string[] | null; class_reminders: boolean | null }>(sql`
    select t.token, t.user_id, pr.quiet_hours_start::text, pr.quiet_hours_end::text, pr.muted_categories as muted, pr.class_reminders
    from push_tokens t left join user_prefs pr on pr.user_id = t.user_id
    where t.user_id in ${inIds(userIds)}`);
  const now = campusTime();
  const targets = rows.filter((r) => {
    if (category === "class_reminder" && r.class_reminders === false) return false;
    if (!urgent && (r.muted ?? []).includes(category)) return false;
    if (!urgent && inQuietHours(r.quiet_hours_start, r.quiet_hours_end, now)) return false;
    return true;
  });
  if (!targets.length) return;
  const res = await sendPush(targets.map((t) => ({ to: t.token, title: String(p.title ?? ""), body: String(p.body ?? ""), data: (p.data as Record<string, unknown>) ?? {} })));
  if (res.invalidTokens.length) await db.execute(sql`delete from push_tokens where token in ${inIds(res.invalidTokens)}`);
  if (res.errors.length && res.sent === 0) throw new Error(`Push failed: ${res.errors.slice(0, 3).join("; ")}`);
};

// ───────────── documents ─────────────

const TEMPLATE_TITLES: Record<DocumentTemplate, string> = {
  bonafide: "Bonafide Certificate",
  noc: "No Objection Certificate",
  character: "Character Certificate",
  generic: "Certificate",
  event_certificate: "Certificate of Participation",
};

async function holderInfo(tx: Tx, userId: string) {
  const [h] = await tx.execute<{ id: string; name: string; roll_no: string | null; program: string | null; department: string | null; batch: string | null }>(sql`
    select u.id, u.name, u.roll_no, p.name as program, d.name as department, b.name as batch
    from users u left join programs p on p.id = u.program_id left join departments d on d.id = u.department_id left join batches b on b.id = u.batch_id
    where u.id = ${userId}`);
  if (!h) throw new Error(`Holder ${userId} not found`);
  return h;
}

async function issueDocument(
  tx: Tx,
  opts: {
    template: DocumentTemplate;
    title: string;
    holderId: string;
    requestId: string | null;
    issuer: { type: "institute" | "department" | "club"; id: string | null; label: string };
    fields: { label: string; value: string }[];
    refCode: string;
  },
) {
  const h = await holderInfo(tx, opts.holderId);
  const id = crypto.randomUUID();
  const verifyToken = randomToken(16);
  const issuedAt = new Date();
  const refNo = `NITKKR/${opts.refCode}/${issuedAt.getFullYear()}/${randomCode(6)}`;
  const pdf = await renderDocument({
    template: opts.template,
    title: opts.title,
    refNo,
    issuedAt,
    issuerLabel: opts.issuer.label,
    verifyUrl: documentVerifyUrl(verifyToken),
    holder: { name: h.name, rollNo: h.roll_no, program: h.program, department: h.department, batch: h.batch },
    fields: opts.fields,
  });
  const fileId = crypto.randomUUID();
  const name = `${opts.title.replace(/[^A-Za-z0-9]+/g, "-")}-${h.roll_no ?? h.name.split(" ")[0]}.pdf`;
  const key = objectKey(fileId, name, "private");
  await storage().put(key, "private", pdf, "application/pdf");
  const fileHash = sha256Hex(pdf);
  await tx.insert(schema.files).values({ id: fileId, ownerId: h.id, key, name, mime: "application/pdf", size: pdf.length, sha256: fileHash, purpose: "document", status: "ready" });
  const payload = documentPayload({ id, kind: opts.template, title: opts.title, holderId: h.id, holderName: h.name, holderRollNo: h.roll_no, issuedAt, fileSha256: fileHash });
  const keyRow = await keyForIssuer(tx, opts.issuer.type, opts.issuer.id, opts.issuer.label);
  const signed = signWith(keyRow, payload);
  await tx.insert(schema.issuedDocuments).values({
    id,
    requestId: opts.requestId,
    holderId: h.id,
    kind: opts.template,
    title: opts.title,
    fileId,
    payload,
    ...signed,
    verifyToken,
    issuedAt,
  });
  return { id, fileId };
}

const documentIssue: Handler = async (db, p) => {
  await asSystem(db, async (tx) => {
    if (p.template === "event_certificate") {
      const [ev] = await tx
        .select({ e: schema.events, clubName: schema.clubs.name })
        .from(schema.events)
        .leftJoin(schema.clubs, eq(schema.clubs.id, schema.events.clubId))
        .where(eq(schema.events.id, String(p.eventId)));
      if (!ev) return;
      const title = `Certificate of Participation · ${ev.e.title}`;
      const exists = await tx.execute<{ id: string }>(sql`select id from issued_documents where holder_id = ${String(p.holderId)} and kind = 'event_certificate' and title = ${title}`);
      if (exists.length) return;
      await issueDocument(tx, {
        template: "event_certificate",
        title,
        holderId: String(p.holderId),
        requestId: null,
        issuer: ev.e.clubId ? { type: "club", id: ev.e.clubId, label: ev.clubName ?? "Club" } : { type: "institute", id: null, label: "NIT Kurukshetra" },
        fields: [
          { label: "Event", value: ev.e.title },
          { label: "Date", value: ev.e.startsAt.toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "long" }) },
          ...(ev.clubName ? [{ label: "Organised by", value: ev.clubName }] : []),
        ],
        refCode: "EVT",
      });
      await notifyUsers(tx, [String(p.holderId)], { kind: "document.issued", title: "Your certificate is ready", body: ev.e.title, data: { route: "/requests", category: "requests" } });
      return;
    }

    const requestId = String(p.requestId);
    const [row] = await tx
      .select({ r: schema.requests, t: schema.requestTypes, dept: schema.departments })
      .from(schema.requests)
      .innerJoin(schema.requestTypes, eq(schema.requestTypes.id, schema.requests.typeId))
      .innerJoin(schema.users, eq(schema.users.id, schema.requests.requesterId))
      .leftJoin(schema.departments, eq(schema.departments.id, schema.users.departmentId))
      .where(eq(schema.requests.id, requestId));
    if (!row || row.r.status !== "approved" || !row.t.template) return;
    const fields = row.t.fields
      .filter((f) => row.r.data[f.id] !== undefined && row.r.data[f.id] !== "")
      .map((f) => ({ label: f.label, value: String(row.r.data[f.id]) }));
    const { id } = await issueDocument(tx, {
      template: row.t.template as DocumentTemplate,
      title: TEMPLATE_TITLES[row.t.template as DocumentTemplate] ?? row.t.name,
      holderId: row.r.requesterId,
      requestId,
      issuer: row.dept ? { type: "department", id: row.dept.id, label: `Department of ${row.dept.name}` } : { type: "institute", id: null, label: "NIT Kurukshetra" },
      fields,
      refCode: row.t.code.toUpperCase(),
    });
    await tx.update(schema.requests).set({ status: "issued", updatedAt: new Date() }).where(eq(schema.requests.id, requestId));
    await notifyUsers(tx, [row.r.requesterId], {
      kind: "document.issued",
      title: `${row.t.name} is ready`,
      body: "Download the signed PDF from Navigator. Anyone can verify it by scanning its QR code.",
      data: { route: "/requests", documentId: id, category: "requests" },
    });
  });
};

// ───────────── AI indexing ─────────────

async function extractText(fileId: string, db: Db): Promise<string> {
  const [f] = await db.select().from(schema.files).where(eq(schema.files.id, fileId)).limit(1);
  if (!f) throw new Error("File not found");
  const buf = await storage().get(f.key, f.visibility);
  if (f.mime === "application/pdf") {
    const { extractText: pdfText, getDocumentProxy } = await import("unpdf");
    const doc = await getDocumentProxy(new Uint8Array(buf));
    const { text } = await pdfText(doc, { mergePages: true });
    return Array.isArray(text) ? text.join("\n\n") : text;
  }
  if (f.mime.startsWith("text/")) return buf.toString("utf8");
  throw new Error(`Can't extract text from ${f.mime}`);
}

/** Build or refresh the ai_source for a domain object, returning its id and text. */
async function sourceFor(db: Db, kind: string, refId: string): Promise<{ id: string; text: string } | null> {
  const base = process.env.PUBLIC_API_URL ?? "http://localhost:4000";
  let title = "";
  let text = "";
  let url: string | null = null;
  let audience: { scopeType: string; scopeId: string | null; scopeKey: string | null }[] = [];
  if (kind === "notice") {
    const [n] = await db.select().from(schema.notices).where(eq(schema.notices.id, refId));
    if (!n) return null;
    const auds = await db.select().from(schema.noticeAudiences).where(eq(schema.noticeAudiences.noticeId, refId));
    title = n.title;
    text = `${n.title} (${n.issuerLabel}, ${n.publishedAt.toISOString().slice(0, 10)})\n\n${n.body}`;
    url = `${base}/verify/notice/${n.id}`;
    audience = auds.map((a) => ({ scopeType: a.scopeType, scopeId: a.scopeId, scopeKey: a.scopeKey }));
  } else if (kind === "material") {
    const [m] = await db
      .select({ m: schema.courseMaterials, code: schema.courses.code, name: schema.courses.name })
      .from(schema.courseMaterials)
      .innerJoin(schema.courses, eq(schema.courses.id, schema.courseMaterials.courseId))
      .where(eq(schema.courseMaterials.id, refId));
    if (!m) return null;
    title = `${m.code}: ${m.m.title}`;
    text = `${m.code} ${m.name} — ${m.m.title}\n\n${m.m.description ?? ""}`;
    if (m.m.fileId) {
      try {
        text += `\n\n${await extractText(m.m.fileId, db)}`;
      } catch {
        /* non-text file: index the description only */
      }
    }
    url = m.m.url;
  } else if (kind === "experience") {
    const [x] = await db
      .select({ x: schema.experiences, company: schema.companies.name })
      .from(schema.experiences)
      .innerJoin(schema.companies, eq(schema.companies.id, schema.experiences.companyId))
      .where(eq(schema.experiences.id, refId));
    if (!x) return null;
    title = `${x.company} interview experience (${x.x.year}, ${x.x.role})`;
    text = `${title}. Verdict: ${x.x.verdict}.\n\n${x.x.rounds.map((r) => `${r.name}: ${r.details}`).join("\n")}\n\n${x.x.body}`;
  } else if (kind === "drive") {
    const [d] = await db
      .select({ d: schema.drives, company: schema.companies.name })
      .from(schema.drives)
      .innerJoin(schema.companies, eq(schema.companies.id, schema.drives.companyId))
      .where(eq(schema.drives.id, refId));
    if (!d) return null;
    title = `${d.company}: ${d.d.title}`;
    text = `${title}\nType: ${d.d.kind}. ${d.d.ctcLpa ? `CTC ${d.d.ctcLpa} LPA. ` : ""}${d.d.stipendMonthly ? `Stipend Rs ${d.d.stipendMonthly}/month. ` : ""}Apply by ${d.d.applyBy.toISOString().slice(0, 10)}.\n\n${d.d.description}`;
  } else {
    return null;
  }
  const [src] = await db
    .insert(schema.aiSources)
    .values({ kind: kind as "notice", refId, title, url, audience, status: "pending" })
    .onConflictDoUpdate({ target: [schema.aiSources.kind, schema.aiSources.refId], set: { title, url, audience, status: "pending" } })
    .returning();
  return src ? { id: src.id, text } : null;
}

const aiIndex: Handler = async (db, p) => {
  let sourceId: string;
  let text: string;
  if (p.sourceId) {
    const [s] = await db.select().from(schema.aiSources).where(eq(schema.aiSources.id, String(p.sourceId)));
    if (!s) return;
    sourceId = s.id;
    if (s.content) text = `${s.title}\n\n${s.content}`;
    else if (s.kind === "file" && s.refId) text = `${s.title}\n\n${await extractText(s.refId, db)}`;
    else if (s.refId) {
      const built = await sourceFor(db, s.kind, s.refId);
      if (!built) return;
      text = built.text;
    } else return;
  } else {
    const built = await sourceFor(db, String(p.kind), String(p.refId));
    if (!built) return;
    sourceId = built.id;
    text = built.text;
  }
  try {
    const chunks = chunkText(text);
    const vectors = embeddingsConfigured() ? await embed(chunks) : null;
    await db.transaction(async (tx) => {
      await tx.delete(schema.aiChunks).where(eq(schema.aiChunks.sourceId, sourceId));
      for (const [idx, content] of chunks.entries()) {
        const v = vectors?.[idx];
        await tx.execute(sql`
          insert into ai_chunks (source_id, idx, content, embedding)
          values (${sourceId}, ${idx}, ${content}, ${v ? sql`${vectorLiteral(v)}::vector` : sql`null`})`);
      }
      await tx.update(schema.aiSources).set({ status: "indexed", error: null, indexedAt: new Date() }).where(eq(schema.aiSources.id, sourceId));
    });
  } catch (err) {
    await db.update(schema.aiSources).set({ status: "failed", error: err instanceof Error ? err.message.slice(0, 500) : "Indexing failed" }).where(eq(schema.aiSources.id, sourceId));
    throw err;
  }
};

// ───────────── reminders and housekeeping ─────────────

const eventReminders: Handler = async (db) => {
  const events = await db.execute<{ id: string; title: string; starts_at: Date; venue: string | null; room: string | null }>(sql`
    select e.id, e.title, e.starts_at, e.venue, r.code as room from events e left join rooms r on r.id = e.room_id
    where e.status = 'published' and e.starts_at >= now() + interval '45 minutes' and e.starts_at < now() + interval '60 minutes'`);
  for (const ev of events) {
    const going = await db.execute<{ user_id: string }>(sql`select user_id from rsvps where event_id = ${ev.id} and status = 'going'`);
    await db.transaction((tx) =>
      notifyUsers(tx, going.map((g) => g.user_id), {
        kind: "event.reminder",
        title: `Starting in an hour: ${ev.title}`,
        body: ev.room ?? ev.venue ?? "",
        data: { route: `/events/${ev.id}`, category: "club" },
      }),
    );
  }
};

const driveReminders: Handler = async (db) => {
  await asSystem(db, async (tx) => {
    const drives = await tx.execute<{ id: string; title: string; company: string }>(sql`
      select d.id, d.title, c.name as company from drives d join companies c on c.id = d.company_id
      where d.status = 'open' and d.apply_by > now() and d.apply_by < now() + interval '24 hours'`);
    for (const d of drives) {
      const ids = await tx.execute<{ id: string }>(sql`
        select u.id from users u join user_roles ur on ur.user_id = u.id and ur.role = 'student'
        left join academic_records ar on ar.student_id = u.id left join batches b on b.id = u.batch_id
        left join drive_rules r on r.drive_id = ${d.id}
        where u.status = 'active'
          and not exists (select 1 from applications a where a.drive_id = ${d.id} and a.student_id = u.id)
          and (r.min_cgpa is null or ar.cgpa >= r.min_cgpa)
          and (r.max_active_backlogs is null or coalesce(ar.active_backlogs, 0) <= r.max_active_backlogs)
          and (r.department_ids is null or cardinality(r.department_ids) = 0 or u.department_id = any(r.department_ids))
          and (r.program_ids is null or cardinality(r.program_ids) = 0 or u.program_id = any(r.program_ids))
          and (r.graduation_years is null or cardinality(r.graduation_years) = 0 or b.graduation_year = any(r.graduation_years))`);
      await notifyUsers(tx, ids.map((i) => i.id), {
        kind: "drive.deadline",
        title: `Last day to apply: ${d.company}`,
        body: `${d.title}. Applications close within 24 hours.`,
        data: { route: `/placement/${d.id}`, category: "placement" },
      });
    }
  });
};

/** Push a heads-up ~10 minutes before each class (respects the user's class-reminder setting). */
const classReminders: Handler = async (db) => {
  const date = campusDate();
  const now = toMinutes(campusTime());
  const slots = await db.execute<{ id: string; offering_id: string; kind: SlotRule["kind"]; day_of_week: number; start_time: string; end_time: string; room_id: string | null; valid_from: string; valid_to: string }>(sql`
    select t.id, t.offering_id, t.kind, t.day_of_week, t.start_time::text, t.end_time::text, t.room_id, t.valid_from::text, t.valid_to::text
    from timetable_slots t join course_offerings o on o.id = t.offering_id
    where o.is_active and t.day_of_week = ${isoWeekday(date)} and t.valid_from <= ${date} and t.valid_to >= ${date}`);
  const exceptions = await db.execute<{ id: string; slot_id: string | null; offering_id: string; date: string; kind: SlotException["kind"]; new_start_time: string | null; new_end_time: string | null; new_room_id: string | null; note: string | null }>(sql`
    select id, slot_id, offering_id, date::text, kind, new_start_time::text, new_end_time::text, new_room_id, note from timetable_exceptions where date = ${date}`);
  const classes = classesOn(
    date,
    slots.map((s) => ({ id: s.id, offeringId: s.offering_id, kind: s.kind, dayOfWeek: s.day_of_week, startTime: s.start_time, endTime: s.end_time, roomId: s.room_id, validFrom: s.valid_from, validTo: s.valid_to })),
    exceptions.map((x) => ({ id: x.id, slotId: x.slot_id, offeringId: x.offering_id, date: x.date, kind: x.kind, newStartTime: x.new_start_time, newEndTime: x.new_end_time, newRoomId: x.new_room_id, note: x.note })),
  ).filter((c) => c.status !== "cancelled" && toMinutes(c.startTime) - now >= 8 && toMinutes(c.startTime) - now < 13);
  for (const c of classes) {
    const [info] = await db.execute<{ code: string; room: string | null }>(sql`
      select co.code, r.code as room from course_offerings o join courses co on co.id = o.course_id left join rooms r on r.id = ${c.roomId}
      where o.id = ${c.offeringId}`);
    const students = await db.execute<{ student_id: string }>(sql`select student_id from enrollments where offering_id = ${c.offeringId}`);
    if (!students.length || !info) continue;
    await enqueue(
      db,
      "push.send",
      {
        userIds: students.map((s) => s.student_id),
        title: `${info.code} in 10 minutes`,
        body: `${info.room ?? "Room TBA"}${c.status === "room_changed" ? " (room changed)" : ""}`,
        data: { route: "/timetable" },
        category: "class_reminder",
      },
      { dedupeKey: `class:${c.key}` },
    );
  }
};

const expireListings: Handler = async (db) => {
  await db.execute(sql`update listings set status = 'closed' where status = 'open' and expires_at < now()`);
};

const recomputeRecords: Handler = async (db, p) => {
  const studentId = String(p.studentId);
  await asSystem(db, async (tx) => {
    const [existing] = await tx.select().from(schema.academicRecords).where(eq(schema.academicRecords.studentId, studentId));
    if (existing?.source === "imported") return; // the institute ERP stays authoritative
    const rows = await tx.execute<{ credits: string; gp: string; grade: string }>(sql`
      select c.credits, g.grade_points as gp, g.grade from grade_publications g
      join course_offerings o on o.id = g.offering_id join courses c on c.id = o.course_id
      where g.student_id = ${studentId} and g.superseded_at is null`);
    const courses = rows.map((r) => ({ credits: Number(r.credits), gradePoints: Number(r.gp) }));
    const values = {
      cgpa: weightedGpa(courses),
      activeBacklogs: rows.filter((r) => FAILING_GRADES.has(r.grade)).length,
      creditsEarned: rows.filter((r) => !FAILING_GRADES.has(r.grade)).reduce((s, r) => s + Number(r.credits), 0),
      source: "computed",
      updatedAt: new Date(),
    };
    await tx.insert(schema.academicRecords).values({ studentId, ...values }).onConflictDoUpdate({ target: schema.academicRecords.studentId, set: values });
  });
};

const channelsSync: Handler = async (db) => {
  await db.transaction((tx) => syncDerivedChannels(tx).then(() => undefined));
};

const cleanup: Handler = async (db) => {
  await db.execute(sql`delete from jobs where status = 'done' and finished_at < now() - interval '7 days'`);
  await db.execute(sql`delete from sessions where expires_at < now()`);
  await db.execute(sql`delete from notifications where read_at is not null and created_at < now() - interval '180 days'`);
  await db.execute(sql`delete from files where status = 'pending' and created_at < now() - interval '1 day'`);
};

export const handlers: Partial<Record<JobKind, Handler>> = {
  "notify.users": notifyUsersJob,
  "notify.audience": notifyAudience,
  "push.send": pushSend,
  "document.issue": documentIssue,
  "ai.index": aiIndex,
  "reminders.events": eventReminders,
  "reminders.drives": driveReminders,
  "reminders.classes": classReminders,
  "listings.expire": expireListings,
  "records.recompute": recomputeRecords,
  "channels.sync": channelsSync,
  cleanup,
};

export { inQuietHours };
