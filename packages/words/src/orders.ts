import {
  day,
  dayAndTime,
  dayAt,
  days,
  daysBetween,
  firstName,
  list,
  minutesAt,
  newWord,
  numberWord,
  onDay,
  sentence,
  shortShop,
  time,
} from "./base";

// Words about an order that a page and an email both say. docs/WORDS.md holds the rules behind them.

/** What went wrong, as a title: "The wrong grind". */
export const PROBLEMS = {
  late: "Your box is late",
  not_here: "It says delivered, but it is not here",
  damaged_box: "The box was damaged",
  came_back_address: "The box came back",
  came_back_carrier: "The box came back",
  shop_closed: "The door was closed",
  not_ready: "It was not ready",
  not_found: "They could not find your bag",
  given_to_someone_else: "Somebody else picked it up",
  wrong_coffee: "The wrong coffee",
  wrong_grind: "The wrong grind",
  missing_bag: "A bag is missing",
  too_little: "Too little coffee in the bag",
  torn_bag: "The bag was torn or open",
  old_date: "The roast date is older than promised",
  burnt_or_stale: "It tastes burnt or stale",
  bad_smell_or_mold: "It smells of mold",
  foreign_object: "Something was in the bag",
  not_my_taste: "Not your taste",
  felt_ill: "Somebody felt ill",
  charged_twice: "Charged twice",
  refund_missing: "A refund that did not arrive",
  discount_missing: "The first-order discount was missing",
} as const;
export type ProblemWord = keyof typeof PROBLEMS;
export const problem = (kind: string): string => PROBLEMS[kind as ProblemWord] ?? sentence(newWord(kind));

/** The same as part of a sentence: "You told us about EB-1042-B: the wrong grind." */
export const problemInText = (kind: string): string => {
  const words = problem(kind).replace(/^Your /, "your ");
  return words.charAt(0).toLowerCase() + words.slice(1);
};

const ABOUT_A_PAYMENT: readonly string[] = ["charged_twice", "refund_missing", "discount_missing"];
/** The title of a "no". Whoever asks about a payment did not ask for money back. */
export const saidNo = (kind: string): string =>
  ABOUT_A_PAYMENT.includes(kind) ? "We looked at it" : "We cannot refund this one";
/** The same from the side of the shop, short enough for a list (Web 14.1). */
export const PROBLEMS_AT_SHOP: Readonly<Record<string, string>> = {
  late: "Late in the mail",
  not_here: "Delivered, but not there",
  damaged_box: "Box was damaged",
  shop_closed: "Door was closed",
  not_ready: "Was not ready",
  not_found: "Bag was not found",
  given_to_someone_else: "Somebody else picked it up",
  wrong_coffee: "Wrong coffee",
  wrong_grind: "Wrong grind",
  missing_bag: "A bag was missing",
  too_little: "Too little in the bag",
  torn_bag: "Bag leaked or torn",
  old_date: "Older than promised",
  burnt_or_stale: "Tasted burnt or stale",
  bad_smell_or_mold: "Smelled of mold",
  foreign_object: "Something in the bag",
  felt_ill: "Somebody felt ill",
};
/** Where a problem stands, on the page of its order. */
export const problemAtShop = (status: string): string =>
  status === "waits_for_shop"
    ? "This waits for your answer"
    : status === "approved"
      ? "The customer has an answer already"
      : status === "closed" || status === "declined"
        ? "Nothing to pay"
        : "We look at it, and you have nothing to do now";

/** What a tip says (Web 3.30, App 5.40). `best` is its first good day, already written out. */
export const tip = (
  key: string,
  o: { readonly best?: string | null; readonly openedEarly?: string | null } = {},
): { readonly title: string; readonly text: string } =>
  ({
    grind_finer: {
      title: "Grind finer",
      text: "One or two steps. Sour coffee is mostly coffee that ran through too fast.",
    },
    hotter_water: { title: "Hotter water", text: "Just off the boil. Below 195°F it stays sour." },
    wait: {
      title: "Wait",
      text: `This bag is at its best from ${o.best ?? "next week"}.${o.openedEarly ? ` You opened it ${o.openedEarly} early.` : ""}`,
    },
    grind_coarser: {
      title: "Grind coarser",
      text: "One or two steps. Bitter coffee is mostly coffee that ran through too slowly.",
    },
    cooler_water: { title: "Cooler water", text: "Let it stand for a minute after the boil, about 200°F." },
    stop_in_time: { title: "Stop in time", text: "End it at the time of the recipe, also if water is left." },
    more_coffee: { title: "A little more coffee", text: "One gram more for each 15 g." },
    one_step_finer: { title: "One step finer", text: "The water takes more with it." },
  })[key] ?? { title: key, text: "" };

export const OFF_WORDS = {
  too_sour: "Too sour",
  too_bitter: "Too bitter",
  too_light: "Too light",
  too_dark: "Too dark",
  tasted_old: "Tastes old",
} as const;

/** The title over other coffees after a refund for taste. */
export const INSTEAD = {
  too_sour: "Rounder, from your roasters",
  too_bitter: "Less bitter, from your roasters",
  too_light: "Fuller, from your roasters",
  too_dark: "Lighter, from your roasters",
} as const;

/** Lines that our rule writes into a conversation are a word with "#" in front. */
export function talkLine(body: string, shop: string): string {
  if (!body.startsWith("#")) return body;
  return (
    {
      "#not_found": "I am at the counter and they do not find it.",
      "#asked_shop": `Sorry! We asked ${shop} on their screen. Please give them five minutes.`,
      "#found_it": "Found it. It is at the counter with your name on it.",
      "#mixed_up": "Sorry, we mixed two bags up. A new one is on its way.",
      "#not_really": "Not really.",
    }[body] ?? ""
  );
}

/** Why a bag on the shelf belongs to nobody anymore (roasters 3.16). */
export const WHY_NOBODYS = {
  money_back: "The money went back",
  new_bag: "They get another bag for it",
  nobody_came: "Nobody came for it",
} as const;

/** The same for one bag, with where it comes from. */
export const whyNobodys = (o: {
  readonly because: keyof typeof WHY_NOBODYS;
  /** Every bag of it. */
  readonly stays: boolean;
  readonly cameBack: boolean;
}): string =>
  o.stays
    ? "Its roast was stopped"
    : `${o.cameBack ? "The mail brought it back. " : ""}${WHY_NOBODYS[o.because]}`;

/** An order as far as it matters whether its bags leave the shop (`Order` in packages/contracts). */
interface MayBeStopped {
  readonly status: string;
  readonly items: readonly { readonly quantity: number; readonly stopped: boolean }[];
  readonly stops: readonly {
    readonly id: string;
    readonly kind: "quality" | "safety";
    readonly choice: string | null;
    readonly fineAgain: boolean;
  }[];
  readonly gift?: { readonly to: string } | null;
}
/** The first name of whoever drinks it. null: it is for the one who bought it. */
export function friendOf(gift: { readonly to: string }): string;
export function friendOf(gift: { readonly to: string } | null | undefined): string | null;
export function friendOf(gift: { readonly to: string } | null | undefined): string | null {
  return gift ? firstName(gift.to) || "your friend" : null;
}
/** We only know what the shop has told us, and somebody can forget to press "Hand over". This is not the matter to be wrong about. */
export const ifTheyHaveIt = (gift: { readonly to: string } | null | undefined, bags = 1): string => {
  const friend = friendOf(gift);
  if (bags > 1)
    return friend
      ? `If ${friend} has them already, please ask ${friend} not to drink them`
      : "If you have them already, please do not drink them";
  return friend
    ? `If ${friend} has it already, please tell them not to drink it`
    : "If you have it already, please do not drink it";
};
/** "a new bag", "two new bags" */
export const newBags = (n: number): string => (n === 1 ? "a new bag" : `${numberWord(n)} new bags`);
/** "A new bag comes instead", "Two new bags come instead" */
export const comesInstead = (n: number): string =>
  `${sentence(newBags(n))} ${n === 1 ? "comes" : "come"} instead`;
/**
 * "Your other Blue Door and North Branch orders are not affected." `shops`: one for each of them. `shop`: whose order is cancelled. One payment can
 * hold two orders of the same shop. Empty: nothing else comes.
 */
export function notAffected(shops: readonly string[], shop: string): string {
  if (shops.length === 0) return "";
  const names = [...new Set(shops)]
    .sort((a, b) => Number(b === shop) - Number(a === shop))
    .map((s) => (s === shop ? `other ${shortShop(s)}` : shortShop(s)));
  return `Your ${list(names)} ${shops.length === 1 ? "order is" : "orders are"} not affected.`;
}
export const bagsIn = (items: readonly { readonly quantity: number }[]): number =>
  items.reduce((n, i) => n + i.quantity, 0);
const IN_THE_SHOP: readonly string[] = ["placed", "scheduled", "roasted", "ready", "expired"];
/** Nobody has handed anything of it over, and the mail has not got it. */
export const isInTheShop = (status: string): boolean => IN_THE_SHOP.includes(status);
/** The same, also after the money went back. */
export const neverLeft = (o: {
  readonly status: string;
  readonly gotItAt: string | Date | null;
  readonly shippedAt: string | Date | null;
}): boolean => isInTheShop(o.status) || (o.gotItAt === null && o.shippedAt === null);
/**
 * Every bag of it is from a stopped roast. So nobody hands one over or mails it, and no page says "Come by" (docs/PROBLEMS.md, part 4). If only
 * one of two coffees was stopped, they come for the other one.
 */
export const staysInTheShop = (o: MayBeStopped): boolean =>
  isInTheShop(o.status) && o.items.length > 0 && o.items.every((i) => i.stopped);
interface MayHaveStayed {
  readonly stopped: boolean;
  /** Its roast was stopped before the others left, so it is still in the shop. */
  readonly stayed: boolean;
}
/** So many bags they have got. */
export const bagsTheyHave = (o: {
  readonly items: readonly (Pick<MayHaveStayed, "stayed"> & { readonly quantity: number })[];
}): number => o.items.reduce((n, i) => n + (i.stayed ? 0 : i.quantity), 0);
/** The first coffee of an order that somebody drinks, with its best days. Nobody waits for those of a stopped roast. */
export const firstWithBest = <I extends MayHaveStayed & { readonly best: object | null }>(
  items: readonly I[],
): I | undefined => items.find((i) => i.best && !i.stopped && !i.stayed);
/** Beside one coffee of an order. null: nothing is wrong with it. */
export const besideStopped = (i: MayHaveStayed): string | null =>
  i.stayed ? "It stayed in the shop" : i.stopped ? "Its roast was stopped" : null;
/** The stop about which they have to choose. null: nobody has told them yet what is wrong. */
export const openStop = (o: Pick<MayBeStopped, "stops">): MayBeStopped["stops"][number] | null =>
  o.stops.find((s) => s.choice === null) ?? null;
export const stays = (o: MayBeStopped): { readonly title: string; readonly text: string } => {
  const bags = bagsIn(o.items);
  return {
    title: bags === 1 ? "This bag stays in the shop" : "These bags stay in the shop",
    text: `${
      openStop(o)
        ? `You choose: ${newBags(bags)}, or your money back.`
        : "We look at this roast first. Please wait for our email."
    }${o.stops.some((s) => s.kind === "safety" && !s.fineAgain) ? ` ${ifTheyHaveIt(o.gift, bags)}.` : ""}`,
  };
};

/**
 * "Your Guji now roasts Thu, Apr 22 and is ready Fri, Apr 23, 10:00 am." Another bag of the same order can come from the shelf, or from another roast:
 * then the order waits for this one.
 */
export function roastsNow(d: {
  /** The coffees whose roast has moved, or the gift. */
  readonly moved: readonly string[];
  /** There is nothing else in the order. */
  readonly isAll: boolean;
  readonly on: string;
  readonly today: string;
  readonly timeZone: string;
  readonly ready: string | Date | null;
  readonly arrives: { readonly from: string; readonly until: string } | null;
}): string {
  const moved = [...new Set(d.moved)];
  const many = moved.length > 1;
  const says = (one: string, more: string) =>
    d.isAll ? ` and ${many ? more : one}` : `, and your order ${one}`;
  const then = d.ready
    ? `${says("is", "are")} ready ${dayAndTime(d.ready, d.timeZone, d.today)}`
    : d.arrives
      ? `${says("arrives", "arrive")} ${days(d.arrives.from, d.arrives.until)}`
      : "";
  return `Your ${list(moved)} now ${many ? "roast" : "roasts"} ${day(d.on, d.today)}${then}.`;
}

/** "please tell Min not to drink it": a gift is in somebody else's kitchen. */
export const notToDrink = (friend: string | null): string =>
  friend ? `please tell ${friend} not to drink it` : "please do not drink it";

const MONEY_WENT_BACK = "Your money for it went back";
/** How the other bag stands, for one that went wrong (`NewBagState` in packages/contracts). For its customer, and for the shop. */
export const newBagIs = (b: { readonly state: "comes" | "there" | "off"; readonly bags: number }): string =>
  ({
    comes: `${sentence(newBags(b.bags))} ${b.bags === 1 ? "is on its" : "are on their"} way`,
    there: `You got ${newBags(b.bags)} for it`,
    off: MONEY_WENT_BACK,
  })[b.state];
export const NEW_BAG_FOR_THEM = {
  comes: "They get another bag for it",
  there: "They got another bag for it",
  off: "The money for it went back",
} as const;
/** The one that counts: if the last one was stopped as well, the next one comes, and if somebody took the money, none does. */
export const lastNewBag = <B extends { readonly state: keyof typeof NEW_BAG_FOR_THEM }>(
  bags: readonly B[],
): B | undefined => bags.findLast((b) => b.state !== "off") ?? bags.at(-1);

/** An order that is over, and they never had its bag. Or they do, and nobody at the shop has pressed "Hand over". null: it is simply theirs. */
export function overWithout(o: {
  readonly isReplaced: boolean;
  /** The other bag does not come either. */
  readonly moneyInstead: boolean;
  readonly newBags: readonly Parameters<typeof newBagIs>[0][];
  readonly gotItAt: string | Date | null;
  readonly shippedAt: string | Date | null;
  readonly get: "pickup" | "shipping";
  readonly items: readonly { readonly stopped: boolean }[];
  readonly stops: readonly { readonly kind: "quality" | "safety"; readonly fineAgain: boolean }[];
  /** It is with somebody else. */
  readonly gift: { readonly to: string } | null;
}): { readonly state: string; readonly title: string; readonly text: string } | null {
  if (!o.isReplaced)
    // They have told us how it tasted, so they have it.
    return o.gotItAt ? null : { state: "Picked up", title: MONEY_WENT_BACK, text: "" };
  const others = lastNewBag(o.newBags)?.bags ?? 1;
  const title = o.moneyInstead ? MONEY_WENT_BACK : comesInstead(others);
  if (o.gotItAt)
    return { state: o.get === "pickup" ? "Somebody else has it" : "It was not there", title, text: "" };
  // The mail had the box before the shop could keep it.
  if (o.shippedAt) {
    const friend = friendOf(o.gift);
    return {
      state: "The first box comes all the same",
      title: o.stops.some((s) => s.kind === "safety" && !s.fineAgain)
        ? friend
          ? sentence(notToDrink(friend))
          : "Please do not drink what is in it"
        : friend
          ? `${sentence(friend)} can keep it`
          : "Keep it, or give it away",
      text: o.moneyInstead
        ? `${MONEY_WENT_BACK}.`
        : others === 1
          ? "Another bag comes as well."
          : "The new bags come as well.",
    };
  }
  const state = o.items.some((i) => i.stopped) ? "Stopped" : "Replaced";
  return { state, title, text: "This one never left the shop." };
}

/** Where a bag of a stopped roast is. `friend`: it was a gift, and is with them. */
export interface WhereItIs {
  readonly isInShop: boolean;
  readonly friend: string | null;
  /** They have told us where the gift goes, so our letter reaches them, too. */
  readonly friendKnows: boolean;
  /** Whoever drinks it, also while it is in the shop. */
  readonly gift: { readonly to: string } | null;
}
export function whereItIs(
  o: Parameters<typeof neverLeft>[0] & {
    readonly gift: {
      readonly to: string;
      readonly answeredBy: string | null;
      /** null: ninety days are over, and we do not know their email anymore. */
      readonly asked: object | null;
    } | null;
  },
): WhereItIs {
  const isInShop = neverLeft(o);
  return {
    isInShop,
    friend: isInShop ? null : friendOf(o.gift),
    friendKnows: o.gift?.answeredBy === "friend" && o.gift.asked !== null,
    gift: o.gift,
  };
}
interface StopOfOrder {
  readonly kind: "quality" | "safety";
  readonly coffee: string;
  readonly fineAgain: boolean;
  /** So many bags of that roast are in their order. */
  readonly bags: number;
}
/** The same for one stop: with two coffees they can have picked up the other one, and this one stayed. */
export const whereItStayed = (
  o: Parameters<typeof whereItIs>[0],
  s: { readonly stayed: boolean },
): WhereItIs => (s.stayed ? { ...whereItIs(o), isInShop: true, friend: null } : whereItIs(o));
export function stopTitle(s: StopOfOrder, { isInShop, friend }: WhereItIs): string {
  if (s.kind === "quality") return `Your ${s.coffee} did not turn out right`;
  if (s.fineAgain) return `Your ${s.coffee} is fine after all`;
  if (isInShop) return `Your ${s.coffee} stays in the shop`;
  return friend ? `Please tell ${friend} not to drink it` : `Please do not drink your ${s.coffee}`;
}
/** What to do with the bag itself, or with the bags. */
export function stoppedBag(s: StopOfOrder, { isInShop, friend, friendKnows, gift }: WhereItIs): string {
  const it = s.bags === 1 ? "it" : "them";
  if (isInShop) {
    const stay = `${s.bags === 1 ? "It stays" : "They stay"} in the shop`;
    return s.kind === "safety" && !s.fineAgain ? `${stay}. ${ifTheyHaveIt(gift, s.bags)}` : stay;
  }
  if (s.kind === "quality")
    return friend
      ? `${sentence(friend)} can keep ${it}. Nothing to send back`
      : `Keep ${it}, or give ${it} away. Nothing to send back`;
  if (s.fineAgain)
    return friend ? `${sentence(friend)} can drink ${it}` : `You can drink ${it}, if you still have ${it}`;
  if (!friend) return `Close ${it} and throw ${it} away. You do not have to bring ${it} back`;
  return `${s.bags === 1 ? "It has" : "They have"} to be closed and thrown away. ${
    friendKnows
      ? `We wrote to ${friend}, too, but a call from you is faster`
      : `We cannot write to ${friend}, so please call`
  }`;
}

/** What they have chosen, or have had before, in two short sentences. */
export const hasChosen = (
  choice: "new_bag" | "refund" | "had_new_bag" | "had_money",
  d: { readonly bags: number /** "$24.00 goes back to Visa ending 6411" */; readonly money: string },
): readonly [title: string, sub: string] =>
  ({
    new_bag: [
      `You asked for ${newBags(d.bags)}`,
      d.bags === 1 ? "It is on its way" : "They are on their way",
    ] as const,
    refund: [d.money, "In 5 to 10 days"] as const,
    had_money: ["You have had it back already", "So there is nothing to choose"] as const,
    had_new_bag: [
      d.bags === 1 ? "You got a new bag for it already" : "You got new bags for them already",
      "So there is nothing to choose",
    ] as const,
  })[choice];
/** The same in one line: "$24.00 goes back to Visa ending 6411, in 5 to 10 days" */
export const hasChosenSays = (...of: Parameters<typeof hasChosen>): string => {
  const [title, sub] = hasChosen(...of);
  return of[0] === "new_bag" ? `${title}. ${sub}` : `${title}, ${sub.charAt(0).toLowerCase()}${sub.slice(1)}`;
};
/** The button for another bag. Whoever cannot drink the first one reads whom it goes to. */
export const wantsNew = (bags: number, to: string | null): string =>
  to
    ? `Send ${to} ${bags === 1 ? "a new one" : `${numberWord(bags)} new ones`} instead`
    : sentence(newBags(bags));

/** Why a report stopped a whole roast by itself. */
export type StopReason = "something_in_it" | "felt_ill" | "mold";
/** What stands on the door sign of the shop, and what our email starts with, until one of us has written it (Web 10.25, 14.4). */
export const stopDraft = (reason: StopReason, shop: string): string =>
  ({
    something_in_it: `Something was found in a bag of this roast, and ${shop} knows since today. Please do not drink it.`,
    mold: `A bag of this roast smelled of mold, and ${shop} knows since today. Please do not drink it.`,
    felt_ill:
      "Somebody felt ill after a coffee from this roast. We do not know yet whether it was the coffee. Please do not drink it.",
  })[reason];

/** What people read about a batch that the shop has stopped itself. The shop can change it before it goes out. */
export const stopText = (kind: "quality" | "safety", coffee: string, on: string): string =>
  kind === "quality"
    ? `A batch of ${coffee} from ${on} came out wrong, and yours may be from it. You get a new bag or your money back. Keep the old one or throw it away.`
    : `Please do not drink ${coffee} roasted on ${on}. Throw it away, also if the bag is open. You get a new bag or your money back.`;

/**
 * What a shop passes on itself, on the sign for its door and to the people of its own website: its own words. About a coffee that could hurt
 * somebody it always begins with that nobody should drink it.
 */
export const stopSays = (kind: "quality" | "safety", text: string): readonly string[] =>
  kind === "safety" && !/do not drink/i.test(text) ? ["Please do not drink it.", text] : [text];

/** "9400 1000 0000 0000 0000 01": as it stands on the label. Nobody reads twenty-two digits to somebody else in one go. */
export const inFours = (number: string): string => number.replace(/(.{4})(?=.)/g, "$1 ");
export const tracking = (number: string): string =>
  `https://tools.usps.com/go/TrackConfirmAction?tLabels=${encodeURIComponent(number)}`;

/** Opens the way there in whatever map the phone has. */
export const directions = (place: string): string =>
  `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(place)}`;

/** How a message of a shop to a customer begins, for whoever has no hands free to think of one. */
export const MESSAGE_STARTS = [
  { id: "early", name: "Ready early", text: "Your order is ready early. Come by today if you like." },
  { id: "late", name: "Running late", text: "We are running a little late today. Your order is ready from " },
  {
    id: "grind",
    name: "Question about grind",
    text: "How do you brew it at home? We want to get the grind right.",
  },
] as const;

// ---- A box on its way ---------------------------------------------------------------------------------

/** How far a box is behind the last day that we had promised. */
export interface LateBox {
  readonly days: number;
  /** The day that USPS names now. null: it has named none, or that one is over, too. */
  readonly now: string | null;
  /** The last day that we had promised. */
  readonly was: string;
}
interface BoxOnItsWay {
  readonly today: string;
  readonly arrives: { readonly from: string; readonly until: string } | null;
  readonly box: { readonly status: string; readonly expectedOn: string | null } | null;
}
/** The day on which it comes: the one that USPS names, or the first of our days that is not over. null: nobody has named one. */
export function comesOn({ today, arrives, box }: BoxOnItsWay): string | null {
  const named = box?.expectedOn ?? null;
  if (named && named >= today) return named;
  if (!arrives) return named;
  return arrives.from >= today ? arrives.from : arrives.until;
}
/** null: it is in time, it is back on its way to the shop, or it is there. USPS never says "late", and it can be silent for days. */
export function lateBox(o: BoxOnItsWay): LateBox | null {
  if (!o.arrives || !o.box || !["in_transit", "late"].includes(o.box.status)) return null;
  const was = o.arrives.until;
  const named = o.box.expectedOn;
  const now = named && named >= o.today ? named : null;
  const days = Math.max(daysBetween(was, o.today), now ? daysBetween(was, now) : 0);
  return days > 0 ? { days, now, was } : null;
}
/**
 * "handed it to USPS at 4:12 pm": the hour of its first scan. In the night a machine scans it, and nobody of the shop stood there, so then there is
 * no hour.
 */
export function gaveToMail(at: string, timeZone: string, today: string): string {
  const on = dayAt(at, timeZone);
  const minute = minutesAt(at, timeZone);
  const isDay = minute >= 6 * 60 && minute <= 21 * 60;
  return isDay
    ? `handed it to USPS ${on === today ? "" : `on ${day(on, today)} `}at ${time(at, timeZone)}`
    : "handed it to USPS";
}
/** Whoever gave it to the mail days after the planned one is late, and not the mail. `was`: the last day that we had promised. */
export const whyLate = (o: {
  readonly leftLate: boolean;
  readonly was: string;
  readonly today: string;
  readonly shop: string;
}): string =>
  o.leftLate
    ? `${o.shop} gave it to the mail later than planned. We had said ${onDay(o.was, o.today)}`
    : `USPS moved it from ${onDay(o.was, o.today)}`;
/** They may choose now. If a day is known on which it comes, that one is said. */
export function lateAsk(now: string | null, today: string): string {
  const on = now && onDay(now, today);
  return `${on ? `It should be there ${on === "today" ? on : `on ${on}`}` : "We are looking for it"}, and you do not have to wait for that.`;
}
/** "One day late", "Four days late" */
export const daysLate = (n: number): string => `${sentence(numberWord(n))} ${n === 1 ? "day" : "days"} late`;
/**
 * What comes after a late box. `asks` is the day from which they can choose. USPS may name one behind it, and then nobody has to wait for that.
 * `url` makes a link of it, for a letter.
 */
export function lateThen(d: {
  readonly now: string | null;
  readonly asks: string;
  readonly today: string;
  readonly bags: number;
  readonly url?: string;
}): string {
  if (d.asks <= d.today) return "If it does not come, we ask you once more what you want.";
  const from = day(d.asks, d.today);
  const link = (says: string) => (d.url ? `[${says}](${d.url})` : says);
  const what = `${newBags(d.bags)} or your money back`;
  return d.now && d.now > d.asks
    ? `You do not have to wait for that: from ${from} on ${link("you can choose")} ${what}.`
    : `If it is not here by ${from}, ${link("you choose")}: ${what}.`;
}
/** It goes back to the shop, or is there again. */
export const comesBack = (o: { readonly box: { readonly status: string } | null }): boolean =>
  o.box?.status === "returning" || o.box?.status === "returned";
