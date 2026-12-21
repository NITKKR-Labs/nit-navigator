import type { Endpoint, OutputOf, ParsedInputOf } from "@nav/contracts";
import type { Ctx } from "./context";

export type Handler<E extends Endpoint> = (input: ParsedInputOf<E>, ctx: Ctx) => Promise<OutputOf<E>>;

export type Implementation = { endpoint: Endpoint; handler: (input: unknown, ctx: Ctx) => Promise<unknown> };

/** Bind a handler to its contract endpoint; input and output types come from the contract. */
export function implement<E extends Endpoint>(endpoint: E, handler: Handler<E>): Implementation {
  return { endpoint, handler: handler as Implementation["handler"] };
}

export type Module = Record<string, Implementation>;
