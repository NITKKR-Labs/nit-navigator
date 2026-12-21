import type { Me, RoleGrantView, UserMini } from "@nav/contracts";
import { ROLE_LABELS, type Role } from "@nav/core";
import { eq, inArray, schema, sql, type DbOrTx } from "@nav/db";
import { storage } from "@nav/server";
import { inList } from "./sqlh";

type MiniRow = {
  id: string;
  name: string;
  avatar_url: string | null;
  dept_code: string | null;
  grad_year: number | null;
  program_code: string | null;
  roles: string[] | null;
};

function subtitleFor(r: MiniRow): string | null {
  const roles = (r.roles ?? []) as Role[];
  const staffRole = roles.find((x) => x !== "student" && x !== "class_rep" && x !== "club_coordinator");
  if (staffRole) return [ROLE_LABELS[staffRole], r.dept_code].filter(Boolean).join(" · ");
  const parts = [r.dept_code, r.program_code && r.grad_year ? `${r.program_code} ${r.grad_year}` : r.grad_year?.toString()];
  return parts.filter(Boolean).join(" · ") || null;
}

const miniSelect = sql`
  select u.id, u.name, u.avatar_url, d.code as dept_code, b.graduation_year as grad_year, p.code as program_code,
         array(select distinct ur.role::text from user_roles ur where ur.user_id = u.id) as roles
  from users u
  left join departments d on d.id = u.department_id
  left join batches b on b.id = u.batch_id
  left join programs p on p.id = u.program_id`;

export async function userMinis(db: DbOrTx, ids: (string | null | undefined)[]): Promise<Map<string, UserMini>> {
  const unique = [...new Set(ids.filter((x): x is string => Boolean(x)))];
  const map = new Map<string, UserMini>();
  if (unique.length === 0) return map;
  const rows = await db.execute<MiniRow>(sql`${miniSelect} where u.id in ${inList(unique)}`);
  for (const r of rows) map.set(r.id, { id: r.id, name: r.name, avatarUrl: r.avatar_url, subtitle: subtitleFor(r) });
  return map;
}

export async function userMini(db: DbOrTx, id: string): Promise<UserMini> {
  const m = await userMinis(db, [id]);
  return m.get(id) ?? { id, name: "Unknown user", avatarUrl: null, subtitle: null };
}

export const unknownUser = (id: string): UserMini => ({ id, name: "Former member", avatarUrl: null, subtitle: null });

/** Labels like "CSE" or "Coding Club" for role-grant scopes. */
export async function roleGrantViews(db: DbOrTx, userId: string): Promise<RoleGrantView[]> {
  const rows = await db.execute<{
    id: string;
    role: Role;
    scope_type: RoleGrantView["scopeType"];
    scope_id: string | null;
    scope_key: string | null;
    label: string | null;
  }>(sql`
    select ur.id, ur.role, ur.scope_type, ur.scope_id, ur.scope_key,
      coalesce(
        case ur.scope_type
          when 'department' then (select code from departments where id = ur.scope_id)
          when 'program' then (select code from programs where id = ur.scope_id)
          when 'batch' then (select name from batches where id = ur.scope_id)
          when 'section' then (select b.name || ' · ' || s.name from sections s join batches b on b.id = s.batch_id where s.id = ur.scope_id)
          when 'club' then (select name from clubs where id = ur.scope_id)
          when 'hostel' then ur.scope_key
          when 'placement' then 'Training & Placement'
          when 'institute' then null
        end, null) as label
    from user_roles ur where ur.user_id = ${userId}
    order by ur.created_at`);
  return rows.map((r) => ({ id: r.id, role: r.role, scopeType: r.scope_type, scopeId: r.scope_id, scopeKey: r.scope_key, scopeLabel: r.label }));
}

export async function meView(db: DbOrTx, userId: string): Promise<Me> {
  const rows = await db.execute<{
    id: string;
    email: string;
    name: string;
    avatar_url: string | null;
    roll_no: string | null;
    employee_id: string | null;
    phone: string | null;
    bio: string | null;
    hostel: string | null;
    hostel_room: string | null;
    d_id: string | null;
    d_code: string | null;
    d_name: string | null;
    p_id: string | null;
    p_code: string | null;
    p_name: string | null;
    b_id: string | null;
    b_name: string | null;
    b_grad: number | null;
    s_id: string | null;
    s_name: string | null;
  }>(sql`
    select u.id, u.email, u.name, u.avatar_url, u.roll_no, u.employee_id, u.phone, u.bio, u.hostel, u.hostel_room,
      d.id as d_id, d.code as d_code, d.name as d_name, p.id as p_id, p.code as p_code, p.name as p_name,
      b.id as b_id, b.name as b_name, b.graduation_year as b_grad, s.id as s_id, s.name as s_name
    from users u
    left join departments d on d.id = u.department_id
    left join programs p on p.id = u.program_id
    left join batches b on b.id = u.batch_id
    left join sections s on s.id = u.section_id
    where u.id = ${userId}`);
  const u = rows[0];
  if (!u) throw new Error("User not found");
  const roles = await roleGrantViews(db, userId);
  const clubs = await db
    .select({ id: schema.clubs.id, slug: schema.clubs.slug, name: schema.clubs.name, role: schema.clubMembers.role })
    .from(schema.clubMembers)
    .innerJoin(schema.clubs, eq(schema.clubs.id, schema.clubMembers.clubId))
    .where(eq(schema.clubMembers.userId, userId));
  const roleSet = new Set(roles.map((r) => r.role));
  return {
    id: u.id,
    email: u.email,
    name: u.name,
    avatarUrl: u.avatar_url,
    rollNo: u.roll_no,
    employeeId: u.employee_id,
    phone: u.phone,
    bio: u.bio,
    hostel: u.hostel,
    hostelRoom: u.hostel_room,
    department: u.d_id ? { id: u.d_id, code: u.d_code as string, name: u.d_name as string } : null,
    program: u.p_id ? { id: u.p_id, code: u.p_code as string, name: u.p_name as string } : null,
    batch: u.b_id ? { id: u.b_id, name: u.b_name as string, graduationYear: u.b_grad as number } : null,
    section: u.s_id ? { id: u.s_id, name: u.s_name as string } : null,
    roles,
    clubs,
    isStaff: [...roleSet].some((r) => r !== "student"),
    isStudent: roleSet.has("student"),
    isFaculty: roleSet.has("faculty"),
  };
}

/** Download URL for a file row, or null if the file is missing. */
export async function fileUrlFor(db: DbOrTx, fileId: string | null | undefined): Promise<string | null> {
  if (!fileId) return null;
  const [f] = await db.select().from(schema.files).where(eq(schema.files.id, fileId)).limit(1);
  if (!f || f.status !== "ready") return null;
  const { url } = await storage().downloadUrl({ id: f.id, key: f.key, mime: f.mime, size: f.size, visibility: f.visibility, name: f.name }, 6 * 3600);
  return url;
}

export async function fileUrls(db: DbOrTx, ids: (string | null | undefined)[]): Promise<Map<string, string>> {
  const unique = [...new Set(ids.filter((x): x is string => Boolean(x)))];
  const map = new Map<string, string>();
  if (!unique.length) return map;
  const rows = await db.select().from(schema.files).where(inArray(schema.files.id, unique));
  for (const f of rows) {
    if (f.status !== "ready") continue;
    const { url } = await storage().downloadUrl({ id: f.id, key: f.key, mime: f.mime, size: f.size, visibility: f.visibility, name: f.name }, 6 * 3600);
    map.set(f.id, url);
  }
  return map;
}

export const iso = (d: Date | string | null | undefined): string | null => (d ? new Date(d).toISOString() : null);
export const isoReq = (d: Date | string): string => new Date(d).toISOString();
