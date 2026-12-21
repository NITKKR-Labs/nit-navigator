import { api, type DeadlineView } from "@nav/contracts";
import { campusDate, campusTime, currentOrNext, firstName, toMinutes } from "@nav/core";
import { sql } from "@nav/db";
import { asSelf, requireActor } from "../context";
import { implement } from "../route";
import { classViewsFor, myOfferingIds, offeringMeta, statsView, studentTallies } from "../services/academic";
import { inList } from "../sqlh";
import { isoReq } from "../views";
import { eventViews } from "./events";
import { noticeViews, noticeVisibleTo } from "./notices";
import { mealViews } from "./services";

function greetingFor(time: string, name: string) {
  const h = Number(time.slice(0, 2));
  const first = firstName(name);
  return `${h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening"}, ${first}`;
}

export const dashboardModule = [
  implement(api.dashboard.get, async (_input, ctx) => {
    const a = requireActor(ctx);
    const date = campusDate();
    const now = campusTime();
    const isStudent = a.roles.some((g) => g.role === "student");

    return asSelf(ctx, async (tx) => {
      const { enrolled, teaching } = await myOfferingIds(tx, a.id);
      const all = (await classViewsFor(tx, a.id, [date])).get(date) ?? [];
      const teachingSet = new Set(teaching);
      const today = all.filter((c) => !teachingSet.has(c.offeringId));
      const teachingToday = all.filter((c) => teachingSet.has(c.offeringId));
      const occ = (isStudent ? today : teachingToday).map((c) => ({ ...c, roomId: c.room?.id ?? null }));
      const { current, next } = currentOrNext(occ, now);
      const find = (k: string | undefined) => all.find((c) => c.key === k) ?? null;

      // Attendance (students)
      let attendance = null;
      if (isStudent && enrolled.length) {
        const [meta, tallies] = await Promise.all([offeringMeta(tx, enrolled), studentTallies(tx, a.id, enrolled)]);
        let held = 0;
        let attended = 0;
        const per = enrolled.flatMap((id) => {
          const m = meta.get(id);
          if (!m) return [];
          const t = tallies.get(id);
          held += t?.held ?? 0;
          attended += t?.attended ?? 0;
          return [{ offeringId: id, code: m.code, name: m.name, stats: statsView(t, m.minAttendancePct) }];
        });
        attendance = {
          overall: statsView({ held, attended }, 75),
          atRisk: per.filter((p) => p.stats.status === "danger" || p.stats.status === "borderline").sort((x, y) => (x.stats.pct ?? 0) - (y.stats.pct ?? 0)),
        };
      }

      // Unread notices
      const noticeRows = await tx.execute<{ id: string }>(sql`
        select n.id from notices n
        where ${noticeVisibleTo(a)} and n.withdrawn_at is null and (n.expires_at is null or n.expires_at > now())
          and not exists (select 1 from notice_reads r where r.notice_id = n.id and r.user_id = ${a.id}) and n.author_id <> ${a.id}
        order by n.pinned desc, n.published_at desc limit 5`);
      const notices = await noticeViews(tx, a.id, noticeRows.map((r) => r.id));

      // Deadlines in the next two weeks
      const deadlines: DeadlineView[] = [];
      if (enrolled.length) {
        const asg = await tx.execute<{ id: string; name: string; code: string; due_at: Date; offering_id: string }>(sql`
          select s.id, s.name, c.code, s.due_at, s.offering_id from assessments s
          join course_offerings o on o.id = s.offering_id join courses c on c.id = o.course_id
          where s.offering_id in ${inList(enrolled)} and s.published and s.due_at between now() and now() + interval '14 days'
          order by s.due_at limit 10`);
        deadlines.push(...asg.map((x) => ({ kind: "assignment" as const, id: x.offering_id, title: x.name, subtitle: x.code, dueAt: isoReq(x.due_at) })));
      }
      if (isStudent) {
        const drives = await tx.execute<{ id: string; title: string; company: string; apply_by: Date }>(sql`
          select d.id, d.title, c.name as company, d.apply_by from drives d join companies c on c.id = d.company_id
          where d.status = 'open' and d.apply_by between now() and now() + interval '14 days'
            and not exists (select 1 from applications ap where ap.drive_id = d.id and ap.student_id = ${a.id})
          order by d.apply_by limit 5`);
        deadlines.push(...drives.map((d) => ({ kind: "drive" as const, id: d.id, title: `Apply: ${d.company}`, subtitle: d.title, dueAt: isoReq(d.apply_by) })));
      }
      const myEvents = await tx.execute<{ id: string; title: string; starts_at: Date; venue: string | null }>(sql`
        select e.id, e.title, e.starts_at, e.venue from events e join rsvps r on r.event_id = e.id and r.user_id = ${a.id} and r.status = 'going'
        where e.status = 'published' and e.starts_at between now() and now() + interval '7 days' order by e.starts_at limit 5`);
      deadlines.push(...myEvents.map((e) => ({ kind: "event" as const, id: e.id, title: e.title, subtitle: e.venue, dueAt: isoReq(e.starts_at) })));
      const forms = await tx.execute<{ id: string; title: string; club: string; closes_at: Date }>(sql`
        select f.id, f.title, c.name as club, f.closes_at from recruitment_forms f join clubs c on c.id = f.club_id
        where f.opens_at <= now() and f.closes_at between now() and now() + interval '7 days'
          and not exists (select 1 from form_responses r where r.form_id = f.id and r.user_id = ${a.id})
        order by f.closes_at limit 3`);
      deadlines.push(...forms.map((f) => ({ kind: "form" as const, id: f.id, title: `${f.club} recruitment`, subtitle: f.title, dueAt: isoReq(f.closes_at) })));
      deadlines.sort((x, y) => x.dueAt.localeCompare(y.dueAt));

      // Upcoming events and today's meals
      const evRows = await tx.execute<{ id: string }>(sql`
        select id from events where status = 'published' and is_public and ends_at >= now() order by starts_at limit 5`);
      const events = await eventViews(tx, a, evRows.map((r) => r.id));
      const meals = a.hostel ? await mealViews(tx, a, a.hostel, date, date) : [];

      const [unread] = await tx.execute<{ n: number }>(sql`select count(*)::int as n from notifications where user_id = ${a.id} and read_at is null`);

      return {
        date,
        greeting: greetingFor(now, a.name),
        today,
        current: find(current?.key),
        next: find(next?.key),
        attendance,
        notices,
        deadlines: deadlines.slice(0, 8),
        events,
        meals,
        unreadNotifications: unread?.n ?? 0,
        teaching: teachingToday.sort((x, y) => toMinutes(x.startTime) - toMinutes(y.startTime)),
      };
    });
  }),
];
