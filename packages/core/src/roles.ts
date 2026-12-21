export const ROLES = [
  "super_admin",
  "dept_admin",
  "faculty",
  "placement_coordinator",
  "club_coordinator",
  "class_rep",
  "hostel_warden",
  "student",
] as const;
export type Role = (typeof ROLES)[number];

export const SCOPE_TYPES = [
  "institute",
  "department",
  "program",
  "batch",
  "section",
  "club",
  "placement",
  "hostel",
] as const;
export type ScopeType = (typeof SCOPE_TYPES)[number];

export type RoleGrant = {
  role: Role;
  scopeType: ScopeType;
  scopeId: string | null;
  scopeKey: string | null;
};

export type Actor = {
  id: string;
  email: string;
  name: string;
  roles: RoleGrant[];
  departmentId: string | null;
  programId: string | null;
  batchId: string | null;
  sectionId: string | null;
  hostel: string | null;
};

export type Scope = { type: ScopeType; id?: string | null; key?: string | null };

export const ROLE_LABELS: Record<Role, string> = {
  super_admin: "Super admin",
  dept_admin: "Department admin",
  faculty: "Faculty",
  placement_coordinator: "Placement coordinator",
  club_coordinator: "Club coordinator",
  class_rep: "Class representative",
  hostel_warden: "Hostel warden",
  student: "Student",
};

function grantCovers(g: RoleGrant, scope?: Scope): boolean {
  if (!scope) return true;
  if (g.scopeType === "institute") return true;
  if (g.scopeType !== scope.type) return false;
  if (g.scopeId != null && g.scopeId !== (scope.id ?? null)) return false;
  if (g.scopeKey != null && g.scopeKey !== (scope.key ?? null)) return false;
  return true;
}

/**
 * True if the actor holds `role` covering `scope`. super_admin holds every role everywhere.
 * An institute-wide grant covers every narrower scope of the same role.
 */
export function hasRole(actor: Pick<Actor, "roles">, role: Role | Role[], scope?: Scope): boolean {
  const wanted = Array.isArray(role) ? role : [role];
  return actor.roles.some(
    (g) => g.role === "super_admin" || (wanted.includes(g.role) && grantCovers(g, scope)),
  );
}

export function isSuperAdmin(actor: Pick<Actor, "roles">): boolean {
  return actor.roles.some((g) => g.role === "super_admin");
}

/** Any non-student role gives access to the admin console. */
export function isStaff(actor: Pick<Actor, "roles">): boolean {
  return actor.roles.some((g) => g.role !== "student");
}

export function grantsOf(actor: Pick<Actor, "roles">, role: Role): RoleGrant[] {
  return actor.roles.filter((g) => g.role === role);
}

// ───────────── Notice audiences ─────────────

export type AudienceScope = "institute" | "department" | "program" | "batch" | "section" | "club" | "hostel" | "role";
export type Audience = { scopeType: AudienceScope; scopeId: string | null; scopeKey: string | null };

export type AudienceMember = Pick<Actor, "departmentId" | "programId" | "batchId" | "sectionId" | "hostel" | "roles"> & {
  clubIds: string[];
};

/** An empty audience list means everyone. */
export function audienceIncludes(audiences: Audience[], m: AudienceMember): boolean {
  if (audiences.length === 0) return true;
  return audiences.some((a) => {
    switch (a.scopeType) {
      case "institute":
        return true;
      case "department":
        return a.scopeId === m.departmentId;
      case "program":
        return a.scopeId === m.programId;
      case "batch":
        return a.scopeId === m.batchId;
      case "section":
        return a.scopeId === m.sectionId;
      case "club":
        return a.scopeId != null && m.clubIds.includes(a.scopeId);
      case "hostel":
        return a.scopeKey != null && a.scopeKey === m.hostel;
      case "role":
        return m.roles.some((g) => g.role === a.scopeKey);
      default:
        return false;
    }
  });
}
