import * as core from "./endpoints/core";
import * as academics from "./endpoints/academics";
import * as campus from "./endpoints/campus";
import * as services from "./endpoints/services";
import type { Endpoint } from "./define";

export * from "./define";
export * from "./common";
export * from "./models";
export * from "./client";
export * from "./realtime";

/**
 * The whole API, grouped by module. Clients call `client.call(api.notices.list, { limit: 20 })`;
 * the server registers a handler for every endpoint and a test fails if one is missing.
 */
export const api = {
  auth: core.auth,
  me: core.me,
  dashboard: core.dashboard,
  timetable: core.timetable,
  files: core.files,
  notifications: core.notifications,
  users: core.users,
  org: core.org,
  map: core.map,
  admin: core.admin,
  courses: academics.courses,
  offerings: academics.offerings,
  assessments: academics.assessments,
  grades: academics.grades,
  attendance: academics.attendance,
  exams: academics.exams,
  notices: campus.notices,
  verify: campus.verify,
  events: campus.events,
  clubs: campus.clubs,
  forms: campus.forms,
  channels: campus.channels,
  reports: campus.reports,
  listings: campus.listings,
  placement: services.placement,
  requests: services.requests,
  hostel: services.hostel,
  grievances: services.grievances,
  faculty: services.faculty,
  ai: services.ai,
} as const;

export type Api = typeof api;

/** Flat list of [qualified name, endpoint] pairs, e.g. ["notices.list", {...}]. */
export function listEndpoints(): [string, Endpoint][] {
  const out: [string, Endpoint][] = [];
  for (const [group, eps] of Object.entries(api)) {
    for (const [name, ep] of Object.entries(eps as Record<string, Endpoint>)) out.push([`${group}.${name}`, ep]);
  }
  return out;
}
