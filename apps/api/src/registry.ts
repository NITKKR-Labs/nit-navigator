import type { Endpoint } from "@nav/contracts";
import { ZodError } from "zod";
import type { Ctx } from "./context";
import { badRequest } from "./http";
import type { Implementation } from "./route";
import { academicsModule } from "./modules/academics";
import { adminModule } from "./modules/admin";
import { aiModule, setInvoker } from "./modules/ai";
import { attendanceModule } from "./modules/attendance";
import { communityModule } from "./modules/community";
import { dashboardModule } from "./modules/dashboard";
import { eventsModule } from "./modules/events";
import { identityModule } from "./modules/identity";
import { noticesModule } from "./modules/notices";
import { placementModule } from "./modules/placement";
import { servicesModule } from "./modules/services";
import { timetableModule } from "./modules/timetable";

export const implementations: Implementation[] = [
  ...identityModule,
  ...dashboardModule,
  ...timetableModule,
  ...academicsModule,
  ...attendanceModule,
  ...noticesModule,
  ...eventsModule,
  ...communityModule,
  ...placementModule,
  ...servicesModule,
  ...adminModule,
  ...aiModule,
];

const byEndpoint = new Map<Endpoint, Implementation>(implementations.map((i) => [i.endpoint, i]));

/** Validate input against the contract, then run the handler. Used by HTTP routing and by AI tools. */
export async function invoke(endpoint: Endpoint, rawInput: unknown, ctx: Ctx): Promise<unknown> {
  const impl = byEndpoint.get(endpoint);
  if (!impl) throw new Error(`No handler for ${endpoint.method} ${endpoint.path}`);
  let input: unknown;
  try {
    input = endpoint.input.parse(rawInput ?? {});
  } catch (err) {
    if (err instanceof ZodError) {
      const first = err.issues[0];
      throw badRequest(first ? `${first.path.join(".") || "input"}: ${first.message}` : "Invalid input", err.issues);
    }
    throw err;
  }
  return impl.handler(input, ctx);
}

setInvoker(invoke as Parameters<typeof setInvoker>[0]);
