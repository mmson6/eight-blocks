import { KEEP_AFTER_HOLD_DAYS, OPENS_IN_MINUTES, TABLET_ALONE_MINUTES } from "../shared/limits";
import type { OrderState } from "./transitions";

// "I am here" (App C.2 to C.13): what a phone says after somebody has pressed it, and never more than is true.

const SECOND = 1000;
const MINUTE = 60 * SECOND;

export const HERE = {
  /** One order rings so often in an hour, and then the phone says "Say your name". */
  ringsInAnHour: 3,
  /** Twice in a moment is one press. */
  againAfter: 15 * SECOND,
  /** A tablet rings alone for so long. Then the phones of the team ring, too: whoever is in the back does not hear the counter. */
  tabletAlone: TABLET_ALONE_MINUTES * MINUTE,
  /** Where no tablet stands, the phones ring once more after this. */
  phonesAgain: 30 * SECOND,
  /** Nobody has tapped, or somebody has and did not come. */
  sayNameAfter: 3 * MINUTE,
  /** After that the line is gone from every screen. */
  overAfter: 20 * MINUTE,
  /** So many in a row without an answer, and the owner hears of it. */
  silentInARow: 3,
  /** "We open in 5 minutes" */
  opensIn: OPENS_IN_MINUTES * MINUTE,
} as const;

export type ArrivalKind = "counter" | "not_found" | "door";
export type ArrivalEnd = "done" | "not_here" | "closed" | "over";

export interface ArrivalNow {
  readonly kind: ArrivalKind;
  readonly rangAt: Date;
  readonly seenAt: Date | null;
  readonly opensAt: Date | null;
  readonly endedAt: Date | null;
  readonly endedHow: ArrivalEnd | null;
}

/**
 * quiet: they have not pressed it, or it is long over. told: it rings in the shop. seen: somebody there has tapped. opens_soon: the door opens
 * at a moment that the shop has named. say_name: nobody has tapped, nobody came, or no screen can ring. not_here: they looked, and nobody was
 * there. closed: the shop stays closed today. done: they have the coffee.
 */
export type HereState =
  "quiet" | "told" | "seen" | "opens_soon" | "say_name" | "not_here" | "closed" | "done";

const passed = (since: Date, now: Date): number => now.getTime() - since.getTime();

export function hereState(a: ArrivalNow | null, canBeHeard: boolean, now: Date): HereState {
  if (!a) return "quiet";
  if (a.endedAt !== null) {
    if (a.endedHow === "done") return "done";
    // Later it would only be old news: they may be back tomorrow.
    if (a.endedHow === "over" || passed(a.endedAt, now) > HERE.overAfter) return "quiet";
    return a.endedHow === "not_here" ? "not_here" : "closed";
  }
  if (passed(a.rangAt, now) > HERE.overAfter) return "quiet";
  if (a.opensAt !== null) return passed(a.opensAt, now) > HERE.sayNameAfter ? "say_name" : "opens_soon";
  // "They saw it. One minute" is not true for ever, either.
  if (a.seenAt !== null) return passed(a.seenAt, now) > HERE.sayNameAfter ? "say_name" : "seen";
  return canBeHeard && passed(a.rangAt, now) <= HERE.sayNameAfter ? "told" : "say_name";
}

/** A bag that somebody can come for: it is on the shelf, or among the ready ones, or the shop still keeps it. */
export function isAtTheCounter(order: OrderState, now: Date): boolean {
  if (order.fulfillment !== "pickup" || order.isMissing) return false;
  if (order.status === "ready") return true;
  // Bought from the ready bags a moment ago. It has no roast to wait for.
  if (order.status === "placed") return order.changeUntil === null && order.waitsForAddress !== true;
  return (
    order.status === "expired" && passed(order.statusSince, now) <= KEEP_AFTER_HOLD_DAYS * 24 * 60 * MINUTE
  );
}
