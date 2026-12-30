import { getPulse, type Pulse } from "@eightblocks/contracts";
import { ApiError, ask } from "@eightblocks/phone/api/ask";
import { forgetSeen, queries } from "@eightblocks/phone/api/query";
import { makeShared } from "@eightblocks/phone/api/shared";
import { AppState } from "react-native";
import { onTouch, untouchedFor } from "../counter/touch";
import { renewWork } from "./renew";

// Is anything new? The app asks every few seconds while it is open. With one small answer it knows who stands at the counter, and whether the
// lists on the screen are still right.

export interface Beat {
  readonly shop: string | null;
  readonly pulse: Pulse | null;
  /** Of this device, when the answer came. A clock of a tablet can be wrong. */
  readonly at: number;
  /** no_signal: nobody answers. down: we are down for a moment. gone: this shop is not theirs any more. */
  readonly trouble: "no_signal" | "down" | "gone" | null;
}
export const beat = makeShared<Beat>({ shop: null, pulse: null, at: 0, trouble: null });

/** The clock of our server, as far as this device knows it. */
export const serverNow = (): number => {
  const { pulse, at } = beat.now();
  return pulse ? Date.parse(pulse.now) + (Date.now() - at) : Date.now();
};

const troubleOf = (error: unknown): Beat["trouble"] =>
  !(error instanceof ApiError) || error.status === 0
    ? "no_signal"
    : error.status === 401 || error.code === "not_found" || error.code === "sign_in"
      ? "gone"
      : "down";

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

/** Asks once. Somebody presses a button, or a notice came: then nobody waits for the next turn. */
export async function askPulse(shop: string): Promise<void> {
  try {
    const pulse = await ask(getPulse, { params: { shop }, body: says ? { tablet: says as never } : {} });
    const last = beat.now();
    beat.set({ shop, pulse, at: Date.now(), trouble: null });
    if (last.pulse?.stamp !== pulse.stamp) newsAt = Date.now();
    const [before, now] = [last.shop === shop ? eyesOf(last.pulse) : null, eyesOf(pulse)];
    // For ten minutes a tablet sees what Ana may see. After that nothing of it stays, not even in what it keeps for a day without a signal.
    if (before !== null && now === null) await forgetSeen();
    else if (before !== now) await queries.invalidateQueries();
    else if (last.shop !== shop || last.pulse?.stamp !== pulse.stamp || last.trouble) await renewWork();
  } catch (error) {
    beat.set({ shop, trouble: troubleOf(error) });
  }
}

const [TABLET, PHONE, AT_NIGHT] = [10_000, 20_000, 300_000];
const HALF_AN_HOUR = 30 * 60_000;
/** When something was new the last time: then somebody works, on this device or on another one. */
let newsAt = 0;
/**
 * How long until it asks again. A tablet of the shop stands there day and night: it asks every ten seconds while the shop is open or somebody
 * works behind a closed door, and otherwise every five minutes. A phone is only open while somebody looks at it.
 */
export function pauseFor(o: {
  readonly isTablet: boolean;
  readonly isOpen: boolean;
  readonly untouched: number;
  readonly sinceNews: number;
}): number {
  if (!o.isTablet) return PHONE;
  return o.isOpen || o.untouched < HALF_AN_HOUR || o.sinceNews < HALF_AN_HOUR ? TABLET : AT_NIGHT;
}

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
    if (AppState.currentState !== "background") await askPulse(shop);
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
