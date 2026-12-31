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
  useInfiniteQuery,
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
          serializeData: onlyTheBeginning,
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

interface AllPages {
  readonly pages: readonly unknown[];
  readonly pageParams: readonly unknown[];
}
const isPaged = (data: unknown): data is AllPages =>
  typeof data === "object" && data !== null && "pages" in data && "pageParams" in data;
/** Of a long list only its first page: whoever comes next has not asked for the rest, and each page would come again every time. */
const onlyTheBeginning = (data: unknown): unknown =>
  isPaged(data) ? { pages: data.pages.slice(0, 1), pageParams: data.pageParams.slice(0, 1) } : data;

export interface LongList<Answer> {
  /** All pages that somebody has asked for so far. */
  readonly of: UseQueryResult<readonly Answer[], Error>;
  /** null: that is all of it. */
  readonly more: (() => void) | null;
  readonly isComing: boolean;
}
const PAGES = "pages";
/**
 * A long list, page after page, as far as somebody wants to see it. When something in it changes, all its pages come once more, each from the
 * end of the one before it. So nothing is missing between two pages, and nothing stands there twice.
 */
export function useAskPages<const E extends EndpointSpec>(
  spec: E,
  page: (before?: string) => InputOf<E>,
  /** Where the next page begins. null: there is none. */
  next: (last: AnswerOf<E>) => string | null,
  { keep = false, when = true, fresh }: Pick<AskHow, "keep" | "when" | "fresh"> = {},
): LongList<AnswerOf<E>> {
  const list = useInfiniteQuery<
    AnswerOf<E>,
    Error,
    readonly AnswerOf<E>[],
    readonly unknown[],
    string | null
  >({
    queryKey: [...nameOf(spec, page()), PAGES],
    queryFn: ({ pageParam }) => ask(spec, page(pageParam ?? undefined)),
    initialPageParam: null,
    getNextPageParam: (last) => next(last),
    select: (all) => all.pages,
    enabled: when,
    ...(fresh === undefined ? {} : { staleTime: fresh * SECOND }),
    meta: { keep },
  });
  const more = async () => {
    // It ends a look at the whole list that is under way. That one is made up for.
    const wasLooking = list.isFetching;
    await list.fetchNextPage();
    if (wasLooking) await list.refetch();
  };
  return {
    of: list as UseQueryResult<readonly AnswerOf<E>[], Error>,
    more: list.hasNextPage ? () => void more() : null,
    isComing: list.isFetchingNextPage,
  };
}
/** Nobody looks at the long lists anymore. */
export const beginListsAnew = (): void => {
  queries.setQueriesData<unknown>({ predicate: (q) => q.queryKey.at(-1) === PAGES }, onlyTheBeginning);
};

/** Something changed: these calls have a new answer. */
export const renew = (...specs: readonly EndpointSpec[]): Promise<unknown> =>
  Promise.all(specs.map((spec) => queries.invalidateQueries({ queryKey: [spec.id] })));

/** What stands on a page and is older than it may be comes once more. What is on its way already is not asked for twice. */
export const askForWhatIsOld = (): Promise<void> =>
  queries.refetchQueries({ type: "active", stale: true }, { cancelRefetch: false });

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
