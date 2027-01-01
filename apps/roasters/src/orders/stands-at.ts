import type { OrderPlace, ShopOrder } from "@eightblocks/contracts";
import { bagOf, type InTheMail, isInTheShop, placeOf } from "@eightblocks/core/live";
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
type Lines = readonly StandLine[];
type In<Is extends OrderPlace["is"]> = Extract<OrderPlace, { readonly is: Is }>;

/** Where an order stands, in one or two lines: the first thing on its page (roasters 3.9, 3.13, 3.16). */
export function standsAt(o: ShopOrder, zone: string): Lines {
  if (w.isAllStopped(o.items) && bagOf(o.state) !== "gone" && !w.theyGet(o)) return [stopped(o)];
  if (o.asks) return weAsked(o, o.asks, zone);
  return w.say(STANDS, placeOf(o.state), o, zone);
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
  return {
    icon: "warning",
    shade: "red",
    title: "Its roast was stopped",
    sub: `${isInTheShop(o.state) ? "Nobody hands it over or mails it. " : ""}${w.wantsForIt(o)}`,
  };
}

function weAsked(o: ShopOrder, asks: NonNullable<ShopOrder["asks"]>, zone: string): readonly StandLine[] {
  const place = placeOf(o.state);
  const first = w.decides(o);
  const line = {
    icon: "talk",
    shade: "amber",
    sub: `Until ${w.deadline(asks.answerBy, zone, o.today)}. ${w.ifSilent(asks)}`,
  } as const;
  return asks.kind === "returned"
    ? [
        place.is === "came_back" ? cameBack(place, o) : comingBack(o),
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

function inARoast(now: In<"in_a_roast">, o: ShopOrder, zone: string): Lines {
  const ready =
    o.pickupFrom && `${o.pickupFrom < o.now ? "Promised for" : "Ready"} ${at(o, o.pickupFrom, zone)}`;
  const sub = o.get === "pickup" ? (ready ?? undefined) : leaves(o);
  if (now.isOver)
    return [{ icon: "flame", shade: "amber", title: `It should have been roasted ${day(o, now.on)}`, sub }];
  const roasts: StandLine = { icon: "flame", title: `Roasts ${w.whenAndDate(now.on, o.today)}`, sub };
  if (!now.isOpen) return [roasts];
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

function onItsWay(box: InTheMail, o: ShopOrder): StandLine {
  if (box.is === "goes_back") return comingBack(o);
  const arrives = o.arrives ? `Arrives ${w.days(o.arrives.from, o.arrives.until)}` : "On its way";
  const late = (b: In<"late_in_the_mail">) =>
    b.now
      ? `Late. It arrives ${day(o, b.now)} now`
      : `${w.daysLate(b.days)}${w.theyGet(o) ? "" : ". We look for it"}`;
  return { icon: "truck", title: box.is === "late_in_the_mail" ? late(box) : arrives, sub: usps(o) };
}
/** If the first one still turns up, it is theirs, too. */
const givenUp = ({ box }: In<"given_up">, o: ShopOrder): Lines => [
  onItsWay(box, o),
  ...(box.is === "goes_back"
    ? []
    : [{ icon: "repeat", title: w.theyGet(o) ?? "", sub: "You are paid for this one" } as const]),
];

function neverHadIt({ because }: In<"never_had_it">, o: ShopOrder): StandLine {
  const instead = w.theyGet(o) ?? "";
  if (because === "never_left") return { icon: "repeat", title: instead, sub: "This one stays with you" };
  return {
    icon: because === "not_there" ? "truck" : "people",
    shade: "amber",
    title:
      because === "not_there"
        ? `USPS says it is there, and ${w.decides(o)} does not have it`
        : "Somebody else picked it up",
    sub: instead,
  };
}

function theyHaveIt(o: ShopOrder, zone: string): StandLine {
  const first = w.decides(o);
  const last = o.history.findLast((h) => ["handed_over", "got_it", "delivered"].includes(h.what));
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

function nobodyCame(now: In<"still_there" | "given_away">, o: ShopOrder): StandLine {
  const paid = o.replaces ? "" : "You are paid. ";
  return {
    icon: "clock",
    shade: "amber",
    title:
      now.is === "still_there"
        ? `Nobody came. Keep it until ${day(o, now.until)}`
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
function cameBack({ wants }: In<"came_back">, o: ShopOrder): StandLine {
  const waits = wants === "pick_up" || o.get === "pickup" ? `, and waits here for ${w.decides(o)}` : "";
  return {
    icon: "truck",
    shade: "amber",
    title: `The box came back${wants === "ship" ? ", and goes out again" : waits}`,
    sub: `${o.box?.news ? `USPS: ${o.box.news}. ` : ""}${wants === "ship" ? "The new postage is paid. " : ""}It costs you nothing`,
  };
}

const STANDS: w.Says<OrderPlace, [ShopOrder, string], Lines> = {
  waits_for_address: (_, o) => [waitsForFriend(o.gift?.to ?? "")],
  from_the_shelf: (_, o) => [fromTheShelf(o)],
  in_a_roast: inARoast,
  roasted: (_, o) => [roasted(o)],
  came_back: (now, o) => [cameBack(now, o)],
  ready: (_, o, zone) => [
    {
      icon: "orders",
      title: o.holdUntil ? `On the shelf until ${day(o, o.holdUntil)}` : "On the shelf",
      sub: o.readyAt ? `Since ${at(o, o.readyAt, zone)}` : undefined,
    },
  ],
  stays_in_shop: (_, o) => [stopped(o)],
  on_its_way: (box, o) => [onItsWay(box, o)],
  late_in_the_mail: (box, o) => [onItsWay(box, o)],
  goes_back: (_, o) => [comingBack(o)],
  given_up: givenUp,
  with_them: (_, o, zone) => [theyHaveIt(o, zone)],
  never_had_it: (now, o) => [neverHadIt(now, o)],
  left_all_the_same: (_, o) => [
    { icon: "repeat", title: w.theyGet(o) ?? "", sub: "The first box left all the same" },
  ],
  still_there: (now, o) => [nobodyCame(now, o)],
  given_away: (now, o) => [nobodyCame(now, o)],
  cancelled: () => [{ icon: "undo", title: "Cancelled", sub: "You have nothing to do" }],
  refunded: (_, o) => [{ icon: "undo", title: "The money went back", sub: whoPays(o) }],
};
