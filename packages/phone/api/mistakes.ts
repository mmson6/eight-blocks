import { tellMistake } from "@eightblocks/contracts";
import { patternOf, saidBy } from "@eightblocks/core/live";
import { keep, keptValue } from "../platform/kept-value";
import { ApiError, ask } from "./ask";

/** What is broken breaks again and again. So many we tell from one start of the app, and each only once. */
const MOST = 5;
const told = new Set<string>();
let place = "/";
export const nowAt = (pattern: string): void => {
  place = pattern;
};

interface Stopped {
  readonly place: string;
  readonly said: string;
}
const nowSays = (error: unknown): Stopped => ({ place: patternOf(place), said: saidBy(error) });

/** That a server does not answer is nothing that stopped in here. And somebody may not want us to hear of anything. */
const isForUs = (error: unknown): boolean =>
  !(error instanceof ApiError) && keptValue<boolean>("tell_mistakes") !== false;

function send(what: Stopped): void {
  if (told.size >= MOST || told.has(what.said)) return;
  told.add(what.said);
  ask(tellMistake, { body: { side: "app", ...what } }).catch(() => undefined);
}

/** Tells us that something in the app stopped: on which page, and what it said. Nothing about the person (Web 10.30). */
export function tellMistakeOfOurs(error: unknown): void {
  if (isForUs(error)) send(nowSays(error));
}

type Hears = (error: unknown, isFatal?: boolean) => void;
/** Where React Native and its engine tell what nobody has caught. */
export interface Outside {
  readonly ErrorUtils?: { getGlobalHandler(): Hears; setGlobalHandler(hears: Hears): void } | undefined;
  readonly HermesInternal?: {
    enablePromiseRejectionTracker?(how: {
      readonly allRejections: boolean;
      readonly onUnhandled: (id: number, error: unknown) => void;
    }): void;
  } | null;
}
/** A part of the phone that says no is none of ours: somebody closed a sheet, or there is no signal. */
const isOurOwn = (error: unknown): boolean =>
  (error instanceof TypeError || error instanceof ReferenceError || error instanceof RangeError) &&
  !/network/i.test(error.message);

/**
 * What stops behind a button and not in a page. The phone closes the app in the same moment, so it is written down first, and the next start
 * tells us. And a version for people says nothing at all about work that stopped while nobody waited for it.
 */
export function hearOfMistakes(
  { ErrorUtils: all, HermesInternal: engine }: Outside = globalThis as unknown as Outside,
  isDev: boolean = __DEV__,
): void {
  const last = keptValue<Stopped>("stopped");
  if (last) {
    keep("stopped", null);
    send(last);
  }
  if (!all) return;
  const next = all.getGlobalHandler();
  all.setGlobalHandler((error, isFatal) => {
    if (!isFatal) tellMistakeOfOurs(error);
    else if (isForUs(error)) keep("stopped", nowSays(error));
    next(error, isFatal);
  });
  // While somebody works on it, React Native shows them itself.
  if (isDev) return;
  engine?.enablePromiseRejectionTracker?.({
    allRejections: true,
    onUnhandled: (_, error) => {
      if (isOurOwn(error)) tellMistakeOfOurs(error);
    },
  });
}
