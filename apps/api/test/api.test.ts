import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ApiError, api, createClient, listEndpoints, type ApiClient } from "@nav/contracts";
import { campusDate } from "@nav/core";
import { createDb, sql } from "@nav/db";
import { createApp } from "../src/app";
import { implementations } from "../src/registry";

const { db, client: pg } = createDb(process.env.DATABASE_URL, { max: 5 });
const { app } = createApp({ db });
const BASE = "http://localhost:4000";
const appFetch = ((input: string | URL | Request, init?: RequestInit) => app.request(String(input), init)) as typeof fetch;

async function login(email: string): Promise<ApiClient> {
  const anon = createClient({ baseUrl: BASE, fetch: appFetch });
  const { token } = await anon.call(api.auth.dev, { email, client: "mobile" });
  return createClient({ baseUrl: BASE, fetch: appFetch, getToken: () => token });
}

let admin: ApiClient, hod: ApiClient, sharma: ApiClient, tpo: ApiClient, warden: ApiClient, aarav: ApiClient, riya: ApiClient, kabir: ApiClient;

beforeAll(async () => {
  [admin, hod, sharma, tpo, warden, aarav, riya, kabir] = (await Promise.all(
    ["admin", "hod.cse", "prof.sharma", "tpo", "warden.h4", "aarav", "riya", "kabir"].map((u) => login(`${u}@nitkkr.ac.in`)),
  )) as [ApiClient, ApiClient, ApiClient, ApiClient, ApiClient, ApiClient, ApiClient, ApiClient];
});
afterAll(async () => {
  await pg.end();
});

describe("contract coverage", () => {
  it("implements every endpoint exactly once", () => {
    const implemented = new Set(implementations.map((i) => i.endpoint));
    const missing = listEndpoints().filter(([, ep]) => !implemented.has(ep)).map(([n]) => n);
    expect(missing).toEqual([]);
    expect(implementations.length).toBe(listEndpoints().length);
  });
});

describe("auth", () => {
  it("rejects anonymous calls and bad domains", async () => {
    const anon = createClient({ baseUrl: BASE, fetch: appFetch });
    await expect(anon.call(api.me.get)).rejects.toMatchObject({ status: 401 });
    await expect(anon.call(api.auth.dev, { email: "someone@gmail.com", client: "mobile" })).rejects.toMatchObject({ status: 403 });
    const accounts = await anon.call(api.auth.devAccounts);
    expect(accounts.length).toBe(9);
  });
  it("returns the profile with roles", async () => {
    const me = await riya.call(api.me.get);
    expect(me.isStudent).toBe(true);
    expect(me.roles.map((r) => r.role).sort()).toEqual(["class_rep", "club_coordinator", "student"]);
    expect(me.clubs[0]?.slug).toBe("coding-club");
    expect(me.section?.name).toBe("A");
  });
});

describe("student daily use", () => {
  it("builds the dashboard", async () => {
    const d = await aarav.call(api.dashboard.get);
    expect(d.greeting).toMatch(/Aarav/);
    expect(d.attendance?.overall?.held).toBeGreaterThan(50);
    expect(d.attendance?.atRisk.some((x) => x.code === "HS-401")).toBe(true);
    expect(d.notices.length).toBeGreaterThan(0);
    expect(d.deadlines.some((x) => x.kind === "assignment")).toBe(true);
    expect(d.meals.length).toBe(4);
  });
  it("shows the week's timetable with exceptions", async () => {
    const w = await aarav.call(api.timetable.week, {});
    expect(w.days).toHaveLength(7);
    const all = w.days.flatMap((x) => x.classes);
    expect(all.length).toBeGreaterThan(10);
    const next = await aarav.call(api.timetable.week, { start: w.days[6]!.date });
    expect([...all, ...next.days.flatMap((x) => x.classes)].some((c) => c.status === "cancelled" || c.status === "room_changed")).toBe(true);
  });
  it("computes attendance and the bunk calculator", async () => {
    const a = await aarav.call(api.attendance.mine);
    expect(a.courses).toHaveLength(6);
    const econ = a.courses.find((c) => c.code === "HS-401");
    expect(econ?.stats.status).toBe("danger");
    expect(econ?.stats.mustAttend).toBeGreaterThan(0);
  });
  it("lists courses, offering detail, grades", async () => {
    const courses = await aarav.call(api.courses.mine);
    expect(courses.length).toBe(6);
    const detail = await aarav.call(api.offerings.get, { id: courses[0]!.offeringId });
    expect(detail.assessments.some((x) => x.myMarks !== null)).toBe(true);
    expect(detail.slots.length).toBeGreaterThan(0);
    expect(detail.canManage).toBe(false);
    const g = await aarav.call(api.grades.mine);
    expect(g.semesters.length).toBe(2);
    expect(g.cgpa).toBeGreaterThan(8);
  });
  it("hides other students' marks (RLS)", async () => {
    const rows = await db.execute<{ n: number }>(sql`select count(*)::int as n from marks`);
    expect(rows[0]?.n).toBe(0); // the app role sees nothing without an RLS context
  });
  it("reads and verifies signed notices", async () => {
    const page = await aarav.call(api.notices.list, { limit: 20 });
    expect(page.items.length).toBeGreaterThanOrEqual(4);
    expect(page.items.some((n) => n.title.includes("Water supply"))).toBe(true); // hostel 4 resident
    const kabirNotices = await kabir.call(api.notices.list, { limit: 20 });
    expect(kabirNotices.items.some((n) => n.title.includes("Project evaluation"))).toBe(false); // CSE batch only
    const n = page.items[0]!;
    expect(n.signed).toBe(true);
    const v = await aarav.call(api.verify.notice, { id: n.id });
    expect(v.valid).toBe(true);
    const anon = createClient({ baseUrl: BASE, fetch: appFetch });
    const resolved = await anon.call(api.verify.resolve, { payload: n.verifyUrl });
    expect(resolved).toEqual({ kind: "notice", id: n.id });
  });
  it("detects a tampered notice", async () => {
    const { client } = createDb(process.env.TEST_DATABASE_ADMIN_URL ?? "postgres://nav:nav@localhost:5432/navigator_test", { max: 1 });
    const [row] = await client`select id from notices where title like 'Diwali%'`;
    await client`update notices set body = body || ' (edited)' where id = ${row!.id}`;
    const v = await aarav.call(api.verify.notice, { id: row!.id });
    expect(v.valid).toBe(false);
    expect(v.reason).toMatch(/does not match/);
    await client.end();
  });
  it("serves a human verification page", async () => {
    const page = await aarav.call(api.notices.list, { limit: 1 });
    const res = await app.request(`/verify/notice/${page.items[0]!.id}`, { headers: { Accept: "text/html" } });
    expect(res.status).toBe(200);
    expect(await res.text()).toMatch(/Genuine notice/);
  });
});

describe("faculty attendance with rotating QR", () => {
  it("opens a session, issues a QR, student checks in, faculty saves the rest", async () => {
    const mine = await sharma.call(api.courses.mine);
    const ml = mine.find((c) => c.course.code === "CS-403" && c.section.label === "CSE 2027 · A");
    expect(ml).toBeDefined();
    const session = await sharma.call(api.attendance.openSession, { offeringId: ml!.offeringId, date: campusDate(), startTime: "17:00", method: "qr" });
    expect(session.records.length).toBeGreaterThan(5);
    const qr = await sharma.call(api.attendance.qr, { id: session.id });
    const res = await aarav.call(api.attendance.checkin, { token: `nav:att:${qr.token}` });
    expect(res.status).toBe("present");
    await expect(kabir.call(api.attendance.checkin, { token: qr.token })).rejects.toMatchObject({ status: 403 });
    await expect(aarav.call(api.attendance.checkin, { token: `${session.id}.1.bad` })).rejects.toMatchObject({ status: 400 });
    const me = await aarav.call(api.me.get);
    const absent = session.records.filter((r) => r.student.id !== me.id).map((r) => ({ studentId: r.student.id, status: "absent" as const }));
    const saved = await sharma.call(api.attendance.saveRecords, { id: session.id, records: absent.slice(0, 3) });
    expect(saved.summary.present).toBeGreaterThanOrEqual(1);
    await expect(aarav.call(api.attendance.session, { id: session.id })).rejects.toMatchObject({ status: 403 });
  });
  it("enters marks with version history", async () => {
    const mine = await sharma.call(api.courses.mine);
    const detail = await sharma.call(api.offerings.get, { id: mine[0]!.offeringId });
    expect(detail.canManage).toBe(true);
    const asmt = detail.assessments.find((x) => x.kind === "quiz")!;
    const marks = await sharma.call(api.assessments.marks, { id: asmt.id });
    const first = marks[0]!;
    const r = await sharma.call(api.assessments.enterMarks, { id: asmt.id, entries: [{ studentId: first.student.id, marks: 9.5, absent: false }] });
    expect(r.updated + r.created).toBe(1);
    const after = await sharma.call(api.assessments.marks, { id: asmt.id });
    expect(after.find((m) => m.student.id === first.student.id)?.version).toBe(first.version + 1);
    await expect(aarav.call(api.assessments.marks, { id: asmt.id })).rejects.toMatchObject({ status: 403 });
  });
  it("lets the class rep change a room and notifies students", async () => {
    const slots = await riya.call(api.timetable.slots, { sectionId: (await riya.call(api.me.get)).section!.id });
    const s = slots[0]!;
    await riya.call(api.timetable.createException, { offeringId: s.offeringId, slotId: s.id, date: "2026-11-02", kind: "cancelled", note: "Test" });
    const notes = await aarav.call(api.notifications.list, { limit: 5 });
    expect(notes.items.some((n) => n.kind === "timetable.change")).toBe(true);
    await expect(kabir.call(api.timetable.createException, { offeringId: s.offeringId, slotId: s.id, date: "2026-11-03", kind: "cancelled" })).rejects.toMatchObject({ status: 403 });
  });
});

describe("notices publishing", () => {
  it("lets the HOD publish to their department only", async () => {
    const issuers = await hod.call(api.notices.issuers);
    const cse = issuers.find((i) => i.type === "department")!;
    const tree = await hod.call(api.org.tree);
    const cseDept = tree.departments.find((d) => d.code === "CSE")!;
    const n = await hod.call(api.notices.create, {
      title: "Lab timings changed",
      body: "Labs now run till 6 PM.",
      category: "academic",
      issuer: { type: "department", id: cse.id },
      audiences: [{ scopeType: "department", scopeId: cseDept.id }],
    });
    expect(n.signed).toBe(true);
    const mathDept = tree.departments.find((d) => d.code === "MATH")!;
    await expect(
      hod.call(api.notices.create, { title: "x", body: "y", issuer: { type: "department", id: cse.id }, audiences: [{ scopeType: "department", scopeId: mathDept.id }] }),
    ).rejects.toMatchObject({ status: 403 });
    await expect(aarav.call(api.notices.create, { title: "x", body: "y", issuer: { type: "institute" }, audiences: [] })).rejects.toMatchObject({ status: 403 });
  });
});

describe("events, clubs, community", () => {
  it("RSVPs and scans a ticket", async () => {
    const events = await aarav.call(api.events.list, {});
    const hack = events.find((e) => e.title.startsWith("Hack the Campus"))!;
    const after = await kabir.call(api.events.rsvp, { id: hack.id, status: "going" });
    expect(after.myRsvp?.ticketCode).toBeTruthy();
    expect(hack.canManage).toBe(true); // Aarav organises it
    expect((await kabir.call(api.events.get, { id: hack.id })).canManage).toBe(false);
    const asRiya = await riya.call(api.events.get, { id: hack.id });
    expect(asRiya.canManage).toBe(true);
    const scan = await riya.call(api.events.scanTicket, { id: hack.id, ticketCode: `nav:tkt:${after.myRsvp!.ticketCode}` });
    expect(scan.user.name).toBe("Kabir Sethi");
    const code = await riya.call(api.events.checkinCode, { id: hack.id });
    expect(code.payload).toMatch(/^nav:evt:/);
  });
  it("fills a recruitment form and gets selected into the club", async () => {
    const clubs = await kabir.call(api.clubs.list);
    const robotics = await kabir.call(api.clubs.get, { slug: clubs.find((c) => c.slug === "robotics")!.slug });
    const form = robotics.forms[0]!;
    await expect(kabir.call(api.forms.submit, { id: form.id, answers: { why: "" } })).rejects.toMatchObject({ status: 400 });
    await kabir.call(api.forms.submit, { id: form.id, answers: { why: "I like building things", track: "Software" } });
    const responses = await admin.call(api.forms.responses, { id: form.id });
    await admin.call(api.forms.setStatus, { id: responses[0]!.id, status: "selected" });
    const me = await kabir.call(api.me.get);
    expect(me.clubs.some((c) => c.slug === "robotics")).toBe(true);
  });
  it("chats with replies, reactions, polls, DMs and moderation", async () => {
    const channels = await aarav.call(api.channels.mine);
    expect(channels.length).toBeGreaterThan(4);
    const section = channels.find((c) => c.kind === "section")!;
    const msgs = await aarav.call(api.channels.messages, { id: section.id });
    expect(msgs[0]!.id).toBeGreaterThan(msgs[msgs.length - 1]!.id); // newest first
    const poll = msgs.find((m) => m.poll)!;
    const voted = await aarav.call(api.channels.vote, { id: poll.id, optionIndex: 1 });
    expect(voted.poll?.myVote).toBe(1);
    const sent = await aarav.call(api.channels.send, { id: section.id, body: "Thanks for the notes!" });
    const reply = await riya.call(api.channels.send, { id: section.id, body: "Anytime", replyToId: sent.id });
    const reacted = await riya.call(api.channels.react, { id: sent.id, emoji: "👍" });
    expect(reacted.reactions[0]?.count).toBe(1);
    const thread = await aarav.call(api.channels.thread, { id: sent.id });
    expect(thread.replies.map((r) => r.id)).toContain(reply.id);
    const announce = channels.find((c) => c.slug === "campus")!;
    await expect(aarav.call(api.channels.send, { id: announce.id, body: "hi" })).rejects.toMatchObject({ status: 403 });
    const people = await aarav.call(api.users.search, { q: "Kabir" });
    const dm = await aarav.call(api.channels.dm, { userId: people[0]!.id });
    await aarav.call(api.channels.send, { id: dm.id, body: "Badminton at 6?" });
    const kabirChannels = await kabir.call(api.channels.mine);
    expect(kabirChannels.find((c) => c.id === dm.id)?.unreadCount).toBe(1);
    await kabir.call(api.reports.create, { targetType: "message", targetId: String(sent.id), reason: "test report" });
    const reports = await admin.call(api.reports.list, { status: "open" });
    await admin.call(api.reports.resolve, { id: reports[0]!.id, action: "remove_content" });
    const after = await aarav.call(api.channels.messages, { id: section.id });
    expect(after.find((m) => m.id === sent.id)?.deleted).toBe(true);
    const found = await aarav.call(api.channels.search, { q: "notes" });
    expect(found.length).toBeGreaterThan(0);
  });
  it("posts a listing with an uploaded photo (local storage)", async () => {
    const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
    const ticket = await aarav.call(api.files.createUpload, { name: "cycle.png", mime: "image/png", size: png.length, purpose: "listing", visibility: "public" });
    const put = await app.request(ticket.uploadUrl.replace(BASE, ""), { method: "PUT", body: png, headers: ticket.headers });
    expect(put.status).toBe(204);
    const file = await aarav.call(api.files.complete, { id: ticket.fileId });
    expect(file.status).toBe("ready");
    const l = await aarav.call(api.listings.create, { kind: "sell", title: "Table lamp", price: 300, photoFileIds: [file.id] });
    expect(l.photos).toHaveLength(1);
    const get = await app.request(l.photos[0]!.url.replace(BASE, ""));
    expect(get.status).toBe(200);
    expect(Buffer.from(await get.arrayBuffer()).equals(png)).toBe(true);
  });
});

describe("placement", () => {
  it("checks eligibility and applies", async () => {
    const drives = await aarav.call(api.placement.drives, {});
    expect(drives.some((d) => d.status === "draft")).toBe(false);
    const google = drives.find((d) => d.company.name === "Google")!;
    expect(google.eligibility?.eligible).toBe(true);
    const applied = await aarav.call(api.placement.apply, { id: google.id });
    expect(applied.myApplication?.status).toBe("applied");
    const atlassian = drives.find((d) => d.company.name === "Atlassian")!;
    expect(atlassian.eligibility?.eligible).toBe(false); // 2028 batch only
    await expect(aarav.call(api.placement.apply, { id: atlassian.id })).rejects.toMatchObject({ status: 403 });
  });
  it("lets the TPO shortlist and notifies students", async () => {
    const all = await tpo.call(api.placement.drives, {});
    expect(all.some((d) => d.status === "draft")).toBe(true);
    const google = all.find((d) => d.company.name === "Google")!;
    const apps = await tpo.call(api.placement.applications, { id: google.id });
    expect(apps[0]?.student.cgpa).not.toBeNull();
    await tpo.call(api.placement.setApplicationStatus, { id: google.id, applicationIds: apps.map((a) => a.id), status: "shortlisted" });
    const mine = await aarav.call(api.placement.myApplications);
    expect(mine.find((a) => a.drive.id === google.id)?.status).toBe("shortlisted");
    await expect(aarav.call(api.placement.applications, { id: google.id })).rejects.toMatchObject({ status: 403 });
    const stats = await aarav.call(api.placement.stats, {});
    expect(stats.offers).toBeGreaterThan(0);
  });
});

describe("requests and documents", () => {
  it("routes a bonafide request to the right approver", async () => {
    const types = await aarav.call(api.requests.types);
    const bona = types.find((t) => t.code === "bonafide")!;
    await expect(aarav.call(api.requests.create, { typeId: bona.id, data: {} })).rejects.toMatchObject({ status: 400 });
    const req = await aarav.call(api.requests.create, { typeId: bona.id, data: { purpose: "Passport" } });
    expect(req.status).toBe("submitted");
    const queue = await hod.call(api.requests.queue, {});
    expect(queue.some((r) => r.id === req.id)).toBe(true);
    const mathQueue = await createClient({ baseUrl: BASE, fetch: appFetch, getToken: async () => (await createClient({ baseUrl: BASE, fetch: appFetch }).call(api.auth.dev, { email: "prof.mehta@nitkkr.ac.in", client: "admin" })).token }).call(api.requests.queue, {});
    expect(mathQueue.some((r) => r.id === req.id)).toBe(false);
    await expect(hod.call(api.requests.decide, { id: req.id, decision: "rejected" })).rejects.toMatchObject({ status: 400 });
    const decided = await hod.call(api.requests.decide, { id: req.id, decision: "approved" });
    expect(decided.status).toBe("approved");
    const jobs = await db.execute<{ n: number }>(sql`select count(*)::int as n from jobs where kind = 'document.issue'`);
    expect(jobs[0]?.n).toBeGreaterThan(0);
  });
});

describe("hostel, grievances, faculty, map", () => {
  it("handles mess, complaints and grievances", async () => {
    const menu = await aarav.call(api.hostel.menu, { days: 7 });
    expect(menu.length).toBe(28);
    const past = (await aarav.call(api.hostel.menu, { date: "2026-10-19", days: 1 }))[0];
    if (past) expect((await aarav.call(api.hostel.rate, { id: past.id, rating: 4 })).myRating).toBe(4);
    const c = await aarav.call(api.hostel.fileComplaint, { category: "plumbing", description: "Tap leaking in bathroom 2" });
    const wardenView = await warden.call(api.hostel.complaints, {});
    expect(wardenView.some((x) => x.id === c.id)).toBe(true);
    await warden.call(api.hostel.updateComplaint, { id: c.id, status: "resolved", resolutionNote: "Fixed" });
    await expect(kabir.call(api.hostel.complaints, {})).rejects.toMatchObject({ status: 403 });
    const g = await aarav.call(api.grievances.file, { category: "academic", subject: "Too many quizzes", body: "Three quizzes in one week.", isAnonymous: true });
    const tracked = await aarav.call(api.grievances.track, { code: g.trackingCode });
    expect(tracked.author).toBeNull();
    await admin.call(api.grievances.respond, { id: tracked.id, status: "responded", response: "Spread out from next week." });
  });
  it("finds faculty and rooms", async () => {
    const f = await aarav.call(api.faculty.list, {});
    expect(f.length).toBeGreaterThan(3);
    expect(f.find((x) => x.user.name.includes("Gupta"))?.status).toBe("on_leave");
    const s = await aarav.call(api.map.search, { q: "LHC" });
    expect(s.rooms.length + s.buildings.length).toBeGreaterThan(0);
  });
});

describe("AI assistant (search-only mode)", () => {
  it("answers from policies with citations", async () => {
    const r = await aarav.call(api.ai.chat, { message: "What is the minimum attendance and can it be condoned?" });
    expect(r.engine).toBe("search");
    expect(r.citations.some((c) => c.title.includes("Attendance policy"))).toBe(true);
    const convo = await aarav.call(api.ai.conversation, { id: r.conversationId });
    expect(convo.turns).toHaveLength(2);
  });
});

describe("admin", () => {
  it("shows stats, imports users and grants roles", async () => {
    const stats = await admin.call(api.admin.stats);
    expect(stats.users.students).toBeGreaterThan(40);
    const dry = await admin.call(api.admin.importUsers, {
      csv: "email,name,roll_no,department,program,batch_year,section,hostel\nnew.student@nitkkr.ac.in,New Student,993102999,CSE,BTECH-CSE,2027,A,Hostel 4\nbad,,,,,,,",
      dryRun: true,
    });
    expect(dry.created).toBe(1);
    expect(dry.errors).toHaveLength(1);
    const real = await admin.call(api.admin.importUsers, { csv: "email,name,roll_no,department,program,batch_year,section\nnew.student@nitkkr.ac.in,New Student,993102999,CSE,BTECH-CSE,2027,A" });
    expect(real.created).toBe(1);
    const users = await admin.call(api.admin.users, { q: "New Student", limit: 5 });
    const u = users.items[0]!;
    const grant = await hod.call(api.admin.grantRole, { id: u.id, role: "class_rep", scopeType: "section", scopeId: u.section!.id });
    expect(grant.role).toBe("class_rep");
    await expect(hod.call(api.admin.grantRole, { id: u.id, role: "super_admin", scopeType: "institute" })).rejects.toMatchObject({ status: 403 });
    await expect(aarav.call(api.admin.stats)).rejects.toMatchObject({ status: 403 });
    const audit = await admin.call(api.admin.audit, { limit: 10 });
    expect(audit.items.length).toBeGreaterThan(0);
    const sync = await admin.call(api.admin.syncChannels);
    expect(sync.channels).toBeGreaterThan(10);
  });
  it("errors are readable", async () => {
    try {
      await aarav.call(api.offerings.get, { id: "00000000-0000-0000-0000-000000000000" });
    } catch (e) {
      expect(e).toBeInstanceOf(ApiError);
      expect((e as ApiError).status).toBe(404);
      expect((e as ApiError).message).toMatch(/not found/);
    }
  });
});
