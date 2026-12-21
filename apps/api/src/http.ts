import type { ApiErrorBody } from "@nav/contracts";

type Code = ApiErrorBody["error"]["code"];

const STATUS: Record<Code, number> = {
  bad_request: 400,
  unauthorized: 401,
  forbidden: 403,
  not_found: 404,
  conflict: 409,
  rate_limited: 429,
  internal: 500,
};

export class HttpError extends Error {
  constructor(
    public code: Code,
    message: string,
    public details?: unknown,
  ) {
    super(message);
  }
  get status() {
    return STATUS[this.code];
  }
  toBody(): ApiErrorBody {
    return { error: { code: this.code, message: this.message, ...(this.details !== undefined ? { details: this.details } : {}) } };
  }
}

export const badRequest = (msg: string, details?: unknown) => new HttpError("bad_request", msg, details);
export const unauthorized = (msg = "Please sign in again.") => new HttpError("unauthorized", msg);
export const forbidden = (msg = "You don't have permission to do that.") => new HttpError("forbidden", msg);
export const notFound = (what = "That item") => new HttpError("not_found", `${what} was not found.`);
export const conflict = (msg: string) => new HttpError("conflict", msg);
export const rateLimited = (msg = "Too many requests. Try again shortly.") => new HttpError("rate_limited", msg);

/** Throw not_found when a row is missing. */
export function must<T>(v: T | undefined | null, what?: string): T {
  if (v === undefined || v === null) throw notFound(what);
  return v;
}

/** Postgres unique-violation → 409 with a readable message. */
export function isUniqueViolation(err: unknown): boolean {
  return typeof err === "object" && err !== null && "code" in err && (err as { code: string }).code === "23505";
}
