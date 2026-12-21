import { z } from "zod";

export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export type Endpoint<I extends z.ZodTypeAny = z.ZodTypeAny, O = unknown> = {
  method: HttpMethod;
  /** Express-style path; `:name` segments are filled from input fields of the same name. */
  path: string;
  input: I;
  /** No auth required. */
  public?: boolean;
  /** Phantom type carrier for the response body. Never read at runtime. */
  _output?: O;
};

export type InputOf<E> = E extends Endpoint<infer I, unknown> ? z.input<I> : never;
export type ParsedInputOf<E> = E extends Endpoint<infer I, unknown> ? z.output<I> : never;
export type OutputOf<E> = E extends Endpoint<z.ZodTypeAny, infer O> ? O : never;

/**
 * Define an endpoint. Usage: `endpoint<ResponseType>()({ method, path, input })`.
 * The double call lets TypeScript infer the input schema while the output type is given explicitly.
 */
export function endpoint<O>() {
  return <I extends z.ZodTypeAny>(def: { method: HttpMethod; path: string; input: I; public?: boolean }): Endpoint<I, O> =>
    def as Endpoint<I, O>;
}

export const noInput = z.object({}).strict();

/** Names of `:params` in a path. */
export function pathParams(path: string): string[] {
  return [...path.matchAll(/:([A-Za-z0-9_]+)/g)].map((m) => m[1] as string);
}
