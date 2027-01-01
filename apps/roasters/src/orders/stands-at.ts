import type { ShopOrder } from "@eightblocks/contracts";
import * as w from "@eightblocks/words";
import type { Shade } from "../kit/parts";

export interface StandLine {
  readonly icon:
    | "check"
    | "clock"
    | "flame"
    | "truck"
    | "orders"
    | "info"
    | "undo"
    | "pen"
    | "warning"
    | "gift"
    | "talk"
    | "people"
    | "repeat";
  readonly shade?: Shade;
  readonly title: string;
  readonly sub?: string | undefined;
}
/** Where an order stands, in one or two lines: the first thing on its page (roasters 3.9, 3.13, 3.16). */
export function standsAt(o: ShopOrder, zone: string): readonly StandLine[] {
  const isOver = o.status === "cancelled" || o.status === "refunded";
  if (w.isAllStopped(o.items) && !isOver && !w.theyGet(o)) return [stopped(o)];
  if (o.asks && o.asks.chosen === null) return weAsked(o, o.asks, zone);
  switch (o.status) {
    case "placed":
    case "scheduled":
      if (o.gift?.waits) return [waitsForFriend(o.gift.to)];
      return o.roastOn ? inARoast(o, o.roastOn, zone) : [fromTheShelf(o)];
    case "roasted":
      return [o.box?.status === "returned" ? cameBack(o) : roasted(o)];
    case "ready":
      return [
        {
          icon: "orders",
          title: o.holdUntil ? `On the shelf until ${day(o, o.holdUntil)}` : "On the shelf",
          sub: o.readyAt ? `Since ${at(o, o.readyAt, zone)}` : undefined,
        },
      ];
    case "shipped":
      return w.comesBack(o) ? [comingBack(o)] : onItsWay(o);
    case "fulfilled":
      return [theyHaveIt(o, zone)];
    case "expired":
      return [nobodyCame(o)];
    case "cancelled":
      return [{ icon: "undo", title: "Cancelled", sub: "You have nothing to do" }];
    case "refunded":
      return [{ icon: "undo", title: "The money went back", sub: whoPays(o) }];
    default:
      return [];
  }
}

const day = (o: ShopOrder, on: string): string => w.day(on, o.today);
const at = (o: ShopOrder, moment: string, zone: string): string => w.dayAndTime(moment, zone, o.today);
const leaves = (o: ShopOrder): string | undefined =>
  o.leavesOn ? w.boxLeaves(o.leavesOn, o.today) : undefined;
const usps = (o: ShopOrder): string => (o.box?.news ? `USPS: ${o.box.news}` : "USPS has it");
/** For whoever may see money. It went back to the customer, and the shop is paid all the same. */
const whoPays = (o: ShopOrder): string =>
  o.money && o.money.receiveCents > 0 ? "That is on us. You are paid all the same" : "This order is over";

function stopped(o: ShopOrder): StandLine {
  const isGone = o.status === "fulfilled" || o.status === "shipped";
  return {
    icon: "warning",
    shade: "red",
    title: "Its roast was stopped",
    sub: `${isGone ? "" : "Nobody hands it over or mails it. "}${w.wantsForIt(o)}`,
  };
}

function weAsked(o: ShopOrder, asks: NonNullable<ShopOrder["asks"]>, zone: string): readonly StandLine[] {
  const isBack = o.box?.status === "returned";
  const first = w.decides(o);
  const line = {
    icon: "talk",
    shade: "amber",
    sub: `Until ${w.deadline(asks.answerBy, zone, o.today)}. ${w.ifSilent(asks)}`,
  } as const;
  return asks.kind === "returned"
    ? [
        isBack ? cameBack(o) : comingBack(o),
        { ...line, title: `We asked ${first}: a new address, or pick it up here` },
      ]
    : [{ ...line, title: `We asked ${first} what to do` }];
}

const waitsForFriend = (friend: string): StandLine => ({
  icon: "gift",
  shade: "amber",
  title: "A gift that waits for an address",
  sub: `It is in the next roast once ${w.firstName(friend)} says where it goes`,
});

const fromTheShelf = (o: ShopOrder): StandLine => ({
  icon: "orders",
  ...(o.get === "pickup"
    ? { title: "From the bags that are ready", sub: "Set it aside" }
    : { title: "From the bags that are ready, by mail", sub: leaves(o) ?? "It goes out today" }),
});

function inARoast(o: ShopOrder, roastOn: string, zone: string): readonly StandLine[] {
  const isLate = roastOn < o.today;
  const ready =
    o.pickupFrom && `${o.pickupFrom < o.now ? "Promised for" : "Ready"} ${at(o, o.pickupFrom, zone)}`;
  const sub = o.get === "pickup" ? (ready ?? undefined) : leaves(o);
  if (isLate)
    return [{ icon: "flame", shade: "amber", title: `It should have been roasted ${day(o, roastOn)}`, sub }];
  const roasts: StandLine = { icon: "flame", title: `Roasts ${w.whenAndDate(roastOn, o.today)}`, sub };
  if (o.status !== "placed") return [roasts];
  return [
    roasts,
    {
      icon: "pen",
      title: `${w.decides(o)} can still change it`,
      sub: "Until orders for this roast close",
    },
  ];
}

function roasted(o: ShopOrder): StandLine {
  const label = o.box
    ? o.box.printedAt
      ? "Its label is printed, and USPS has not scanned it"
      : "Its label is on the way"
    : (leaves(o) ?? "It has no label yet");
  return {
    icon: "flame",
    title: o.roastedOn ? `Roasted ${day(o, o.roastedOn)}` : "Roasted",
    sub: o.get === "pickup" ? "Not on the shelf yet" : label,
  };
}

function onItsWay(o: ShopOrder): readonly StandLine[] {
  const instead = w.theyGet(o);
  const late = w.lateBox(o);
  const arrives = o.arrives ? `Arrives ${w.days(o.arrives.from, o.arrives.until)}` : "On its way";
  const isLate = late?.now
    ? `Late. It arrives ${day(o, late.now)} now`
    : late && `${w.daysLate(late.days)}${instead ? "" : ". We look for it"}`;
  const box: StandLine = { icon: "truck", title: isLate ?? arrives, sub: usps(o) };
  // If the first one still turns up, it is theirs, too.
  return instead ? [box, { icon: "repeat", title: instead, sub: "You are paid for this one" }] : [box];
}

function theyHaveIt(o: ShopOrder, zone: string): StandLine {
  const first = w.decides(o);
  const instead = w.theyGet(o);
  const last = o.history.findLast((h) => ["handed_over", "got_it", "delivered"].includes(h.what));
  const has = w.whoHasIt(o);
  if (has)
    return {
      icon: has === "nobody" ? "truck" : "people",
      shade: "amber",
      title:
        has === "nobody"
          ? `USPS says it is there, and ${first} does not have it`
          : "Somebody else picked it up",
      sub: instead ?? w.WHY_NOBODYS.money_back,
    };
  if (instead && !last) return { icon: "repeat", title: instead, sub: "This one stays with you" };
  const isToday = last && w.dayAt(last.at, zone) === o.today;
  const when = last ? ` ${at(o, last.at, zone)}` : "";
  return {
    icon: "check",
    shade: "green",
    title:
      o.get === "pickup"
        ? `${first} picked it up${last && isToday ? ` at ${w.time(last.at, zone)}` : when}`
        : `Delivered${when}`,
    sub: last && last.what !== "delivered" ? w.handedBy(last, first) : undefined,
  };
}

function nobodyCame(o: ShopOrder): StandLine {
  const paid = o.replaces ? "" : "You are paid. ";
  const isKept = o.keptUntil !== null && o.keptUntil >= o.today;
  return {
    icon: "clock",
    shade: "amber",
    title: isKept
      ? `Nobody came. Keep it until ${day(o, o.keptUntil ?? "")}`
      : "Nobody came. It is yours now",
    sub: o.can.includes("hand_over")
      ? `${paid}${w.decides(o)} can still come, or pay to have it mailed`
      : `${paid}This order is over`,
  };
}

const comingBack = (o: ShopOrder): StandLine => ({
  icon: "truck",
  title: "On its way back to you",
  sub: usps(o),
});
function cameBack(o: ShopOrder): StandLine {
  const chosen = o.asks?.kind === "returned" ? o.asks.chosen : null;
  const waits = chosen === "pick_up" || o.get === "pickup" ? `, and waits here for ${w.decides(o)}` : "";
  return {
    icon: "truck",
    shade: "amber",
    title: `The box came back${chosen === "ship" ? ", and goes out again" : waits}`,
    sub: `${o.box?.news ? `USPS: ${o.box.news}. ` : ""}${chosen === "ship" ? "The new postage is paid. " : ""}It costs you nothing`,
  };
}
