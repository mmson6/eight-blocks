import {
  ANSWERS,
  type AnswerOf,
  type EndpointSpec,
  type InputOf,
  shopStatus,
  whoAmI,
} from "@eightblocks/contracts";
import { createAsyncStoragePersister } from "@tanstack/query-async-storage-persister";
import {
  focusManager,
  keepPreviousData,
  onlineManager,
  QueryClient,
  type UseQueryResult,
  useQueries,
  useQuery,
} from "@tanstack/react-query";
import { PersistQueryClientProvider } from "@tanstack/react-query-persist-client";
import * as Network from "expo-network";
import { type ReactNode, useEffect } from "react";
import { AppState } from "react-native";
import { isBrowser } from "../look/os";
import { kept } from "../platform/kept";
import { ApiError, ask } from "./ask";
import { IS_FOR_SHOPS } from "./site";

const SECOND = 1000;
const DAY = 24 * 3600 * SECOND;
/** So long an answer lies on the phone. On the devices of a shop stand the names of its customers, so they go sooner (our privacy page). */
const KEEPS = (IS_FOR_SHOPS ? 3 : 7) * DAY;

/** No signal, or the server is down for a moment: once more. What the server has answered it answers again. */
const again = (times: number, error: unknown): boolean =>
  times < 2 && error instanceof ApiError && [0, 502, 503, 504].includes(error.status);

export const queries = new QueryClient({
  defaultOptions: {
    queries: {
      // Coming back within half a minute does not ask again. Pulling the page down does.
      staleTime: 30 * SECOND,
      gcTime: KEEPS,
      retry: again,
      retryDelay: (n) => 800 * 2 ** n,
      networkMode: "offlineFirst",
    },
    mutations: { retry: false, networkMode: "always" },
  },
});

/**
 * What somebody saw last stays on the phone and stands there at once the next time, also without a signal: at a counter in a basement the
 * order has to open. An update keeps it, too, unless one of our answers looks different now: then the app begins with nothing.
 */
const persister = createAsyncStoragePersister({
  key: "answers",
  throttleTime: 2 * SECOND,
  storage: {
    getItem: (key) => kept.get(key),
    setItem: (key, value) => kept.set(key, value),
    removeItem: (key) => kept.remove(key),
  },
});

export function Queries({ children }: { readonly children: ReactNode }) {
  useEffect(() => {
    if (isBrowser) return;
    const app = AppState.addEventListener("change", (state) => focusManager.setFocused(state === "active"));
    const net = Network.addNetworkStateListener((state) =>
      onlineManager.setOnline(state.isConnected !== false),
    );
    return () => {
      app.remove();
      net.remove();
    };
  }, []);
  return (
    <PersistQueryClientProvider
      client={queries}
      // What lay on the phone may be from yesterday, or from the second before the app was closed. It is shown, and asked once more.
      onSuccess={() => void queries.invalidateQueries()}
      persistOptions={{
        persister,
        maxAge: KEEPS,
        buster: ANSWERS,
        dehydrateOptions: {
          shouldDehydrateQuery: (q) => q.state.status === "success" && q.meta?.keep === true,
        },
      }}
    >
      {children}
    </PersistQueryClientProvider>
  );
}

const nameOf = (spec: EndpointSpec, input: unknown): readonly unknown[] => [spec.id, input];

export interface AskHow<Answer = unknown> {
  /** Stays on the phone and opens without a signal. */
  readonly keep?: boolean;
  /** Asks only when this is true. */
  readonly when?: boolean;
  /** Asks again by itself after so many seconds while the page is open. What the last answer said can change how often. */
  readonly every?: number | false | ((last: Answer | undefined) => number | false);
  /** While the next answer loads, the last one stays. */
  readonly last?: boolean;
  /** So many seconds an answer is new. */
  readonly fresh?: number;
}

/** What a screen shows: asked once, shared by all screens, asked again when somebody comes back. */
export function useAsk<const E extends EndpointSpec>(
  spec: E,
  input: InputOf<E>,
  { keep = false, when = true, every = false, last = false, fresh }: AskHow<AnswerOf<E>> = {},
): UseQueryResult<AnswerOf<E>, Error> {
  return useQuery<AnswerOf<E>, Error>({
    queryKey: nameOf(spec, input),
    queryFn: () => ask(spec, input),
    enabled: when,
    refetchInterval: (q: { readonly state: { readonly data: AnswerOf<E> | undefined } }) => {
      const seconds = typeof every === "function" ? every(q.state.data) : every;
      return seconds === false ? false : seconds * SECOND;
    },
    ...(fresh === undefined ? {} : { staleTime: fresh * SECOND }),
    ...(last ? { placeholderData: keepPreviousData } : {}),
    meta: { keep },
  } as Parameters<typeof useQuery<AnswerOf<E>, Error>>[0]);
}

/** The same question about several things, like each order of one person. What is not there yet, or not anymore, is left out. */
export function useAskAll<const E extends EndpointSpec>(
  spec: E,
  inputs: readonly InputOf<E>[],
  { keep = false, fresh }: Pick<AskHow, "keep" | "fresh"> = {},
): readonly AnswerOf<E>[] {
  return useQueries({
    queries: inputs.map((input) => ({
      queryKey: nameOf(spec, input),
      queryFn: () => ask(spec, input),
      ...(fresh === undefined ? {} : { staleTime: fresh * SECOND }),
      meta: { keep },
    })),
    combine: (all) => all.flatMap((q) => (q.data === undefined ? [] : [q.data as AnswerOf<E>])),
  });
}

/** Something changed: these calls have a new answer. */
export const renew = (...specs: readonly EndpointSpec[]): Promise<unknown> =>
  Promise.all(specs.map((spec) => queries.invalidateQueries({ queryKey: [spec.id] })));

/** All that this app has asked since its start comes once more, also what no page shows at this moment. What did not come stays as it was. */
export const askAnew = (): Promise<void> =>
  queries.invalidateQueries({ refetchType: "all", predicate: (q) => q.options.queryFn !== undefined });

/** The same without a page: for what the app writes down for the time when it is closed. An answer that is younger than this is not asked for. */
export const answerOf = <const E extends EndpointSpec>(
  spec: E,
  input: InputOf<E>,
  seconds: number,
): Promise<AnswerOf<E>> =>
  queries.fetchQuery({
    queryKey: nameOf(spec, input),
    queryFn: () => ask(spec, input),
    staleTime: seconds * SECOND,
  }) as Promise<AnswerOf<E>>;

/** Hears the name of each call that has a new answer. */
export const onAnswers = (hear: (id: string) => void): (() => void) =>
  queries.getQueryCache().subscribe((e) => {
    if (e.type === "updated" && e.action.type === "success") hear(String(e.query.queryKey[0]));
  });

/** The answer is known already, for example because a call just gave it. */
export const know = <const E extends EndpointSpec>(spec: E, input: InputOf<E>, answer: AnswerOf<E>): void => {
  queries.setQueryData<unknown>(nameOf(spec, input), answer);
};

/** Somebody signs out: nothing stays. */
export async function forgetAnswers(): Promise<void> {
  queries.clear();
  await persister.removeClient();
}

/** Who is signed in has changed under an open page. It asks anew, and nothing that is older stays. */
export async function forgetSeen(): Promise<void> {
  await persister.removeClient();
  const stays: readonly unknown[] = [whoAmI.id, shopStatus.id];
  await queries.resetQueries({ predicate: ({ queryKey }) => !stays.includes(queryKey[0]) });
}
