import type { Me, Role } from "@nav/contracts";
import { hasRole } from "@nav/core";

/**
 * UI-only gates. The API is the real authority; these only hide navigation and actions
 * a user certainly can't use. super_admin passes every check (see hasRole).
 */
export const can = {
  people: (me: Me) => hasRole(me, ["dept_admin"]),
  org: (me: Me) => hasRole(me, ["dept_admin"]),
  academics: (me: Me) => hasRole(me, ["dept_admin", "faculty"]),
  timetable: (me: Me) => hasRole(me, ["dept_admin", "faculty", "class_rep"]),
  exams: (me: Me) => hasRole(me, ["dept_admin"]),
  notices: (me: Me) => hasRole(me, ["dept_admin", "faculty", "placement_coordinator", "club_coordinator", "hostel_warden", "class_rep"]),
  events: (me: Me) => hasRole(me, ["dept_admin", "faculty", "club_coordinator", "placement_coordinator"]),
  clubs: (me: Me) => hasRole(me, ["dept_admin", "club_coordinator", "faculty"]),
  placement: (me: Me) => hasRole(me, ["placement_coordinator"]),
  requests: (me: Me) => hasRole(me, ["dept_admin", "faculty", "hostel_warden", "placement_coordinator"]),
  requestTypes: (me: Me) => hasRole(me, ["super_admin"]),
  hostel: (me: Me) => hasRole(me, ["hostel_warden"]),
  moderation: (me: Me) => hasRole(me, ["dept_admin"]),
  grievances: (me: Me) => hasRole(me, ["dept_admin"]),
  ai: (me: Me) => hasRole(me, ["super_admin"]),
  security: (me: Me) => hasRole(me, ["super_admin"]),
};

export type Capability = keyof typeof can;

export function roleList(me: Me): Role[] {
  return [...new Set(me.roles.map((r) => r.role))];
}
