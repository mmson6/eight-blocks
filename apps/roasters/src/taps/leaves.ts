import {
  atCounter,
  boxDamaged,
  cancelRoast,
  cannotMake,
  type InputOf,
  moveRoast,
  sayNewTime,
  setExtra,
  setOtherDay,
  writeToCustomer,
} from "@eightblocks/contracts";
import { ApiError, ask, newKey } from "@eightblocks/phone/api/ask";
import { queries } from "@eightblocks/phone/api/query";
import { makeShared } from "@eightblocks/phone/api/shared";
import { useGo } from "@eightblocks/phone/kit/go";
import { isBrowser } from "@eightblocks/phone/look/os";
import { feel } from "@eightblocks/phone/platform/feel";
import { keep, keptValue } from "@eightblocks/phone/platform/kept-value";
import { useCallback, useState } from "react";
import { AccessibilityInfo, AppState } from "react-native";
import { paths } from "../paths";
import { askPulse, beat, serverNow } from "../shop/pulse";
import { useTablet } from "../shop/tablet";
import { missIt } from "./queue";

// Whatever reaches a customer or moves money leaves ten seconds later, and until then one tap takes it back (10.6). It is written down first, so
// it survives an empty battery. Whoever leaves the app sends it at once, and so does whoever begins the next thing with such a clock.

export const CALLS = {
  atCounter,
  boxDamaged,
  cancelRoast,
  cannotMake,
  moveRoast,
  sayNewTime,
  setExtra,
  setOtherDay,
  writeToCustomer,
} as const;
type Name = keyof typeof CALLS;
/** On a tablet that everybody touches somebody says first who it is. Our server asks for it as well, but only when nobody stands there any more. */
const ONLY_A_PERSON: readonly Name[] = ["cancelRoast", "moveRoast", "writeToCustomer"];

export interface OneCall {
  readonly call: Name;
  readonly input: unknown;
  /** Our server does each key once, so a call that got no answer is simply sent again. */
  readonly key: string;
}
export const calls = <K extends Name>(call: K, input: InputOf<(typeof CALLS)[K]>): OneCall => ({
  call,
  input,
  key: newKey(),
});

export interface Leaving {
  readonly id: string;
  readonly shop: string;
  /** By the clock of this device. */
  readonly goesAt: number;
  readonly calls: readonly OneCall[];
  /** "We ask Dan": "in 8 seconds." stands behind it. */
  readonly says: string;
  /** The order that it is about, for the page that opens when it did not go out. */
  readonly number: string | null;
  /** The lists say "Asked" already. */
  readonly asks: boolean;
}
interface State {
  /** Its seconds run. */
  readonly clock: Leaving | null;
  /** On their way, or there is no signal. */
  readonly waits: readonly Leaving[];
}

const TEN_SECONDS = 10_000;
/** Whoever hears the screen instead of seeing it needs longer to find the button, and so does whoever moves slowly. */
const HALF_A_MINUTE = 30_000;
/** After that nobody means it any more: a message about this morning is wrong tomorrow. */
const A_DAY = 24 * 3_600_000;

const before = keptValue<State>("leaving");
/** The app was closed while the seconds ran: they had not taken it back. */
const state = makeShared<State>({
  clock: null,
  waits: before ? [...before.waits, ...(before.clock ? [before.clock] : [])] : [],
});
const change = (to: (now: State) => Partial<State>): void => {
  state.set(to);
  const { clock, waits } = state.now();
  keep("leaving", clock || waits.length > 0 ? { clock, waits } : null);
};
/** What has no more seconds and could not go out yet. */
export const unsent = (): readonly Leaving[] => state.now().waits;
export const whenWordsChange = (then: () => void): (() => void) => state.listen(then);

/** What the page does that began it. It is not written down: after a restart that page is gone. */
interface Then {
  readonly back?: (() => void) | undefined;
  readonly left?: (() => void) | undefined;
}
const then = new Map<string, Then>();
let timer: ReturnType<typeof setTimeout> | undefined;

let hearsTheScreen = false;
/** Android has a setting for whoever needs more time to press a button, for all apps ("Time to take action"). An iPhone has none. */
let needsTime = false;
const askTheDevice = () => {
  void AccessibilityInfo.isScreenReaderEnabled().then((is) => {
    hearsTheScreen = is;
  });
  void AccessibilityInfo.getRecommendedTimeoutMillis(TEN_SECONDS).then((ms) => {
    needsTime = ms > TEN_SECONDS;
  });
};
// A browser under test always says yes.
if (!isBrowser) {
  askTheDevice();
  // Somebody comes back from the settings.
  AppState.addEventListener("change", (is) => {
    if (is === "active") askTheDevice();
  });
}
AccessibilityInfo.addEventListener("screenReaderChanged", (is) => {
  hearsTheScreen = is;
});

/** The ten seconds of the one before are over now. */
export function sendNow(): Promise<void> {
  clearTimeout(timer);
  if (state.now().clock)
    change(({ clock, waits }) => ({ clock: null, waits: clock ? [...waits, clock] : waits }));
  return sendLeft();
}

function begin(one: Omit<Leaving, "id" | "goesAt">, next: Then): void {
  void sendNow();
  const id = newKey();
  // "It is me" ends at a certain minute. After that this device may not do it any more.
  const until = beat.now().pulse?.device?.acts?.until;
  const most = until ? Math.max(0, Date.parse(until) - serverNow() - 2000) : Number.POSITIVE_INFINITY;
  const wait = Math.min(hearsTheScreen || needsTime ? HALF_A_MINUTE : TEN_SECONDS, most);
  then.set(id, next);
  change(() => ({ clock: { ...one, id, goesAt: Date.now() + wait } }));
  timer = setTimeout(() => void sendNow(), wait);
  feel.done();
  AccessibilityInfo.announceForAccessibility(
    `${one.says} in ${Math.round(wait / 1000)} seconds. You can undo it.`,
  );
}

/** Somebody pressed "Undo". Nothing has happened, and the page has their words again. */
export function takeBack(): void {
  const { clock } = state.now();
  if (!clock) return;
  clearTimeout(timer);
  change(() => ({ clock: null }));
  then.get(clock.id)?.back?.();
  then.delete(clock.id);
  feel.tick();
}

export const useClock = (): Leaving | null => state.useNow().clock;
/** So many could not go out yet. */
export const useUnsent = (): number => state.useNow().waits.length;
export const isAnythingUnsent = (): boolean => state.now().clock !== null || state.now().waits.length > 0;
/** Whoever is asked something in a moment. The lists say it already, and nobody asks them twice. */
export function useAskedNow(): ReadonlySet<string> {
  const { clock, waits } = state.useNow();
  return new Set(
    [...waits, ...(clock ? [clock] : [])].filter((x) => x.asks).flatMap((x) => (x.number ? [x.number] : [])),
  );
}
/** The words to this customer that have not gone out yet. */
export function useWordsFor(number: string): readonly string[] {
  const { clock, waits } = state.useNow();
  return [...waits, ...(clock ? [clock] : [])]
    .flatMap((x) => x.calls)
    .filter((x) => x.call === "writeToCustomer")
    .map((x) => x.input as InputOf<typeof writeToCustomer>)
    .filter((x) => x.params.number === number)
    .map((x) => x.body.body);
}

let sending: Promise<void> | null = null;
/** Sends what has no more seconds, the oldest first. Also called with each pulse that got through (shop/host.tsx). */
export function sendLeft(): Promise<void> {
  sending ??= send().finally(() => {
    sending = null;
  });
  return sending;
}
async function send(): Promise<void> {
  for (;;) {
    const [first] = state.now().waits;
    if (!first) return;
    const says = await goes(first);
    if (says === "later") return;
    change(({ waits }) => ({ waits: waits.filter((x) => x.id !== first.id) }));
    if (says === "done") then.get(first.id)?.left?.();
    else
      missIt({
        id: first.id,
        shop: first.shop,
        at: first.goesAt,
        code: says.code,
        says: first.says,
        number: first.number,
      });
    then.delete(first.id);
    await Promise.allSettled([queries.invalidateQueries(), askPulse(first.shop)]);
  }
}
/** Nobody answered, or the server broke in the middle of it. It has a key, so it may simply go once more. */
const isSilence = (error: unknown): boolean =>
  !(error instanceof ApiError) ||
  error.status === 0 ||
  error.status >= 500 ||
  error.code === "too_often" ||
  error.details.why === "still_working";

async function goes(one: Leaving): Promise<"done" | "later" | { readonly code: string }> {
  if (Date.now() - one.goesAt > A_DAY) return { code: "too_late" };
  for (const { call, input, key } of one.calls)
    try {
      await ask(CALLS[call], input as never, { key });
    } catch (error) {
      return isSilence(error) ? "later" : { code: (error as ApiError).code };
    }
  return "done";
}

/** Somebody has signed out here. What still had its seconds is sent before that. */
export function forgetLeaving(): void {
  clearTimeout(timer);
  then.clear();
  change(() => ({ clock: null, waits: [] }));
}

/** For the button of a page that reaches a customer. It says no only where nobody has said yet who they are. */
export function useLeaves() {
  const tablet = useTablet();
  const go = useGo();
  const [wrong, setWrong] = useState<string | null>(null);
  const isNobody = tablet !== null && !tablet.acts;
  const run = useCallback(
    (o: {
      readonly shop: string;
      readonly says: string;
      readonly calls: readonly OneCall[];
      readonly number?: string;
      readonly asks?: boolean;
      /** They have pressed "Undo". */
      readonly back?: () => void;
      /** It has gone out. */
      readonly left?: () => void;
    }): boolean => {
      if (isNobody && o.calls.some((x) => ONLY_A_PERSON.includes(x.call))) {
        setWrong("Say first who you are. Then press it once more.");
        go(paths.itsMe);
        return false;
      }
      setWrong(null);
      const { shop, says, calls: all, number = null, asks = false, back, left } = o;
      begin({ shop, says, calls: all, number, asks }, { back, left });
      return true;
    },
    [isNobody, go],
  );
  return { wrong, run };
}
