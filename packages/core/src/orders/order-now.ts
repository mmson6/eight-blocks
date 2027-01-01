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

/** What the mail does with its box. */
export type InTheMail =
  /** `isNamed`: USPS has said this day. Otherwise it is the first of our own days that is not over. */
  | { readonly is: "on_its_way"; readonly due: string | null; readonly isNamed: boolean }
  | ({ readonly is: "late_in_the_mail" } & LateBox)
  /** USPS could not deliver it, and brings it back. `wants`: what they have chosen for the day on which it is there. */
  | { readonly is: "goes_back"; readonly wants: "ship" | "pick_up" | null };
/** Picked up, or delivered. `at` null: nobody has pressed "Hand over", and they have told us how it tasted. */
interface WithThem<Moment> {
  readonly is: "with_them";
  readonly at: Moment | null;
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
  | InTheMail
  /** The mail still has it, and something else comes in its place. */
  | ({ readonly is: "given_up"; readonly box: InTheMail } & Instead)
  | WithThem<Moment>
  /** It is over. Somebody else has it, no box was at the door, or it never left the shop. */
  | ({
      readonly is: "never_had_it";
      readonly because: "somebody_else" | "not_there" | "never_left";
    } & Instead)
  /** It was to stay in the shop, and the mail took it before anybody could keep it. Something else comes in its place. */
  | ({ readonly is: "left_all_the_same"; readonly bag: WithThem<Moment> | InTheMail } & Instead)
  /** Nobody came for it. The shop keeps it until this day, and after that it is given away. */
  | { readonly is: "still_there"; readonly until: string }
  | { readonly is: "given_away"; readonly until: string }
  | { readonly is: "cancelled" }
  /**
   * All their money went back. `bag`: they have it all the same, or the mail does. never_came: no box was at the door, or somebody else has it. is_back:
   * the mail brought it to the shop again. null: it never left the shop.
   */
  | {
      readonly is: "refunded";
      readonly bag:
        | WithThem<Moment>
        | InTheMail
        | { readonly is: "never_came" }
        | { readonly is: "is_back" }
        | null;
    };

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
  /**
   * We have asked them how it goes on. `mayWait`: whoever says nothing takes what was planned. `isPart`: only about some of its bags, and the others
   * go on. `meanwhile`: what is true without the question.
   */
  | {
      readonly is: "asks";
      readonly about: ChoiceKind | "stop";
      readonly mayWait: boolean;
      readonly isPart: boolean;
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
  /** They say that no box was at the door, or that somebody else has it. */
  readonly neverCame: boolean;
  /** They never had it, and something comes in its place. */
  readonly instead: Instead["instead"] | null;
  readonly newBags: number;
  /** Every bag of it is from a stopped roast. */
  readonly isAllStopped: boolean;
  /** One of them is, they know it, and they have not chosen yet. */
  readonly isStopOpen: boolean;
  /** The roast of a bag in it was stopped for safety, and it did not stay in the shop. */
  readonly isUnsafe: boolean;
  readonly choice: {
    readonly kind: ChoiceKind;
    readonly withoutAnswer: string;
    readonly isPart: boolean;
  } | null;
}
export type BoxState = "label" | "in_transit" | "late" | "delivered" | "returning" | "returned";

export function orderNow<Moment>(o: OrderFacts<Moment>): OrderNow<Moment> {
  const place = placeNow(o);
  // What could hurt somebody goes before everything else.
  if (o.isUnsafe && reachesThem(place)) return { is: "do_not_drink", place };
  const meanwhile = keepsItsWord(o, place);
  // Nobody has to choose about a bag for which they have something else already.
  if (BAG[place.is] === "gone" || place.is === "given_up") return meanwhile;
  if (o.choice)
    return {
      is: "asks",
      about: o.choice.kind,
      mayWait: ["new_day", "wait"].includes(o.choice.withoutAnswer),
      isPart: o.choice.isPart,
      meanwhile,
    };
  return o.isStopOpen
    ? { is: "asks", about: "stop", mayWait: false, isPart: !o.isAllStopped, meanwhile }
    : meanwhile;
}

/** They have a bag of it, or the mail brings one. */
function reachesThem(place: OrderPlace<unknown>): boolean {
  switch (place.is) {
    case "with_them":
    case "on_its_way":
    case "late_in_the_mail":
      return true;
    case "given_up":
      return place.box.is !== "goes_back";
    case "left_all_the_same":
    case "refunded":
      return place.bag !== null && !["goes_back", "never_came", "is_back"].includes(place.bag.is);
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
    case "shipped": {
      const box = inTheMail(o);
      return o.instead ? { is: "given_up", box, instead: o.instead, bags: o.newBags } : box;
    }
    case "fulfilled": {
      if (!o.instead) return { is: "with_them", at: o.gotItAt };
      const then = { instead: o.instead, bags: o.newBags };
      if (o.gotItAt !== null)
        return { is: "never_had_it", because: o.get === "pickup" ? "somebody_else" : "not_there", ...then };
      if (o.shippedAt === null) return { is: "never_had_it", because: "never_left", ...then };
      return { is: "left_all_the_same", bag: allTheSame(o) ?? inTheMail(o), ...then };
    }
    case "expired":
      return { is: o.keptUntil >= o.today ? "still_there" : "given_away", until: o.keptUntil };
    case "cancelled":
      return { is: "cancelled" };
    case "refunded":
      if (o.neverCame) return { is: "refunded", bag: { is: "never_came" } };
      // Of one that came back they may have picked up the bag since.
      if (o.box?.status === "returned" && o.gotItAt === null)
        return { is: "refunded", bag: { is: "is_back" } };
      return { is: "refunded", bag: allTheSame(o) };
  }
}
/** Where a bag is that nobody waits for anymore. */
function allTheSame<Moment>(o: OrderFacts<Moment>): WithThem<Moment> | InTheMail | null {
  if (o.gotItAt !== null || o.box?.status === "delivered") return { is: "with_them", at: o.gotItAt };
  return o.box && o.box.status !== "label" ? inTheMail(o) : null;
}
function inTheMail(o: OrderFacts<unknown>): InTheMail {
  if (o.box?.status === "returning" || o.box?.status === "returned")
    return { is: "goes_back", wants: o.wantsBack };
  const box = { ...o, expectedOn: o.box?.expectedOn ?? null };
  const late = o.box && lateBox(box, o.lateDays);
  if (late) return { is: "late_in_the_mail", ...late };
  const due = comesOn(box);
  return { is: "on_its_way", due, isNamed: due !== null && due === box.expectedOn };
}

/** Where its bag is, whatever else is up with it. */
export function placeOf<Moment>(now: OrderNow<Moment>): OrderPlace<Moment> {
  if (now.is === "asks") return placeOf(now.meanwhile);
  return "place" in now ? now.place : now;
}

/** What the mail does with its box, also when nobody waits for it anymore. null: the mail does not have it. */
export function mailOf(now: OrderNow<unknown>): InTheMail | null {
  const place = placeOf(now);
  const it = place.is === "given_up" ? place.box : "bag" in place ? place.bag : place;
  return it?.is === "on_its_way" || it?.is === "late_in_the_mail" || it?.is === "goes_back" ? it : null;
}

/** `to_come`: nobody has roasted it yet, or set it aside. `gone`: nobody waits for it anymore. */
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
  left_all_the_same: "gone",
  given_away: "gone",
  cancelled: "gone",
  refunded: "gone",
};
export const bagOf = (now: OrderNow<unknown>): BagIs => BAG[placeOf(now).is];

/** It is not over: its bag is still to come, in the shop, or with the mail. */
export const isUnderWay = (now: OrderNow<unknown>): boolean => !["with_them", "gone"].includes(bagOf(now));
/** In the shop, or not even roasted. */
export const isInTheShop = (now: OrderNow<unknown>): boolean =>
  ["to_come", "in_the_shop"].includes(bagOf(now));

/** It is roasted and has to go on the shelf or into a box. So does one that the mail brought back, once they have said what they want. */
export function isRoasted(now: OrderNow<unknown>): boolean {
  const place = placeOf(now);
  return place.is === "roasted" || (place.is === "came_back" && place.wants !== null);
}

/** Without what we have asked them. */
export const meanwhileOf = <Moment>(now: OrderNow<Moment>): Exclude<OrderNow<Moment>, { is: "asks" }> =>
  now.is === "asks" ? now.meanwhile : now;

/** The hour or the day that had been named is over, and it is still in the shop. */
export function isBehind(now: OrderNow<unknown>): boolean {
  const it = meanwhileOf(now);
  return it.is === "not_ready" && !it.isEarly;
}

/** Nobody has handed anything of it over, and the mail has not got it: it is in the shop, or was when the order ended. */
export function neverLeft(now: OrderNow<unknown>): boolean {
  const place = placeOf(now);
  if (place.is === "never_had_it") return place.because === "never_left";
  if (place.is === "refunded") return place.bag === null || place.bag.is === "is_back";
  return isInTheShop(now) || place.is === "cancelled" || place.is === "given_away";
}

/** Every bag of it stays in the shop, because its roast was stopped. */
export const isHeld = (now: OrderNow<unknown>): boolean => placeOf(now).is === "stays_in_shop";

/** Nothing of it goes on before they have said what they want. */
export const waitsForThem = (now: OrderNow<unknown>): boolean =>
  now.is === "asks" && !now.mayWait && !now.isPart;

/** A pickup stands on the shelf for them. What we have asked may be open all the same: the door was closed, and the bag is there. */
export function standsThere(now: OrderNow<unknown>): boolean {
  const { is } = placeOf(now);
  // A bag from the shelf waits there from the first minute, unless the shop cannot find it.
  return is === "ready" || is === "still_there" || (is === "from_the_shelf" && !waitsForThem(now));
}

/** Somebody can come for it, today or later. */
export function canBeFetched(now: OrderNow<unknown>): boolean {
  return isInTheShop(now) && !isHeld(now);
}

/** They may have it in their hands, also if nobody has pressed a button. So something can be wrong with the coffee itself. */
export function mayHaveIt(now: OrderNow<unknown>): boolean {
  const place = placeOf(now);
  if (place.is === "refunded") return place.bag?.is === "with_them";
  return place.is === "given_away" || (place.is !== "given_up" && !["to_come", "gone"].includes(bagOf(now)));
}
