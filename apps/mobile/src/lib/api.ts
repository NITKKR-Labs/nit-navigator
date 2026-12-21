import { ApiError, createClient, type Endpoint } from "@nav/contracts";
import { API_URL } from "./config";

export { api, ApiError } from "@nav/contracts";

let token: string | null = null;
const unauthorizedListeners = new Set<() => void>();

export function setSessionToken(next: string | null) {
  token = next;
}
export function getSessionToken() {
  return token;
}
export function onUnauthorized(fn: () => void) {
  unauthorizedListeners.add(fn);
  return () => {
    unauthorizedListeners.delete(fn);
  };
}

const LOOPBACK = /^(https?:)\/\/(localhost|127\.0\.0\.1)(:\d+)?(?=\/|$)/;

/**
 * The API builds absolute URLs (upload tickets, signed file URLs, avatars) from its own config, which in
 * dev is usually http://localhost:4000. A phone (LAN IP) or the Android emulator (10.0.2.2) can't reach
 * that, so loopback origins are rewritten to the origin the app is actually using.
 */
export function fixUrl<T extends string | null | undefined>(url: T): T {
  if (!url || !LOOPBACK.test(url)) return url;
  const origin = API_URL.match(/^https?:\/\/[^/]+/)?.[0];
  return (origin ? url.replace(LOOPBACK, origin) : url) as T;
}

const rewritingFetch = ((input: RequestInfo | URL, init?: RequestInit) =>
  fetch(typeof input === "string" ? fixUrl(input) : input, init)) as typeof fetch;

/** The one API client. Never hand-write fetch URLs; call `client.call(api.x.y, input)`. */
export const client = createClient({
  baseUrl: API_URL,
  fetch: rewritingFetch,
  getToken: () => token,
  onUnauthorized: () => {
    if (token) unauthorizedListeners.forEach((fn) => fn());
  },
});

/** Stable query key for an endpoint + input. The path comes first so we can invalidate by endpoint. */
export function qk(ep: Endpoint, input?: unknown): unknown[] {
  return input === undefined ? [ep.method, ep.path] : [ep.method, ep.path, input];
}

export function errorMessage(err: unknown): string {
  if (err instanceof ApiError) return err.message;
  if (err instanceof Error) return err.message;
  return "Something went wrong. Try again.";
}
