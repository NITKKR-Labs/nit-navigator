import AsyncStorage from "@react-native-async-storage/async-storage";
import { createAsyncStoragePersister } from "@tanstack/query-async-storage-persister";
import {
  QueryClient,
  useInfiniteQuery,
  useMutation,
  useQuery,
  type UseMutationOptions,
  type UseQueryOptions,
} from "@tanstack/react-query";
import type { Endpoint, InputOf, OutputOf, Page } from "@nav/contracts";
import { ApiError, api, client, qk } from "./api";

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      gcTime: 1000 * 60 * 60 * 24,
      retry: (count, err) => {
        if (err instanceof ApiError && err.status >= 400 && err.status < 500) return false;
        return count < 2;
      },
    },
    mutations: { retry: false },
  },
});

/** Endpoints whose responses are persisted to disk so they render offline. */
const PERSISTED_PATHS = new Set<string>([
  api.dashboard.get.path,
  api.timetable.day.path,
  api.timetable.week.path,
  api.attendance.mine.path,
  api.notices.list.path,
  api.notices.get.path,
  api.courses.mine.path,
  api.me.get.path,
  api.me.prefs.path,
  api.grades.mine.path,
  api.exams.mySeating.path,
  api.hostel.menu.path,
]);

export const persister = createAsyncStoragePersister({ storage: AsyncStorage, key: "nav-query-cache-v1", throttleTime: 2000 });

export const persistOptions = {
  persister,
  maxAge: 1000 * 60 * 60 * 24 * 7,
  buster: "v1",
  dehydrateOptions: {
    shouldDehydrateQuery: (q: { queryKey: readonly unknown[]; state: { status: string } }) =>
      q.state.status === "success" && typeof q.queryKey[1] === "string" && PERSISTED_PATHS.has(q.queryKey[1]),
  },
};

type CallFn = <E extends Endpoint>(ep: E, input?: InputOf<E>) => Promise<OutputOf<E>>;
/** Untyped-rest bridge to `client.call` for generic hooks. */
export const call: CallFn = (ep, input) => (client.call as unknown as CallFn)(ep, input);

type QOpts<T> = Omit<UseQueryOptions<T, ApiError>, "queryKey" | "queryFn">;

/** `useQuery` bound to a contract endpoint. */
export function useApi<E extends Endpoint>(ep: E, input?: InputOf<E>, opts?: QOpts<OutputOf<E>>) {
  return useQuery<OutputOf<E>, ApiError>({
    queryKey: qk(ep, input),
    queryFn: () => call(ep, input),
    ...opts,
  });
}

/** Cursor-paginated list endpoint (`Page<T>`). */
export function useApiPages<E extends Endpoint>(ep: E, input: Omit<InputOf<E>, "cursor">) {
  return useInfiniteQuery({
    queryKey: [...qk(ep, input), "pages"],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) =>
      call(ep, { ...(input as object), cursor: pageParam } as InputOf<E>) as Promise<OutputOf<E> & Page<unknown>>,
    getNextPageParam: (last) => (last as Page<unknown>).nextCursor ?? undefined,
  });
}

/** `useMutation` bound to a contract endpoint. */
export function useApiMutation<E extends Endpoint, Ctx = unknown>(
  ep: E,
  opts?: Omit<UseMutationOptions<OutputOf<E>, ApiError, InputOf<E>, Ctx>, "mutationFn">,
) {
  return useMutation<OutputOf<E>, ApiError, InputOf<E>, Ctx>({
    mutationFn: (input) => call(ep, input),
    ...opts,
  });
}

/** Invalidate every cached query for these endpoints (any input). */
export function invalidate(...eps: Endpoint[]) {
  return Promise.all(eps.map((ep) => queryClient.invalidateQueries({ queryKey: qk(ep) })));
}
