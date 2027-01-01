import type { ChoiceKind } from "./choices";
import { comesOn, type LateBox, lateBox } from "./mail-days";
import type { Overdue } from "./overdue";
import type { Fulfillment, OrderStatus } from "./transitions";

// What is true about an order right now. It is decided here and nowhere else. The server asks it for every page, list, email, notice, widget and
// wallet, and sends the answer along (`state`). Nobody gets the facts behind it, so nobody can decide for himself.
// Each reader has one text for each situation (`Says` in packages/words). So a new one does not compile until all of them know what to say.

/** What they have in place of a bag that they never had. `bags`: so many new ones. */
interface Instead {
  readonly instead: "new_bag" | "money";
  readonly bags: number;
}

/** Where its bag is, and how it goes on from there. */
export type OrderPlace<Moment = Date> =
  /** A gift, and nobody has said yet where it goes (docs/FLOWS.md, situation 38). Nothing is roasted before that. */
  | { readonly is: "waits_for_address" }
  /** Roasted before it was sold. Nobody has set it aside yet, or put it into a box. */
  | { readonly is: "from_the_shelf" }
  /** `isOver`: that day is over, and nobody has said that it was roasted. `isOpen`: it can still be changed. */
  | { readonly is: "in_a_roast"; readonly on: string; readonly isOver: boolean; readonly isOpen: boolean }
  | { readonly is: "roasted" }
  /** USPS has brought the box back to the shop. `wants`: what they want now. null: they have not said it. */
  | { readonly is: "came_back"; readonly wants: "ship" | "pick_up" | null }
  | { readonly is: "ready"; readonly isLastDay: boolean }
  /** Every bag of it is from a stopped roast (docs/PROBLEMS.md, part 4). `isTold`: they know why, and can choose. */
  | { readonly is: "stays_in_shop"; readonly isTold: boolean }
  | { readonly is: "on_its_way"; readonly due: string | null }
  | ({ readonly is: "late_in_the_mail" } & LateBox)
  /** USPS could not deliver it, and brings it back. `wants`: what they have chosen for the day on which it is there. */
  | { readonly is: "goes_back"; readonly wants: "ship" | "pick_up" | null }
  /** The mail still has it, and something else comes in its place. `daysLate` 0: it was not late. `goesBack`: so it does not turn up anymore. */
  | ({ readonly is: "given_up"; readonly daysLate: number; readonly goesBack: boolean } & Instead)
  /** Picked up, or delivered. `at` null: nobody has pressed "Hand over", and they have told us how it tasted. */
  | { readonly is: "with_them"; readonly at: Moment | null }
  /** It is over. Somebody else has it, no box was at the door, the mail had it before the shop could keep it, or it never left the shop. */
  | ({
      readonly is: "never_had_it";
      readonly because: "somebody_else" | "not_there" | "in_the_mail" | "never_left";
    } & Instead)
  /** Nobody came for it. The shop keeps it until this day, and after that it is given away. */
  | { readonly is: "still_there"; readonly until: string }
  | { readonly is: "given_away"; readonly until: string }
  | { readonly is: "cancelled" }
  /** All their money went back. `hadIt`: the bag is with them all the same. */
  | { readonly is: "refunded"; readonly hadIt: boolean };

/** The same, and whether the shop keeps its word. */
export type OnTheWay<Moment = Date> =
  | OrderPlace<Moment>
  /**
   * The shop has not pressed its button in time: it is not on the shelf yet, or has not left. `isEarly`: we have only asked the shop, and the hour
   * that was promised is still to come.
   */
  | {
      readonly is: "not_ready";
      readonly isEarly: boolean;
      readonly chooseFrom: Moment | null;
      readonly place: OrderPlace<Moment>;
    }
  /** The shop has named another hour, before the first one was over. `was`: the first one. */
  | { readonly is: "new_time"; readonly was: Moment | null; readonly place: OrderPlace<Moment> };

/** The most important thing about an order. */
export type OrderNow<Moment = Date> =
  | OnTheWay<Moment>
  /** A bag of it is with them or comes to them, and nobody should drink it. */
  | { readonly is: "do_not_drink"; readonly place: OrderPlace<Moment> }
  /** We have asked them how it goes on. `mayWait`: whoever says nothing takes what was planned. `meanwhile`: what is true without the question. */
  | {
      readonly is: "asks";
      readonly about: ChoiceKind | "stop";
      readonly mayWait: boolean;
      readonly meanwhile: OnTheWay<Moment>;
    };

export interface OrderFacts<Moment = Date> {
  readonly status: OrderStatus;
  readonly get: Fulfillment;
  readonly today: string;
  /** Orders for its roast are open. */
  readonly isOpen: boolean;
  readonly waitsForAddress: boolean;
  readonly roastOn: string | null;
  /** Whether the shop is behind (`overdue`), and from when on they may take the money. */
  readonly late: Overdue;
  readonly chooseFrom: Moment | null;
  /** The shop has named another hour. */
  readonly newTime: { readonly was: Moment | null } | null;
  readonly holdUntil: string | null;
  /** If nobody comes, it waits so long. */
  readonly keptUntil: string;
  readonly shippedAt: Moment | null;
  readonly gotItAt: Moment | null;
  /** The days that we have promised, and after how many more of them they may choose. */
  readonly arrives: { readonly from: string; readonly until: string } | null;
  readonly lateDays: number;
  readonly box: { readonly status: BoxState; readonly expectedOn: string | null } | null;
  /** What they have chosen for a box that came back, or comes back. */
  readonly wantsBack: "ship" | "pick_up" | null;
  /** They never had it, and something comes in its place. */
  readonly instead: Instead["instead"] | null;
  readonly newBags: number;
  /** Every bag of it is from a stopped roast. */
  readonly isAllStopped: boolean;
  /** One of them is, they know it, and they have not chosen yet. */
  readonly isStopOpen: boolean;
  /** The roast of a bag in it was stopped for safety, and it did not stay in the shop. */
  readonly isUnsafe: boolean;
  readonly choice: { readonly kind: ChoiceKind; readonly withoutAnswer: string } | null;
}
export type BoxState = "label" | "in_transit" | "late" | "delivered" | "returning" | "returned";

export function orderNow<Moment>(o: OrderFacts<Moment>): OrderNow<Moment> {
  const place = placeNow(o);
  // What could hurt somebody goes before everything else.
  if (o.isUnsafe && reachesThem(o, place)) return { is: "do_not_drink", place };
  const meanwhile = keepsItsWord(o, place);
  // Nobody has to choose about a bag for which they have something else already.
  if (BAG[place.is] === "gone" || place.is === "given_up") return meanwhile;
  if (o.choice)
    return {
      is: "asks",
      about: o.choice.kind,
      mayWait: ["new_day", "wait"].includes(o.choice.withoutAnswer),
      meanwhile,
    };
  return o.isStopOpen ? { is: "asks", about: "stop", mayWait: false, meanwhile } : meanwhile;
}

/** They have a bag of it, or the mail brings one. */
function reachesThem(o: OrderFacts<unknown>, place: OrderPlace<unknown>): boolean {
  switch (place.is) {
    case "with_them":
    case "on_its_way":
    case "late_in_the_mail":
      return true;
    case "given_up":
      return !place.goesBack;
    case "never_had_it":
      return place.because === "in_the_mail";
    case "refunded":
      return place.hadIt || ["in_transit", "late", "delivered"].includes(o.box?.status ?? "");
    default:
      return false;
  }
}

const NOT_READY_YET: readonly OrderPlace["is"][] = ["from_the_shelf", "in_a_roast", "roasted", "came_back"];
function keepsItsWord<Moment>(o: OrderFacts<Moment>, place: OrderPlace<Moment>): OnTheWay<Moment> {
  if (!NOT_READY_YET.includes(place.is)) return place;
  if (o.late !== "on_time")
    return { is: "not_ready", isEarly: o.late === "ask_shop", chooseFrom: o.chooseFrom, place };
  return o.newTime ? { is: "new_time", was: o.newTime.was, place } : place;
}

function placeNow<Moment>(o: OrderFacts<Moment>): OrderPlace<Moment> {
  if (o.isAllStopped && ["placed", "scheduled", "roasted", "ready", "expired"].includes(o.status))
    return { is: "stays_in_shop", isTold: o.isStopOpen };
  switch (o.status) {
    case "draft":
      throw new Error("A draft is no order yet");
    case "placed":
    case "scheduled":
      if (o.waitsForAddress) return { is: "waits_for_address" };
      if (o.roastOn === null) return { is: "from_the_shelf" };
      return { is: "in_a_roast", on: o.roastOn, isOver: o.roastOn < o.today, isOpen: o.isOpen };
    case "roasted":
      return o.box?.status === "returned" ? { is: "came_back", wants: o.wantsBack } : { is: "roasted" };
    case "ready":
      return { is: "ready", isLastDay: o.holdUntil !== null && o.holdUntil <= o.today };
    case "shipped":
      return inTheMail(o);
    case "fulfilled":
      if (!o.instead) return { is: "with_them", at: o.gotItAt };
      return { is: "never_had_it", because: whyNever(o), instead: o.instead, bags: o.newBags };
    case "expired":
      return { is: o.keptUntil >= o.today ? "still_there" : "given_away", until: o.keptUntil };
    case "cancelled":
      return { is: "cancelled" };
    case "refunded":
      return { is: "refunded", hadIt: o.gotItAt !== null };
  }
}
function whyNever(o: OrderFacts<unknown>): "somebody_else" | "not_there" | "in_the_mail" | "never_left" {
  if (o.gotItAt !== null) return o.get === "pickup" ? "somebody_else" : "not_there";
  return o.shippedAt === null ? "never_left" : "in_the_mail";
}
function inTheMail(o: OrderFacts<unknown>): OrderPlace<never> {
  const goesBack = o.box?.status === "returning" || o.box?.status === "returned";
  const box = { ...o, expectedOn: o.box?.expectedOn ?? null };
  const late = goesBack || !o.box ? null : lateBox(box, o.lateDays);
  if (o.instead)
    return { is: "given_up", daysLate: late?.days ?? 0, goesBack, instead: o.instead, bags: o.newBags };
  if (goesBack) return { is: "goes_back", wants: o.wantsBack };
  return late ? { is: "late_in_the_mail", ...late } : { is: "on_its_way", due: comesOn(box) };
}

/** Where its bag is, whatever else is up with it. */
export function placeOf<Moment>(now: OrderNow<Moment>): OrderPlace<Moment> {
  if (now.is === "asks") return placeOf(now.meanwhile);
  return "place" in now ? now.place : now;
}

/** `to_come`: nobody has roasted it yet, or set it aside. `gone`: nobody gets it anymore. */
export type BagIs = "to_come" | "in_the_shop" | "with_the_mail" | "with_them" | "gone";
const BAG: Readonly<Record<OrderPlace["is"], BagIs>> = {
  waits_for_address: "to_come",
  from_the_shelf: "to_come",
  in_a_roast: "to_come",
  roasted: "in_the_shop",
  came_back: "in_the_shop",
  ready: "in_the_shop",
  stays_in_shop: "in_the_shop",
  still_there: "in_the_shop",
  on_its_way: "with_the_mail",
  late_in_the_mail: "with_the_mail",
  goes_back: "with_the_mail",
  given_up: "with_the_mail",
  with_them: "with_them",
  never_had_it: "gone",
  given_away: "gone",
  cancelled: "gone",
  refunded: "gone",
};
export const bagOf = (now: OrderNow<unknown>): BagIs => BAG[placeOf(now).is];

/** Without what we have asked them. */
export const meanwhileOf = <Moment>(now: OrderNow<Moment>): Exclude<OrderNow<Moment>, { is: "asks" }> =>
  now.is === "asks" ? now.meanwhile : now;

/** Somebody can come for it, today or later. */
export function canBeFetched(now: OrderNow<unknown>): boolean {
  const bag = bagOf(now);
  return (bag === "to_come" || bag === "in_the_shop") && placeOf(now).is !== "stays_in_shop";
}

/** They may have it in their hands, also if nobody has pressed a button. So something can be wrong with the coffee itself. */
export function mayHaveIt(now: OrderNow<unknown>): boolean {
  const place = placeOf(now);
  if (place.is === "refunded") return place.hadIt;
  return place.is === "given_away" || (place.is !== "given_up" && !["to_come", "gone"].includes(bagOf(now)));
}
