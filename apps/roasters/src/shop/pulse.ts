import { getPulse, type Pulse, whoAmI } from "@eightblocks/contracts";
import { ApiError, ask } from "@eightblocks/phone/api/ask";
import { forgetSeen, queries, renew } from "@eightblocks/phone/api/query";
import { makeShared } from "@eightblocks/phone/api/shared";
import { atMost } from "@eightblocks/phone/api/within";
import { internetWorks } from "@eightblocks/phone/platform/internet";
import { keep, keptValue } from "@eightblocks/phone/platform/kept-value";
import { AppState } from "react-native";
import { onTouch, untouchedFor } from "../counter/touch";
import { PHONE, pauseFor } from "./pause-for";
import { renewWhatIsOld, renewWork } from "./renew";
import { learnServerClock } from "./server-clock";

export { serverNow } from "./server-clock";

// Is anything new? The app asks every few seconds while it is open. With one small answer it knows who stands at the counter, and whether the
// lists on the screen are still right.

export interface Beat {
  readonly shop: string | null;
  readonly pulse: Pulse | null;
  /** Of this device, when the answer came. */
  readonly at: number;
  /** no_signal: there is no internet. down: there is, and we do not answer. gone: this shop is not theirs anymore. */
  readonly trouble: "no_signal" | "down" | "gone" | null;
  /** Nobody has answered since then. */
  readonly since: number | null;
}
export const beat = makeShared<Beat>({ shop: null, pulse: null, at: 0, trouble: null, since: null });

const troubleOf = async (error: unknown): Promise<Beat["trouble"]> =>
  !(error instanceof ApiError) || error.status === 0
    ? (await internetWorks())
      ? "down"
      : "no_signal"
    : error.status === 401 || error.code === "not_found" || error.code === "sign_in"
      ? "gone"
      : "down";

/** Whenever we bring a new version, our server is gone for a few seconds. That is no reason to disturb anybody. */
const PATIENCE = 30_000;
/** What is wrong, as soon as somebody has to know it (rule 35). */
export function useTrouble(): "no_signal" | "down" | null {
  const { trouble, since } = beat.useNow();
  if (since === null || trouble === null || trouble === "gone") return null;
  return trouble === "no_signal" || Date.now() - since > PATIENCE ? trouble : null;
}
/** When the lists were right the last time, also after the app was closed in between. */
export const lastRightAt = (): number | null => beat.now().at || (keptValue<number>("answered_at") ?? null);
const KEEP_EVERY = 60_000;
let keptAt = 0;

export type Tablet = NonNullable<Parameters<typeof tabletSays>[0]>;
let says: Record<string, unknown> | null = null;
/** How a tablet of the shop is: its battery, and whether one would hear it. It goes along with each question. */
export function tabletSays(
  tablet: {
    readonly battery: number | null;
    readonly isCharging: boolean | null;
    readonly version: string;
    readonly canRing: boolean | null;
    readonly soundGoesTo: string | null;
    readonly isBehind: boolean;
  } | null,
): void {
  says = tablet;
}

/** "It is me": whose eyes this tablet has now. null: those of the staff. */
const eyesOf = (pulse: Pulse | null): string | null => pulse?.device?.acts?.name ?? null;

/** Two questions can be on their way at once, and the older answer may come last. It must not take somebody off the counter who is there. */
let asked = 0;
let answered = 0;
/**
 * Asks once. Somebody presses a button, or a notice came: then nobody waits for the next turn. true: something was new, and by now the lists on the
 * screen know it, too.
 */
export async function askPulse(shop: string): Promise<boolean> {
  asked += 1;
  const mine = asked;
  try {
    const pulse = await ask(getPulse, { params: { shop }, body: says ? { tablet: says as never } : {} });
    if (mine < answered) return false;
    answered = mine;
    const last = beat.now();
    learnServerClock(pulse.now, Date.now());
    beat.set({ shop, pulse, at: Date.now(), trouble: null, since: null });
    if (Date.now() - keptAt > KEEP_EVERY) {
      keptAt = Date.now();
      keep("answered_at", keptAt);
    }
    if (last.pulse?.stamp !== pulse.stamp) newsAt = Date.now();
    const [before, now] = [last.shop === shop ? eyesOf(last.pulse) : null, eyesOf(pulse)];
    // For ten minutes a tablet sees what Ana may see. After that nothing of it stays, not even in what it keeps for a day without a signal.
    if (before !== null && now === null) await forgetSeen();
    else if (before !== now) await queries.invalidateQueries();
    else if (last.shop !== shop || last.pulse?.stamp !== pulse.stamp || last.trouble) await renewWork();
    else {
      await renewWhatIsOld();
      return false;
    }
    return true;
  } catch (error) {
    const began = Date.now();
    const trouble = await troubleOf(error);
    if (mine < answered) return false;
    beat.set(({ since }) => ({ shop, trouble, since: since ?? began }));
    // They are off the team, or signed out from far away. What they still belong to says who they are now (whose.ts).
    if (trouble === "gone") await renew(whoAmI);
    return false;
  }
}

/** When something was new the last time: then somebody works, on this device or on another one. */
let newsAt = 0;

/**
 * The question itself ends after half a minute. The lists that it renews can wait for a signal much longer, and that must not keep the next
 * question away: nobody would see that the signal is gone, and nothing would ring.
 */
const LONGEST = 35_000;

/** Asks again and again, as long as the app is open. Returns what ends it. */
export function keepAsking(shop: string): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let isOver = false;
  let isAsking = false;
  let askedAt = 0;
  const turn = async () => {
    clearTimeout(timer);
    if (isAsking) return;
    isAsking = true;
    askedAt = Date.now();
    if (AppState.currentState !== "background") await atMost(LONGEST, () => askPulse(shop));
    isAsking = false;
    if (isOver) return;
    const { pulse } = beat.now();
    const pause = pauseFor({
      isTablet: pulse?.device?.kind === "tablet",
      isOpen: pulse?.isOpen ?? false,
      untouched: untouchedFor(),
      sinceNews: Date.now() - newsAt,
    });
    timer = setTimeout(() => void turn(), pause);
  };
  void turn();
  const listener = AppState.addEventListener("change", (state) => {
    if (state === "active") void turn();
  });
  // Whoever comes in the morning and touches it does not wait for the next turn.
  const deaf = onTouch(() => {
    if (Date.now() - askedAt > PHONE) void turn();
  });
  return () => {
    isOver = true;
    clearTimeout(timer);
    listener.remove();
    deaf();
  };
}
