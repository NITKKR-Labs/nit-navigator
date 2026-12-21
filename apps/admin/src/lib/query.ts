"use client";

import { ApiError, type Endpoint, type InputOf, type OutputOf } from "@nav/contracts";
import { useMutation, useQuery, useQueryClient, type QueryKey } from "@tanstack/react-query";
import { useAuth } from "./auth";
import { useToast } from "@/components/toast";

type AnyCall = (ep: Endpoint, input?: unknown) => Promise<unknown>;

/** Query key for an endpoint call: the path template first, so invalidating by endpoint hits every id. */
export function keyFor(ep: Endpoint, input?: unknown): QueryKey {
  return input === undefined ? [ep.method, ep.path] : [ep.method, ep.path, input];
}

/**
 * Typed query over a contract endpoint: `useApi(api.notices.list, { limit: 20 })`.
 * Pass `null` as input to keep the query disabled until its inputs are ready.
 */
export function useApi<E extends Endpoint>(
  ep: E,
  input: InputOf<E> | null | undefined,
  opts: { enabled?: boolean; refetchInterval?: number | false; staleTime?: number } = {},
) {
  const { client } = useAuth();
  const call = client.call as unknown as AnyCall;
  return useQuery<OutputOf<E>, ApiError>({
    queryKey: keyFor(ep, input ?? undefined),
    queryFn: () => call(ep, input ?? undefined) as Promise<OutputOf<E>>,
    enabled: input !== null && (opts.enabled ?? true),
    refetchInterval: opts.refetchInterval,
    staleTime: opts.staleTime,
  });
}

/**
 * Typed mutation. Errors are toasted (ApiError.message) unless `silent`; `success` toasts on success;
 * `invalidate` lists endpoints whose cached queries should refetch afterwards.
 */
export function useApiMutation<E extends Endpoint>(
  ep: E,
  opts: {
    invalidate?: Endpoint[];
    success?: string | ((out: OutputOf<E>) => string | null);
    onSuccess?: (out: OutputOf<E>, input: InputOf<E>) => void;
    silent?: boolean;
  } = {},
) {
  const { client } = useAuth();
  const qc = useQueryClient();
  const toast = useToast();
  const call = client.call as unknown as AnyCall;
  return useMutation<OutputOf<E>, ApiError, InputOf<E>>({
    mutationFn: (input) => call(ep, input) as Promise<OutputOf<E>>,
    onSuccess: async (out, input) => {
      for (const e of opts.invalidate ?? []) await qc.invalidateQueries({ queryKey: [e.method, e.path] });
      const msg = typeof opts.success === "function" ? opts.success(out) : opts.success;
      if (msg) toast.success(msg);
      opts.onSuccess?.(out, input);
    },
    onError: (err) => {
      if (!opts.silent) toast.error(errorMessage(err));
    },
  });
}

export function errorMessage(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.code === "forbidden") return err.message || "You don't have permission to do that.";
    return err.message;
  }
  if (err instanceof Error) return err.message;
  return "Something went wrong.";
}
