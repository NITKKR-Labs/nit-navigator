import { sql, type DbOrTx } from "@nav/db";

/**
 * Rebuild the channels that mirror the org structure, and their memberships.
 * Idempotent: safe to run on every org change, nightly, or by hand from the admin console.
 *
 *   campus           everyone; read-only announcements (moderated by super admins)
 *   campus-lounge    everyone; open chat
 *   dept-<code>      department students + staff; dept admins moderate
 *   batch-<id>       a programme batch; class reps moderate
 *   section-<id>     a section; class reps + the section's faculty moderate
 *   hostel-<name>    residents; wardens moderate
 *   club-<slug>      club members; core + coordinators moderate
 *   course-<id>      an offering's students and faculty; faculty moderate
 *
 * Members who left a scope are removed from its derived channel; custom channels and DMs are untouched.
 */
export async function syncDerivedChannels(db: DbOrTx): Promise<{ channels: number; memberships: number }> {
  // 1. Channels
  await db.execute(sql`
    insert into channels (slug, kind, name, description, is_read_only) values
      ('campus', 'institute', 'Campus announcements', 'Official announcements for everyone at NIT Kurukshetra', true),
      ('campus-lounge', 'institute', 'Campus lounge', 'Open chat for the whole campus. Be kind.', false)
    on conflict (slug) do nothing`);
  await db.execute(sql`
    insert into channels (slug, kind, name, description, scope_id)
    select 'dept-' || lower(d.code), 'department'::channel_kind, d.code || ' department', 'Students and staff of ' || d.name, d.id from departments d
    on conflict (slug) do update set name = excluded.name, scope_id = excluded.scope_id`);
  await db.execute(sql`
    insert into channels (slug, kind, name, description, scope_id)
    select 'batch-' || b.id, 'batch'::channel_kind, b.name, 'Everyone in ' || b.name, b.id from batches b
    on conflict (slug) do update set name = excluded.name`);
  await db.execute(sql`
    insert into channels (slug, kind, name, description, scope_id)
    select 'section-' || s.id, 'section'::channel_kind, b.name || ' · Section ' || s.name, 'Your class group', s.id
    from sections s join batches b on b.id = s.batch_id
    on conflict (slug) do update set name = excluded.name`);
  await db.execute(sql`
    insert into channels (slug, kind, name, description, scope_key)
    select distinct 'hostel-' || lower(regexp_replace(u.hostel, '[^A-Za-z0-9]+', '-', 'g')), 'hostel'::channel_kind, u.hostel, 'Residents of ' || u.hostel, u.hostel
    from users u where u.hostel is not null and u.hostel <> ''
    on conflict (slug) do nothing`);
  await db.execute(sql`
    insert into channels (slug, kind, name, description, scope_id)
    select 'club-' || c.slug, 'club'::channel_kind, c.name, coalesce(c.tagline, 'Club members'), c.id from clubs c
    on conflict (slug) do update set name = excluded.name`);
  await db.execute(sql`
    insert into channels (slug, kind, name, description, scope_id)
    select 'course-' || o.id, 'course'::channel_kind, c.code || ' · ' || b.name || ' ' || s.name, c.name, o.id
    from course_offerings o join courses c on c.id = o.course_id join sections s on s.id = o.section_id join batches b on b.id = s.batch_id
    where o.is_active
    on conflict (slug) do update set name = excluded.name`);

  // 2. Desired memberships (channel_id, user_id, role) for every derived channel.
  await db.execute(sql`
    create temporary table if not exists desired_members (channel_id uuid, user_id uuid, role channel_member_role) on commit drop`);
  await db.execute(sql`truncate desired_members`);
  await db.execute(sql`
    insert into desired_members
    select ch.id, u.id, case when exists (select 1 from user_roles r where r.user_id = u.id and r.role = 'super_admin') then 'moderator' else 'member' end::channel_member_role
    from channels ch cross join users u where ch.kind = 'institute' and u.status = 'active'
    union all
    select ch.id, u.id, case when exists (select 1 from user_roles r where r.user_id = u.id and r.role = 'dept_admin' and (r.scope_id = ch.scope_id or r.scope_type = 'institute')) then 'moderator' else 'member' end::channel_member_role
    from channels ch join users u on u.department_id = ch.scope_id where ch.kind = 'department' and u.status = 'active'
    union all
    select ch.id, u.id, case when exists (select 1 from user_roles r where r.user_id = u.id and r.role = 'class_rep') then 'moderator' else 'member' end::channel_member_role
    from channels ch join users u on u.batch_id = ch.scope_id where ch.kind = 'batch' and u.status = 'active'
    union all
    select ch.id, u.id, case when exists (select 1 from user_roles r where r.user_id = u.id and r.role = 'class_rep' and (r.scope_id = ch.scope_id or r.scope_id is null)) then 'moderator' else 'member' end::channel_member_role
    from channels ch join users u on u.section_id = ch.scope_id where ch.kind = 'section' and u.status = 'active'
    union all
    select ch.id, t.faculty_id, 'moderator'::channel_member_role
    from channels ch join course_offerings o on o.section_id = ch.scope_id join teaching_assignments t on t.offering_id = o.id
    where ch.kind = 'section' and o.is_active
    union all
    select ch.id, u.id, case when exists (select 1 from user_roles r where r.user_id = u.id and r.role = 'hostel_warden' and r.scope_key = ch.scope_key) then 'moderator' else 'member' end::channel_member_role
    from channels ch join users u on u.hostel = ch.scope_key where ch.kind = 'hostel' and u.status = 'active'
    union all
    select ch.id, r.user_id, 'moderator'::channel_member_role
    from channels ch join user_roles r on r.role = 'hostel_warden' and r.scope_key = ch.scope_key where ch.kind = 'hostel'
    union all
    select ch.id, m.user_id, case when m.role in ('core', 'coordinator') then 'moderator' else 'member' end::channel_member_role
    from channels ch join club_members m on m.club_id = ch.scope_id where ch.kind = 'club'
    union all
    select ch.id, e.student_id, 'member'::channel_member_role
    from channels ch join enrollments e on e.offering_id = ch.scope_id where ch.kind = 'course'
    union all
    select ch.id, t.faculty_id, 'moderator'::channel_member_role
    from channels ch join teaching_assignments t on t.offering_id = ch.scope_id where ch.kind = 'course'`);

  const inserted = await db.execute(sql`
    insert into channel_members (channel_id, user_id, role)
    select channel_id, user_id, max(role::text)::channel_member_role from desired_members group by channel_id, user_id
    on conflict (channel_id, user_id) do update set role = excluded.role
      where channel_members.role is distinct from excluded.role`);
  await db.execute(sql`
    delete from channel_members cm using channels ch
    where cm.channel_id = ch.id and ch.kind not in ('custom', 'dm')
      and not exists (select 1 from desired_members d where d.channel_id = cm.channel_id and d.user_id = cm.user_id)`);

  const [counts] = await db.execute<{ channels: number }>(sql`select count(*)::int as channels from channels`);
  return { channels: counts?.channels ?? 0, memberships: inserted.count };
}
