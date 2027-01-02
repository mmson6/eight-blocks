import { OPENS_IN_MINUTES } from "@eightblocks/core/live";
import {
  type ClosedDays,
  clock,
  count,
  type DoorOfDay,
  day,
  dayAt,
  days,
  deadline,
  doorSays,
  eachCoffee,
  firstName,
  isShut,
  list,
  longDay,
  numberWord,
  type OpenWindow,
  onDay,
  openNext,
  shortCoffee,
  shortShop,
  time,
} from "./base";
import { ifTheyHaveIt } from "./orders";

// What a phone shows on its lock screen (App 0.8), and what stands in the list of notices (App 2.7). Everybody who walks past can
// read it. So it never says an amount, an address or a note. And many read it later than it comes, so it names the day: "today" only for
// what is over in the evening, and never "tomorrow".

export interface NoticeWords {
  readonly title: string;
  readonly body: string;
}

export interface OrderInNotice {
  readonly number: string;
  readonly shop: string;
  readonly timeZone: string;
  readonly today: string;
  readonly get: "pickup" | "shipping";
  readonly bags: readonly { readonly name: string; readonly quantity: number }[];
  readonly roastOn: string | null;
  readonly roastedOn: string | null;
  readonly pickupFrom: string | null;
  readonly arrives: { readonly from: string; readonly until: string } | null;
  readonly holdUntil: string | null;
  readonly hours: readonly OpenWindow[];
  readonly closedDays: readonly ClosedDays[];
  readonly gift?: { readonly to: string } | null;
}

const many = (o: OrderInNotice): boolean => !o.gift && eachCoffee(o.bags).length > 1;
/** "Guji Hambela", "coffee" for several, "gift for Min" */
const coffee = (o: OrderInNotice): string => {
  const [first] = o.bags;
  if (o.gift) return `gift for ${firstName(o.gift.to) || "your friend"}`;
  return first && !many(o) ? shortCoffee(first.name) : "coffee";
};
const shop = (o: OrderInNotice): string => shortShop(o.shop);
/** "today from 10:00 am", "Wednesday from 10:00 am" */
const from = (at: string, o: OrderInNotice): string =>
  `${onDay(dayAt(at, o.timeZone), o.today)} from ${time(at, o.timeZone)}`;
const choose = "Choose what happens now.";
const about = (number: string): string => `About ${number}.`;

/** Why a bag is on the shelf again, or still. */
export type ReadyAgain = "longer" | "hours" | "wrong_tap" | "forgot" | "somebody_else";
export const STILL_THERE: Readonly<Record<Exclude<ReadyAgain, "longer">, string>> = {
  hours: "The shop has new opening hours.",
  wrong_tap: "That was a wrong tap: your bag is still on the shelf.",
  forgot: "You left your bag there. It is back on the shelf.",
  somebody_else: "Somebody else had said your name. Your bag is back on the shelf.",
};
const FRIEND_TOO = "Your friend’s page says it, too.";

export const notices = {
  // ---- An order ---------------------------------------------------------------------------------

  order_in: (o: readonly OrderInNotice[]): NoticeWords => ({
    title: "Order in",
    body: o
      .map((x) =>
        x.roastOn
          ? `${many(x) ? list(eachCoffee(x.bags).map((b) => shortCoffee(b.name))) : coffee(x)} ${many(x) ? "roast" : "roasts"} ${day(x.roastOn, x.today)}.`
          : `${shop(x)} sets your ${coffee(x)} aside.`,
      )
      .join(" "),
  }),
  /** `isLate`: the hour or the day that we had named is over. */
  just_roasted: (o: OrderInNotice, isLate: boolean): NoticeWords => ({
    title: "Just roasted",
    body: isLate
      ? `Your ${coffee(o)} is late. You hear from us when it ${o.get === "shipping" ? "leaves" : "is on the shelf"}.`
      : o.get === "shipping"
        ? `Your ${coffee(o)} leaves with the mail${o.arrives ? ` and arrives ${days(o.arrives.from, o.arrives.until)}` : ""}.`
        : `Your ${coffee(o)} is ready ${o.pickupFrom ? from(o.pickupFrom, o) : "soon"}.`,
  }),
  ready: (o: OrderInNotice, at: Date, why?: ReadyAgain): NoticeWords => {
    if (why === "longer")
      return {
        title: "You have more time",
        body: o.holdUntil
          ? `${shop(o)} keeps your ${coffee(o)} until ${longDay(o.holdUntil)}.`
          : `${shop(o)} keeps your ${coffee(o)} a little longer.`,
      };
    const open = openNext(o.hours, at, o.timeZone, o.closedDays);
    const hours = !open
      ? ""
      : open.now
        ? ` ${shop(o)} is open until ${clock(open.closes)}.`
        : ` ${shop(o)} opens ${open.day === o.today ? "" : `${onDay(open.day, o.today)} `}at ${clock(open.opens)}.`;
    return why !== undefined
      ? { title: "Still ready to pick up", body: `${STILL_THERE[why]}${hours}` }
      : { title: "Ready to pick up", body: `Your ${coffee(o)} is on the shelf.${hours}` };
  },
  // ---- At the counter (App C.8 to C.12) ---------------------------------------------------------

  /** `withFriend`: we do not know who the friend is, so nobody else tells them. */
  new_time: (
    o: OrderInNotice,
    d: { readonly was: string | null; readonly withFriend: boolean },
  ): NoticeWords => ({
    title: o.pickupFrom
      ? d.was && dayAt(d.was, o.timeZone) === dayAt(o.pickupFrom, o.timeZone)
        ? `Ready at ${time(o.pickupFrom, o.timeZone)}, not at ${time(d.was, o.timeZone)}`
        : `Ready ${from(o.pickupFrom, o)}`
      : "A new time for your coffee",
    body: `${shop(o)} needs longer for your ${coffee(o)}.${d.withFriend ? ` ${FRIEND_TOO}` : ""}`,
  }),
  other_hours: (
    o: OrderInNotice,
    d: DoorOfDay & {
      /** null: it is on the shelf already. */
      readonly readyFrom: string | null;
      readonly withFriend: boolean;
    },
  ): NoticeWords => {
    const itself = d.readyFrom ? `is ready ${from(d.readyFrom, o)}` : isShut(d) ? "waits longer" : "is there";
    return {
      title: `${shop(o)} ${doorSays(d, o.today)}`,
      body: `Your ${coffee(o)} ${itself}.${d.withFriend ? ` ${FRIEND_TOO}` : ""}`,
    };
  },
  shop_moved: (
    o: OrderInNotice,
    d: { readonly withFriend: boolean; readonly isThere: boolean },
  ): NoticeWords => ({
    title: `${shop(o)} has moved`,
    body: `${d.isThere ? `Your ${coffee(o)} waits` : `You pick up your ${coffee(o)}`} at the new address.${d.withFriend ? ` ${FRIEND_TOO}` : ""}`,
  }),
  opens_soon: (o: OrderInNotice, at: string): NoticeWords => ({
    title: `${shop(o)} opens in ${OPENS_IN_MINUTES} minutes`,
    body: `Somebody is on the way to the door. They wrote at ${time(at, o.timeZone)}.`,
  }),
  not_here_yet: (o: OrderInNotice): NoticeWords => ({
    title: "They looked for you",
    body: `Press “I am here” again at the counter of ${shop(o)}.`,
  }),
  friend_at_closed_door: (o: OrderInNotice): NoticeWords => ({
    title: "Your friend stands at a closed door",
    body: `${shop(o)} hears it, too. Open this if you want something else.`,
  }),

  last_day: (o: OrderInNotice, closes: number | null): NoticeWords => ({
    title: "Last day to pick up",
    body: `${shop(o)} holds your ${coffee(o)} until ${closes === null ? "it closes" : clock(closes)} today.`,
  }),
  picked_up: (o: OrderInNotice, at: string): NoticeWords => ({
    title: "Picked up",
    body: `${shop(o)} handed over your ${coffee(o)} at ${time(at, o.timeZone)}. Was that you?`,
  }),
  roast_moved: (o: OrderInNotice): NoticeWords => ({
    title: "New date from the roaster",
    body: `${shop(o)} roasts your ${coffee(o)}${o.roastOn ? ` on ${longDay(o.roastOn)}` : " later"}. Does that work for you?`,
  }),
  /** `newTime`: the shop had said another hour, and that one is over, too. */
  not_ready: (o: OrderInNotice, newTime = false): NoticeWords => ({
    title: "Your coffee is late",
    body:
      o.get === "shipping"
        ? `It has not left ${shop(o)} yet. ${choose}`
        : `${shop(o)} ${newTime ? "did not keep its new time" : "did not say when it is ready"}. ${choose}`,
  }),
  /** `isGone`: it was made, and is not there anymore. */
  cannot_make: (o: OrderInNotice, isGone = false): NoticeWords => ({
    title: isGone ? "Your bag is not there anymore" : "The roaster cannot make it",
    body: `It is about your ${coffee(o)} from ${shop(o)}. ${choose}`,
  }),
  /** `on`: the day that the mail names. */
  shipped: (o: OrderInNotice, on: string | null = null, isLate = false): NoticeWords => ({
    title: "On its way",
    body: `Your ${coffee(o)} ${
      on
        ? `arrives ${onDay(on, o.today)}`
        : o.arrives
          ? `arrives ${days(o.arrives.from, o.arrives.until)}`
          : "is in the mail"
    }.${isLate ? " That is later than planned." : ""}`,
  }),
  box_late: (
    o: OrderInNotice,
    d: { readonly on: string | null; readonly choose: boolean; readonly goesBack: boolean },
  ): NoticeWords => ({
    title: d.goesBack ? "Your box is lost" : "Your box is late",
    body: d.choose
      ? `Your ${coffee(o)} ${d.goesBack ? `did not get back to ${shop(o)}` : "is still on its way"}. ${choose}`
      : `Your ${coffee(o)} arrives ${d.on ? onDay(d.on, o.today) : "a little later"}.`,
  }),
  /** A roast that was not right, and the mail had the box already. */
  left_all_the_same: (o: OrderInNotice, name: string): NoticeWords => ({
    title: "The first box comes all the same",
    body: `In it is the ${shortCoffee(name)} from ${shop(o)} that was not right. It is safe to drink.`,
  }),
  delivered: (o: OrderInNotice): NoticeWords => ({
    title: "Delivered",
    body: `Your ${coffee(o)} is there. Tell us if you cannot find it.`,
  }),
  box_back: (o: OrderInNotice, isThere = false): NoticeWords => ({
    title: isThere ? `Your box is back at ${shop(o)}` : "Your box is going back",
    body: `The mail ${isThere ? "has brought" : "brings"} your ${coffee(o)} back${isThere ? "" : ` to ${shop(o)}`}. ${choose}`,
  }),

  // ---- An answer --------------------------------------------------------------------------------

  answer: (number: string | null): NoticeWords => ({
    title: "An answer from us",
    body: number ? about(number) : "We answered your question.",
  }),
  batch_not_right: (o: OrderInNotice, name: string): NoticeWords => ({
    title: "An answer from us",
    body: `This roast of ${shortCoffee(name)} from ${shop(o)} was not right. ${choose}`,
  }),
  /** `isInShop`: they do not have it yet. A gift is with somebody else, who has to hear it. */
  do_not_drink: (o: OrderInNotice, name: string, isInShop = false): NoticeWords => {
    const what = `Your ${o.gift ? coffee(o) : shortCoffee(name)} from ${shop(o)}`;
    // The shop may have forgotten to press "Hand over".
    if (isInShop)
      return {
        title: "This one stays in the shop",
        body: `${what} was stopped. ${ifTheyHaveIt(o.gift)}.`,
      };
    return {
      title: o.gift
        ? `Please tell ${firstName(o.gift.to) || "your friend"} not to drink it`
        : "Please do not drink this one",
      body: `${what}. Open this to see what to do.`,
    };
  },
  false_alarm: (o: OrderInNotice, name: string, isInShop = false): NoticeWords => ({
    title: "It was a false alarm",
    body: `Your ${o.gift ? coffee(o) : shortCoffee(name)} from ${shop(o)} is fine.${
      isInShop ? "" : o.gift ? " It can be drunk." : " You can drink it."
    }`,
  }),

  // ---- A regular order --------------------------------------------------------------------------

  regular_soon: (d: {
    readonly coffee: string;
    readonly quantity: number;
    readonly shop: string;
    /** The day we charge. */
    readonly on: string;
    readonly today: string;
  }): NoticeWords => ({
    title: "Your regular order is next",
    body: `${d.quantity > 1 ? `${d.quantity} ` : ""}${shortCoffee(d.coffee)} from ${shortShop(d.shop)}. We charge your card ${onDay(d.on, d.today)}.`,
  }),

  // ---- The shelf --------------------------------------------------------------------------------

  runs_out: (d: {
    readonly coffee: string;
    readonly on: string;
    readonly today: string;
    /** What to buy, if it is another coffee. */
    readonly other: string | null;
    readonly shop: string;
    readonly timeZone: string;
    /** Null: a bag of it is ready. */
    readonly roast: { readonly on: string; readonly orderBy: string } | null;
  }): NoticeWords => {
    const it = d.other ? shortCoffee(d.other) : "it";
    return {
      title: `Your ${shortCoffee(d.coffee)} runs out ${onDay(d.on, d.today)}`,
      body: d.roast
        ? `${shortShop(d.shop)} roasts ${it} ${onDay(d.roast.on, d.today)}. Order by ${deadline(d.roast.orderBy, d.timeZone, d.today)}.`
        : `${shortShop(d.shop)} has ${d.other ? it : "a fresh bag"} ready.`,
    };
  },
  at_its_best: (d: { readonly coffee: string; readonly daysOld: number }): NoticeWords => ({
    title: `Your ${shortCoffee(d.coffee)} is at its best`,
    body: `It rested for ${numberWord(d.daysOld)} days. Make a cup today.`,
  }),

  // ---- Roasters they follow ---------------------------------------------------------------------

  roast_day: (d: {
    readonly today: string;
    readonly roasts: readonly {
      readonly shop: string;
      readonly roastOn: string;
      readonly orderBy: string;
      readonly timeZone: string;
    }[];
  }): NoticeWords => {
    const [first] = d.roasts;
    const shops = d.roasts.map((r) => shortShop(r.shop));
    if (!first) return { title: "", body: "" };
    if (d.roasts.length === 1)
      return {
        title: `${shops[0]} roasts ${onDay(first.roastOn, d.today)}`,
        body: `Order by ${deadline(first.orderBy, first.timeZone, d.today)}.`,
      };
    const soonest = [...d.roasts].sort((a, b) => a.orderBy.localeCompare(b.orderBy))[0] ?? first;
    return {
      title: `${count(d.roasts.length, "roaster")} you follow roast ${d.roasts.every((r) => r.roastOn === first.roastOn) ? onDay(first.roastOn, d.today) : "next"}`,
      body: `${list(shops)}. The first orders close ${deadline(soonest.orderBy, soonest.timeZone, d.today)}.`,
    };
  },
  coffee_news: (
    coffees: readonly {
      readonly name: string;
      readonly shop: string;
      readonly how: "back" | "searched" | "new";
    }[],
  ): NoticeWords => {
    const [first] = coffees;
    if (!first) return { title: "", body: "" };
    const at = shortShop(first.shop);
    if (coffees.length === 1)
      return {
        title: { new: `New at ${at}`, back: `Back at ${at}`, searched: `You looked for it: now at ${at}` }[
          first.how
        ],
        body: `${first.name}.`,
      };
    return {
      title: coffees.every((c) => c.shop === first.shop)
        ? `${count(coffees.length, "new coffee")} at ${at}`
        : `${count(coffees.length, "new coffee")} from your roasters`,
      body: `${list(coffees.slice(0, 3).map((c) => shortCoffee(c.name)))}.`,
    };
  },
  buy_it_again: (name: string): NoticeWords => ({
    title: `How was the ${shortCoffee(name)}?`,
    body: "Would you buy it again?",
  }),
  was_it_all_right: (number: string): NoticeWords => ({
    title: "Is everything all right now?",
    body: about(number),
  }),
  points_end: (on: string, today: string): NoticeWords => ({
    title: "Some of your points end soon",
    body: `You can use them until ${day(on, today)}.`,
  }),
} as const;
