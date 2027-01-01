import {
  ASK_AFTER_DAYS,
  FIND_LINK_HOURS,
  KEEP_AFTER_HOLD_DAYS,
  TWICE_AFTER_DAYS,
} from "@eightblocks/core/live";
import * as w from "@eightblocks/words";
import type { CoffeeInMail, Mail, MoneyInMail } from "./render";

// Emails about one order (Web 5.2 to 5.8 and their neighbors). `docs/JOBS_AND_MESSAGES.md`, part 3, says when
// each of them goes out.

export interface BagInMail {
  /** The day on this bag. With "one trip" (Web 2.8) the bags of an order can have two. */
  readonly roastedOn?: string | null;
  readonly name: string;
  readonly size: string;
  readonly grind: string;
  readonly quantity: number;
  readonly cents: number;
  readonly photo: string | null;
}

export interface OrderInMail {
  readonly number: string;
  readonly shop: string;
  readonly timeZone: string;
  /** The day of the mail at the shop. */
  readonly today: string;
  readonly get: "pickup" | "shipping";
  readonly bags: readonly BagInMail[];
  readonly roastOn: string | null;
  readonly roastedOn: string | null;
  readonly pickupFrom: string | null;
  readonly address: string;
  readonly neighborhood: string | null;
  readonly hours: readonly w.OpenWindow[];
  /** Those of every week. `hours` are those of the next seven days. */
  readonly week: readonly w.OpenWindow[];
  readonly closedDays: readonly w.ClosedDays[];
  readonly otherDays: readonly w.SingleDay[];
  /** null: nobody knows it, for example because the box should have left yesterday. */
  readonly arrives: { readonly from: string; readonly until: string } | null;
  readonly changeUntil: string | null;
  readonly holdUntil: string | null;
  readonly name: string;
  readonly code: string;
  readonly url: string;
  /** The rules of its city. */
  readonly promises: w.Promises;
  /** When the first coffee in it tastes best. */
  readonly best?: { readonly from: string; readonly until: string } | null;
  /** Where a box goes: "Evanston, IL". */
  readonly town?: string | null;
  /** Somebody else drinks it (Web 12.9). `to`: a first name. `waits`: they have not said where it goes. */
  readonly gift?: { readonly to: string; readonly note: string | null; readonly waits: boolean } | null;
}

/** "12 oz, whole bean", "12 oz × 2, drip" */
export const bagLine = (b: Pick<BagInMail, "size" | "grind" | "quantity">): string =>
  `${w.sizeTimes(b)}, ${w.grind(b.grind)}`;

const coffees = (o: OrderInMail): CoffeeInMail[] =>
  o.bags.map((b) => ({ name: b.name, detail: bagLine(b), price: w.usd(b.cents), photo: b.photo }));

/** What happens next with this order, in one or two sentences. */
export function nextSteps(o: OrderInMail): string {
  if (o.gift?.waits && o.roastOn && o.changeUntil)
    return `A gift for ${o.gift.to}. We asked where it goes. With an answer by ${w.deadline(o.changeUntil, o.timeZone, o.today)} it roasts ${w.day(o.roastOn, o.today)}, otherwise it waits for the next roast.`;
  if (o.gift) return `A gift for ${o.gift.to}, with your card in the box. ${stepsOf(o)}`;
  return stepsOf(o);
}
function stepsOf(o: OrderInMail): string {
  const roast = o.roastOn
    ? `Roasts ${w.day(o.roastOn, o.today)}.`
    : `Roasted ${w.day(o.roastedOn ?? o.today, o.today)}.`;
  if (o.get === "shipping") {
    const arrives = o.arrives ? ` Arrives ${w.days(o.arrives.from, o.arrives.until)}.` : "";
    return `${roast}${arrives}`;
  }
  const from = o.pickupFrom
    ? o.roastOn
      ? `Pick up from ${w.dayAndTime(o.pickupFrom, o.timeZone, o.today)}`
      : "We write when it is set aside for you"
    : "Pick it up";
  return o.roastOn ? `${roast} ${from} at ${o.address}.` : `${roast} ${from}.`;
}

export interface ReceiptData {
  /** The roaster tries it out. Nobody has paid. */
  readonly isTest?: boolean;
  readonly number: string;
  readonly firstName: string;
  readonly orders: readonly OrderInMail[];
  readonly money: readonly MoneyInMail[];
  readonly url: string;
  /** For somebody without an account: takes their address off this order. */
  readonly notMeUrl: string | null;
  /** Sent once more because somebody asked. */
  readonly again?: boolean;
}

/** 5.2 */
export function receipt(d: ReceiptData): Mail {
  const roasts = d.orders.some((o) => o.roastOn !== null);
  const cancel = d.orders
    .filter((o) => o.changeUntil !== null)
    .map(
      (o) =>
        `the ${w.shortShop(o.shop)} order until ${w.deadline(o.changeUntil as string, o.timeZone, o.today)}`,
    );
  return {
    subject: `${d.isTest ? "Test: " : ""}${roasts ? "Your coffee is in the next roast" : "Your coffee is on the shelf"} (${d.number})`,
    blocks: [
      { title: d.firstName ? `Thanks, ${d.firstName}.` : "Thank you." },
      ...(d.isTest ? [{ text: "This is a test order. Nothing was paid, and no number counts it." }] : []),
      ...d.orders.flatMap((o) => [
        { at: o.shop, coffees: coffees(o), note: nextSteps(o) },
        { line: true } as const,
      ]),
      { money: d.money },
      { button: d.orders.length > 1 ? "View my orders" : "View my order", to: d.url },
      ...(cancel.length > 0 ? [{ small: `You can cancel ${w.list(cancel)}.` }] : []),
    ],
    ...(d.notMeUrl
      ? { foot: `Did not place this order? [Tell us](${d.notMeUrl}) and we remove your email from it.` }
      : {}),
  };
}

/** 5.4 */
export function ready(o: OrderInMail, directionsUrl: string, why?: w.ReadyAgain): Mail {
  return {
    subject: `Your coffee is ready at ${o.shop}`,
    blocks: [
      { title: why !== undefined ? "You have more time." : "Ready when you are." },
      ...(why && why !== "longer" ? [{ text: w.STILL_THERE[why] }] : []),
      ...(why === "longer" && o.holdUntil
        ? [{ text: `Your bag waits for you until ${w.longDay(o.holdUntil)}.` }]
        : []),
      { text: `Say your name at the counter: **${o.name}**.` },
      {
        facts: [
          ["Where", [o.address, o.neighborhood].filter(Boolean).join(", ")],
          ["Open", w.doorLines(o, o.today).join("\n")],
          ...(o.holdUntil ? ([["Held until", w.day(w.plusDays(o.holdUntil, 1), o.today)]] as const) : []),
        ],
      },
      { button: "Directions", to: directionsUrl },
      { small: `Sending a friend? Give them your code: **${o.code}**` },
    ],
  };
}

/** 5.12 */
export function shopNewOrder(
  o: OrderInMail,
  d: {
    /** null: a test order. */
    readonly receivesCents: number | null;
    readonly todayUrl: string;
    readonly settingsUrl: string;
    /** sent_again: its box came back, and it goes to another address. */
    readonly why?: "shipped_after_all" | "sent_again" | "new_bag";
  },
): Mail {
  const bags = o.bags.reduce((n, b) => n + b.quantity, 0);
  const who = w.shortName(o.name);
  const title =
    d.why === "shipped_after_all"
      ? `${who} would like it shipped after all.`
      : d.why === "sent_again"
        ? `${who}’s box goes out again.`
        : d.why === "new_bag"
          ? "New bag, we pay you its price."
          : `${who} ordered ${w.count(bags, "bag")}.`;
  return {
    subject:
      d.why === "shipped_after_all"
        ? `One pickup becomes a box (${o.number})`
        : d.why === "sent_again"
          ? `A box goes out again (${o.number})`
          : o.roastOn
            ? `New order for ${w.roastOf(o.roastOn, o.today)}`
            : "New order from your shelf",
    blocks: [
      { title },
      {
        facts: [
          ["Coffee", o.bags.map((b) => `${b.name}, ${bagLine(b)}`).join("\n")],
          // A box that goes out again was roasted long ago.
          o.roastOn && !o.roastedOn
            ? ["Roast", w.day(o.roastOn, o.today)]
            : ["Roasted", w.day(o.roastedOn ?? o.today, o.today)],
          o.get === "pickup"
            ? ["Pickup", o.pickupFrom ? `From ${w.day(w.dayAt(o.pickupFrom, o.timeZone), o.today)}` : "Today"]
            : ["Ship to", o.gift?.waits ? `${o.gift.to} says where it goes` : (o.town ?? "See the order")],
          ...(o.gift
            ? ([["A gift", `For ${o.gift.to}. A card goes in the box, and no price`]] as const)
            : []),
          ["You receive", d.receivesCents === null ? "Nothing. It is a test" : w.usd(d.receivesCents)],
        ],
      },
      { button: "Open today", to: d.todayUrl },
    ],
    foot: `Prefer one email a day? [Change it](${d.settingsUrl})`,
  };
}

const names = (o: OrderInMail): string =>
  o.gift ? `gift for ${o.gift.to}` : w.list(w.eachCoffee(o.bags).map((b) => b.name));
const isMany = (o: OrderInMail): boolean => !o.gift && w.eachCoffee(o.bags).length > 1;
const shopShort = (o: OrderInMail): string => w.shortShop(o.shop);
const picture = (o: OrderInMail) =>
  o.bags[0]?.photo ? [{ photo: o.bags[0].photo, alt: `Bag of ${o.bags[0].name}` }] : [];
const place = (o: OrderInMail): string => `${o.shop}, ${o.address}`;
const directionsTo = (o: OrderInMail) => ({ button: "Directions", to: w.directions(place(o)) });
const best = (o: OrderInMail): string | null => (o.best ? w.days(o.best.from, o.best.until) : null);
const isAre = (o: OrderInMail): string => (isMany(o) ? "are" : "is");

/** 5.3. `isLate`: the hour or the day that we had named is over. */
export function justRoasted(o: OrderInMail, isLate: boolean): Mail {
  const on = o.roastedOn ?? o.today;
  // "One trip" (Web 2.8): the last bag is there now, and another one came out of the roast before.
  const now = { ...o, bags: o.bags.filter((b) => (b.roastedOn ?? on) === on) };
  const before = o.bags
    .filter((b) => !now.bags.includes(b))
    .map((b) => ` The ${w.shortCoffee(b.name)} is from ${w.day(b.roastedOn ?? on, o.today)}.`);
  const next = isLate
    ? ` It is later than planned. You hear from us the moment it ${o.get === "shipping" ? "leaves" : "is on the shelf"}.`
    : o.get === "shipping"
      ? o.arrives
        ? ` It leaves with the mail and arrives ${w.days(o.arrives.from, o.arrives.until)}.`
        : ""
      : o.pickupFrom
        ? ` It rests and is ready ${w.deadline(o.pickupFrom, o.timeZone, o.today).replace(/, (?=\d+:)/, " from ")}.`
        : "";
  return {
    subject: `Your ${names(now)} ${isMany(now) ? "were" : "was"} roasted ${on === o.today ? "today" : w.day(on, o.today)}`,
    blocks: [
      ...picture(o),
      { title: "Just roasted." },
      { text: `${o.shop} roasted your coffee on ${w.day(on, o.today)}.${before.join("")}${next}` },
      ...(best(o) ? [{ small: `It tastes best from ${best(o)}.` }] : []),
    ],
  };
}

/** 5.5 */
export function pickedUp(o: OrderInMail, d: { readonly at: string; readonly notMeUrl: string }): Mail {
  const at = w.time(d.at, o.timeZone);
  // Whoever carries it home does not care about two grinds of the same coffee.
  const bags: { name: string; size: string; quantity: number }[] = [];
  for (const { name, size, quantity } of o.bags) {
    const same = bags.find((b) => b.name === name && b.size === size);
    if (same) same.quantity += quantity;
    else bags.push({ name, size, quantity });
  }
  const [first] = bags;
  const what =
    first && bags.length === 1
      ? `${first.name}, ${w.sizeTimes(first)},`
      : w.list(bags.map((b) => `${b.name} (${w.sizeTimes(b)})`));
  return {
    subject: `Picked up at ${at}`,
    blocks: [
      { title: `Your coffee was picked up at ${at}.` },
      {
        text: `${o.shop} handed over ${what} on ${w.day(w.dayAt(d.at, o.timeZone), o.today)}. Enjoy it.`,
      },
      { button: "That was not me", to: d.notMeUrl, quiet: true },
      { small: `Tell us within ${w.count(o.promises.reportDays, "day")} and we look into it.` },
    ],
  };
}

/** 5.6 */
export function stillWaiting(
  o: OrderInMail,
  d: { readonly readyOn: string; readonly shipCents: number | null },
): Mail {
  const until = o.holdUntil ? w.day(o.holdUntil, o.today) : "";
  return {
    subject: `Your coffee is waiting until ${until}`,
    blocks: [
      { title: `Your coffee is still at ${shopShort(o)}.` },
      {
        text: `It has been ready since ${w.day(d.readyOn, o.today)}. ${shopShort(o)} holds it until ${until}, then the order closes without a refund.`,
      },
      directionsTo(o),
      ...(d.shipCents === null
        ? []
        : [
            {
              button: `Ship it to me instead · ${w.usd(d.shipCents)}`,
              to: `${o.url}/ship`,
              quiet: true,
            } as const,
          ]),
    ],
  };
}

/** 5.36 */
export function lastDay(
  o: OrderInMail,
  d: { readonly readyOn: string; readonly closes: string; readonly shipCents: number | null },
): Mail {
  return {
    subject: `Today is the last day for your ${names(o)}`,
    blocks: [
      { title: "Today is the last day." },
      {
        text: `${shopShort(o)} has held your coffee since ${w.day(o.today, o.today)}. After ${d.closes} today the order closes without a refund. The bag then waits ${w.numberWord(KEEP_AFTER_HOLD_DAYS)} more days: come by, or have it shipped once.`,
      },
      directionsTo(o),
      ...(d.shipCents === null
        ? []
        : [{ button: `Ship it to me, ${w.usd(d.shipCents)}`, to: `${o.url}/ship`, quiet: true } as const]),
    ],
  };
}

/** 5.7 */
export function shipped(
  o: OrderInMail,
  d: {
    readonly at: string;
    readonly trackingUrl: string | null;
    /** The day that the mail names. null: it names none, and those that we had promised stand. */
    readonly on: string | null;
    /** `on` is later than we had promised. */
    readonly late: {
      readonly was: string;
      readonly chooseFrom: string;
      readonly leftLate: boolean;
    } | null;
  },
): Mail {
  const { arrives } = o;
  const { late } = d;
  const title = d.on
    ? `Arrives ${w.day(d.on, o.today)}.`
    : arrives
      ? arrives.from === arrives.until
        ? `Arrives ${w.day(arrives.from, o.today)}.`
        : `Arrives ${w.day(arrives.from, o.today)} or ${w.day(arrives.until, o.today)}.`
      : "On its way.";
  const roasted = o.roastedOn
    ? o.roastedOn === o.today
      ? "roasted it today"
      : `roasted it on ${w.day(o.roastedOn, o.today)}`
    : "packed it";
  return {
    subject: `Your ${names(o)} ${isAre(o)} on ${isMany(o) ? "their" : "its"} way`,
    blocks: [
      ...picture(o),
      { title },
      // USPS scans it late in the evening, and the letter comes in the morning.
      { text: `${o.shop} ${roasted} and ${w.gaveToMail(d.at, o.timeZone, o.today)}.` },
      ...(late
        ? [
            {
              text: `${late.leftLate ? "That was later than planned" : "USPS needs longer than planned"}: we had said ${w.day(late.was, o.today)}. Sorry! ${w.lateThen(
                {
                  now: d.on,
                  asks: late.chooseFrom,
                  today: o.today,
                  bags: w.bagsIn(o.bags),
                  url: o.url,
                },
              )}`,
            },
          ]
        : []),
      { button: "Track the package", to: o.url },
    ],
  };
}

/** 5.46 */
export function delivered(
  o: OrderInMail,
  d: {
    readonly at: string;
    readonly note: string | null;
    readonly missingUrl: string;
    /** Coffees of it that nobody should drink: their roast was stopped while the box was on its way. */
    readonly unsafe?: readonly string[];
    /** All of it is from a roast that was not right. */
    readonly notRight?: boolean;
  },
): Mail {
  const on = w.dayAt(d.at, o.timeZone);
  // At night nobody gets a letter. The next morning "at 9:02 pm" would not be true yet.
  const when = `Delivered ${on === o.today ? "" : `on ${w.day(on, o.today)} `}at ${w.time(d.at, o.timeZone)}.`;
  const bad = d.unsafe ?? [];
  if (bad.length > 0) {
    const them = w.list(bad.map(w.shortCoffee));
    const fine = o.bags.filter((b) => !bad.includes(b.name)).map((b) => w.shortCoffee(b.name));
    const isOne = o.bags.filter((b) => bad.includes(b.name)).reduce((n, b) => n + b.quantity, 0) === 1;
    return {
      subject: o.gift
        ? `Please tell ${o.gift.to} not to drink it`
        : `Please do not drink your ${w.list(bad)}`,
      blocks: [
        { title: o.gift ? `Please tell ${o.gift.to} not to drink it.` : "Please do not drink it." },
        {
          // The first letter about it can still be on its way: a person writes it, after a call to the shop.
          text: `${when} Something went wrong with the ${them} in this box. ${o.gift ? `${isOne ? "The bag has" : "The bags have"} to be closed and thrown away.` : `Close ${isOne ? "it" : "them"} and throw ${isOne ? "it" : "them"} away. You do not have to bring ${isOne ? "it" : "them"} back.`}${fine.length > 0 ? ` The ${w.list(fine)} in the same box ${fine.length > 1 ? "are" : "is"} fine.` : ""}`,
        },
        { button: "See what happened", to: o.url },
      ],
    };
  }
  const wait = o.best ? Math.round((Date.parse(o.best.from) - Date.parse(on)) / 86_400_000) : 0;
  return {
    subject: o.gift ? `${o.gift.to} has your gift` : `Your ${names(o)} ${isAre(o)} at your door`,
    blocks: [
      ...picture(o),
      { title: when },
      {
        text: `${d.note ? `${w.sentence(d.note)}. ` : ""}${
          d.notRight
            ? `It is the one that did not turn out right. It is safe to drink, so ${o.gift ? `${o.gift.to} can keep it` : "keep it, or give it away"}.`
            : o.best && wait > 0
              ? `It tastes best from ${w.monthDay(o.best.from)}, so give it ${wait === 1 ? "a day" : `${w.numberWord(wait)} days`}.`
              : "It is ready to brew."
        }`,
      },
      { button: o.gift ? `${o.gift.to} does not have it` : "It is not here", to: d.missingUrl, quiet: true },
    ],
  };
}

/** 5.47. With `choose` it is so late that it counts as lost, and they decide. */
export function boxLate(
  o: OrderInMail,
  d: {
    readonly on: string | null;
    readonly chooseFrom: string;
    readonly choose: boolean;
    /** The mail was bringing it back to the shop, and has lost it on the way. */
    readonly goesBack: boolean;
    readonly leftLate: boolean;
  },
): Mail {
  /** Behind the last day that we had promised. They are asked more than once, so it is not always the same number. */
  const behind = (day: string): number => (o.arrives ? Math.max(1, w.daysBetween(o.arrives.until, day)) : 1);
  if (d.choose) {
    return {
      subject: `Your ${names(o)} ${isAre(o)} ${w.daysLong(behind(o.today))} late`,
      blocks: [
        { title: "You do not have to wait any longer." },
        {
          text: `${
            d.goesBack
              ? `USPS was bringing your box back to ${shopShort(o)}, and it is not there. We count it as lost.`
              : d.on
                ? `Your box is on its way, and it should be there on ${w.day(d.on, o.today)}.`
                : "USPS has not brought your box yet. We are looking for it."
          } You choose: your money back, ${w.newBags(w.bagsIn(o.bags))}, or a few more days.${d.goesBack ? "" : " If the box still turns up, it is yours."}`,
        },
        { button: "Choose", to: o.url },
      ],
    };
  }
  const comes = d.on ? w.onDay(d.on, o.today) : null;
  return {
    subject: `Your ${names(o)} ${isAre(o)} ${w.daysLong(behind(d.on ?? o.today))} late`,
    blocks: [
      {
        title: comes
          ? `It comes ${comes === "today" ? comes : `on ${comes}`} now.`
          : "It takes a little longer.",
      },
      {
        text: `${w.whyLate({ leftLate: d.leftLate, was: o.arrives?.until ?? o.today, today: o.today, shop: o.shop })}. The coffee is fine, it rests for a week after roasting anyway. ${w.lateThen(
          {
            now: d.on,
            asks: d.chooseFrom,
            today: o.today,
            bags: o.bags.reduce((n, b) => n + b.quantity, 0),
            url: o.url,
          },
        )}`,
      },
      { button: "See where it is", to: o.url },
    ],
  };
}

/** 5.48 */
export function boxBack(
  o: OrderInMail,
  d: {
    readonly note: string | null;
    readonly theirMistake: boolean;
    readonly answerBy: string;
    /** false: the shop has no counter, so nothing can wait there. */
    readonly mayPickUp: boolean;
    /** false: it does not mail anything anymore. */
    readonly maySend: boolean;
    /** The mail had not told us that it goes back. It is at the shop already. */
    readonly isThere: boolean;
  },
): Mail {
  const until = w.day(w.dayAt(d.answerBy, o.timeZone), o.today);
  const silent = d.mayPickUp
    ? `it waits for you ${d.theirMistake ? "at the shop" : "there"} for ${w.count(o.promises.holdDays, "day")}`
    : d.theirMistake
      ? "your money goes back by itself"
      : "you get the money for the coffee back, without the postage";
  const missing = o.gift
    ? `Ask ${o.gift.to} what is missing. Then give us the whole address and`
    : "Maybe the apartment number is missing. Fix the address and";
  return {
    subject: o.gift
      ? `USPS could not deliver your gift for ${o.gift.to}`
      : "USPS could not deliver your coffee",
    blocks: [
      { title: d.isThere ? `Your box is back at ${shopShort(o)}.` : "Your box is going back." },
      {
        text: d.theirMistake
          ? `USPS ${d.isThere ? "has sent" : "is sending"} it back to ${shopShort(o)}, and the address was not the reason. ${
              d.maySend
                ? "We send it again for free, or you get your money back."
                : "Pick it up there, or you get your money back."
            } If we do not hear from you by ${until}, ${silent}.`
          : `USPS says: ${w.sentence(d.note ?? "the address is not complete")}. ${
              d.maySend
                ? `${missing} we send it again${d.mayPickUp ? ", or pick it up for free" : ""}.`
                : "You can pick it up for free."
            } If we do not hear from you by ${until}, ${silent}.`,
      },
      { button: "Choose", to: o.url },
    ],
  };
}

/** 5.8. Why it goes back stands in `why`, one sentence. */
export function refund(
  o: OrderInMail,
  d: {
    readonly amountCents: number;
    readonly card: string | null;
    readonly why: string;
    readonly on: string;
    /** The card is closed: we pay it another way. */
    readonly cameBack?: boolean;
    /** And one of us has done that: "Check 1042, mailed today". */
    readonly otherWay?: string;
    /** Points the coffee was paid with. */
    readonly points?: number;
  },
): Mail {
  const amount = w.usd(d.amountCents + 1);
  const points = d.points ?? 0;
  if (d.otherWay) {
    return {
      subject: `We paid your ${amount} another way`,
      blocks: [
        { title: `${amount} is on its way.` },
        {
          text: `The bank of ${d.card ?? "your card"} had sent it back to us, so we paid it another way.`,
        },
        {
          facts: [
            ["Order", o.number],
            ["How", d.otherWay],
            ["Date", w.dayWithYear(d.on)],
          ],
        },
        { button: "See the order", to: o.url, quiet: true },
      ],
    };
  }
  if (d.cameBack) {
    return {
      subject: `Your ${amount} did not reach the card`,
      blocks: [
        { title: `${amount} is still yours.` },
        {
          text: `We sent it to ${d.card ?? "your card"}, and the bank sent it back. The card may be closed. Answer this email and tell us how you want it: a check, or another card. We write to you today.`,
        },
      ],
    };
  }
  return {
    subject: `We refunded ${amount}`,
    blocks: [
      { title: `${amount} is on its way back.` },
      { text: `${d.why} The money goes to ${d.card ?? "your card"} in ${w.BANK_TAKES}.` },
      {
        facts: [
          ["Order", o.number],
          ["Refunded", amount],
          ...(points > 0 ? [["Points, back already", w.points(points)] as const] : []),
          ["Date", w.dayWithYear(d.on)],
        ],
      },
    ],
  };
}

/** 5.16 */
export function orderCancelled(
  o: OrderInMail,
  d: {
    readonly amountCents: number;
    readonly card: string | null;
    readonly others: readonly string[];
    readonly ordersUrl: string;
    /** Points the coffee was paid with. */
    readonly points: number;
  },
): Mail {
  const points = d.points > 0 ? ` The ${w.points(d.points)} you used are back already.` : "";
  const rest = d.others.length > 0 ? ` ${w.notAffected(d.others, o.shop)}` : "";
  return {
    subject: `Your ${shopShort(o)} order is cancelled`,
    blocks: [
      { title: d.amountCents > 0 ? "Cancelled, and refunded." : "Cancelled." },
      {
        text: `${d.amountCents > 0 ? `${w.usd(d.amountCents)} goes back to ${d.card ?? "your card"} in ${w.BANK_TAKES}.` : "Nothing was paid for it."}${points}${rest}`,
      },
      { button: "See my orders", to: d.ordersUrl, quiet: true },
    ],
  };
}

/** 5.17 */
export function cannotMake(
  o: OrderInMail,
  d: {
    readonly shopSays: string;
    readonly nextRoast: string | null;
    readonly swap: string | null;
    readonly answerBy: string;
    /** The rest of the order comes as planned. Then `o` holds only the bags that do not. */
    readonly isPart: boolean;
    /** It was made, and is not there anymore. */
    readonly isGone: boolean;
  },
): Mail {
  const isOne = w.eachCoffee(o.bags).length === 1;
  const it = isOne ? "it" : "them";
  const ways = [
    ...(d.nextRoast ? [`wait for ${w.day(d.nextRoast, o.today)}`] : []),
    ...(d.swap ? [`swap ${it} for ${d.swap}`] : []),
    d.isPart ? `take the money for ${it}` : "take a full refund",
  ];
  // The green coffee is late, and the shop says so days before.
  const missed = d.isGone
    ? `${isOne ? "is" : "are"} not there anymore`
    : `${o.roastOn !== null && o.roastOn > o.today ? "will miss" : "missed"} the roast`;
  return {
    subject: `Your ${names(o)} ${missed}`,
    blocks: [
      ...picture(o),
      { title: `${isOne ? "It" : "They"} ${missed}.${ways.length > 1 ? " Pick what works." : ""}` },
      {
        text: `${d.shopSays ? `${d.shopSays} ` : ""}${w.sentence(w.list(ways, "or"))}. If you do nothing, we ${d.isPart ? `give you the money for ${it} back` : "refund you"} ${w.atMoment(d.answerBy, o.timeZone, o.today)}.${d.isPart ? " The rest of your order comes as planned." : ""}`,
      },
      { button: "Choose", to: o.url },
    ],
  };
}

/** 5.38. The second time nobody is silent: without a yes the money goes back. */
export function roastMoved(
  o: OrderInMail,
  d: {
    readonly from: string;
    readonly shopSays: string;
    readonly answerBy: string;
    readonly second: boolean;
    /** The bags that this roast makes. The others wait for them. */
    readonly moved: readonly BagInMail[];
  },
): Mail {
  const to = o.roastOn ?? o.today;
  const daysLater = Math.round((Date.parse(to) - Date.parse(d.from)) / 86_400_000);
  const moved = d.moved.length > 0 ? d.moved : o.bags;
  const until = w.deadline(d.answerBy, o.timeZone, o.today);
  return {
    subject: d.second
      ? `Say yes by ${until}, or your money goes back`
      : `Your coffee roasts ${w.nearDay(to, o.today)} instead`,
    blocks: [
      {
        title: d.second
          ? "It moved again. Is that still fine?"
          : daysLater > 0
            ? `It moved ${daysLater === 1 ? "one day" : `${w.numberWord(daysLater)} days`}.`
            : "It roasts earlier.",
      },
      {
        text: `${d.shopSays} ${w.roastsNow({
          moved: o.gift ? [names(o)] : moved.map((b) => b.name),
          isAll: moved.length === o.bags.length,
          on: to,
          today: o.today,
          timeZone: o.timeZone,
          ready: o.get === "pickup" ? o.pickupFrom : null,
          arrives: o.get === "shipping" ? o.arrives : null,
        })} If that does not work, take a full refund.`,
      },
      { button: "That is fine", to: `${o.url}?answer=new_day` },
      { button: "Refund me", to: `${o.url}?answer=refund`, quiet: true },
      {
        small: d.second
          ? `This is the second time, so we need your yes. Without it your money goes back by itself ${w.atMoment(d.answerBy, o.timeZone, o.today)}.`
          : `If we hear nothing, ${w.nearDay(to, o.today)} it is. Should the day move a second time, we need your yes. Without it your money goes back by itself.`,
      },
    ],
  };
}

/** Looks like 5.38: the shop is a day late and did not answer us, or did not keep the new hour that it had said (`newTime`). */
export function notReady(
  o: OrderInMail,
  d: {
    readonly answerBy: string;
    readonly second: boolean;
    readonly newTime: boolean;
    /** Somebody has pressed "All roasted", and nothing after that. */
    readonly isRoasted: boolean;
    /** The mail had brought its box back to the shop. */
    readonly cameBack: boolean;
  },
): Mail {
  const ships = o.get === "shipping";
  return {
    subject: `Your ${shopShort(o)} order is late. You choose`,
    blocks: [
      { title: ships ? "It has not left yet." : "It is still not ready." },
      {
        text: `${
          d.newTime && o.pickupFrom && !ships
            ? `${o.shop} said that it would be ready by ${w.deadline(o.pickupFrom, o.timeZone, o.today)}, and it is not.`
            : d.cameBack
              ? `Your box went back to ${o.shop}, and they did not say that it is on the shelf.`
              : d.isRoasted && o.roastedOn
                ? `${o.shop} roasted it on ${w.day(o.roastedOn, o.today)}, and ${ships ? "USPS has not seen your box" : "did not say when it is on the shelf"}.`
                : `We asked ${o.shop} twice and heard nothing.`
        } Sorry! You can wait a little longer, or take all your money back now.`,
      },
      { button: "I wait", to: `${o.url}?answer=wait` },
      { button: "Refund me", to: `${o.url}?answer=refund`, quiet: true },
      {
        small: d.second
          ? `Without an answer your money goes back by itself ${w.atMoment(d.answerBy, o.timeZone, o.today)}.`
          : `If we hear nothing, we ask you once more in ${w.daysLong(TWICE_AFTER_DAYS)}.`,
      },
    ],
  };
}

/** 5.45. `what` says what is different: the grind, the name, or how it gets to them. */
export function orderChanged(
  o: OrderInMail,
  d: {
    readonly what: readonly string[];
    readonly postageCents: number | null;
    /** A box became a pickup, and this goes back to the card. */
    readonly backCents?: number;
  },
): Mail {
  const to = o.get === "pickup" ? "Pick up" : "Arrives";
  const day =
    o.get === "pickup"
      ? o.pickupFrom
        ? `From ${w.dayAndTime(o.pickupFrom, o.timeZone, o.today)}`
        : "Now"
      : o.arrives
        ? w.days(o.arrives.from, o.arrives.until)
        : "Soon";
  const ships = d.what.includes("ship");
  /** The mail brought it back, and it goes out once more. */
  const resent = d.what.includes("again") || d.what.includes("later");
  /** The box is still on its way back to the shop. */
  const later = d.what.includes("later");
  const again = d.what.includes("next_roast") || d.what.includes("swap");
  /** The friend has said where a gift goes. The street stays between them and the box. */
  const friend = d.what.includes("gift") ? (o.gift?.to ?? "Your friend") : null;
  return {
    subject: friend
      ? `${friend} said where your gift goes`
      : resent
        ? `Your ${shopShort(o)} box goes out again`
        : ships
          ? `Your ${shopShort(o)} order comes by mail`
          : d.what.includes("pickup")
            ? `Your ${shopShort(o)} order is a pickup now`
            : `Your ${shopShort(o)} order is changed`,
    blocks: [
      {
        title: friend
          ? `${friend} has answered.`
          : resent
            ? "It goes out again."
            : ships
              ? "It comes to you."
              : again
                ? "The next roast has it."
                : "Changed.",
      },
      {
        facts: [
          [
            "Coffee",
            w
              .eachCoffee(o.bags)
              .map((b) => b.name)
              .join("\n"),
          ],
          ["Grind", w.sentence([...new Set(o.bags.map((b) => w.grind(b.grind)))].join(", "))],
          ...((again || friend) && o.roastOn ? ([["Roasts", w.day(o.roastOn, o.today)]] as const) : []),
          ...(o.get === "pickup" ? ([["Name", o.name]] as const) : []),
          ...(later
            ? ([["Leaves", "The day the box is back at the shop"]] as const)
            : ([[to, day]] as const)),
          ...(d.postageCents === null ? [] : ([["Postage", w.usd(d.postageCents)]] as const)),
          ...(d.backCents ? ([["Postage", `${w.usd(d.backCents)} goes back to your card`]] as const) : []),
        ],
      },
      ...(o.changeUntil && Date.parse(o.changeUntil) > Date.parse(`${o.today}T00:00:00Z`) && !ships && !friend
        ? [{ text: `You can change it again until ${w.deadline(o.changeUntil, o.timeZone, o.today)}.` }]
        : []),
      { button: "See the order", to: o.url, quiet: true },
    ],
  };
}

/** 5.37. To the friend: the place, the hours and the code. Nothing about the money. */
/** The shop needs longer, and has said until when (App C.9). */
export function newTime(
  o: OrderInMail,
  d: { readonly was: string | null; readonly hasFriend: boolean },
): Mail {
  const at = o.pickupFrom ? w.dayAndTime(o.pickupFrom, o.timeZone, o.today) : "a little later";
  const isSameDay =
    d.was !== null &&
    o.pickupFrom !== null &&
    w.dayAt(d.was, o.timeZone) === w.dayAt(o.pickupFrom, o.timeZone);
  // "Thu, Apr 22, 10:00 am, not at 10:00 am" would say nothing about the day.
  const was = !d.was
    ? ""
    : `, not ${isSameDay ? `at ${w.time(d.was, o.timeZone)}` : `on ${w.dayAndTime(d.was, o.timeZone, o.today)}`}`;
  return {
    subject: `Your ${shopShort(o)} order is ready later: ${at}`,
    blocks: [
      { title: "It takes a little longer." },
      {
        text: `${o.shop} needs more time for your coffee. It is ready on **${at}**${was}. Sorry about that!`,
      },
      ...(d.hasFriend ? [{ text: "The page of your friend says it, too." }] : []),
      { facts: [["Open", w.doorLines(o, o.today).join("\n")]] },
      { button: "See your order", to: o.url },
      { small: "If this time is not kept either, you choose what happens: wait, or your money back." },
    ],
  };
}

/** One day is not like the others: the shop closes earlier, opens later, or stays closed (App C.10). */
export function otherHours(
  o: OrderInMail,
  d: w.DoorOfDay & {
    readonly note: string | null;
    /** null: it is on the shelf already. */
    readonly readyFrom: string | null;
    readonly hasFriend: boolean;
  },
): Mail {
  // Not on the shelf yet, and nobody can come while the door is closed. So it may have another hour now.
  const day = d.readyFrom && w.dayAt(d.readyFrom, o.timeZone);
  const ready =
    d.readyFrom && day
      ? `Your coffee is ready **${day === o.today ? "today" : `on ${w.longDay(day)}`}, from ${w.time(d.readyFrom, o.timeZone)}**.`
      : null;
  const says = w.doorSays(d, o.today);
  return {
    subject: `${shopShort(o)} ${says}`,
    blocks: [
      { title: `${o.shop} ${says}.` },
      ...(d.note ? [{ text: `“${d.note}”` }] : []),
      {
        text:
          ready !== null
            ? `${ready} You need not do anything.`
            : w.isShut(d)
              ? `Your bag waits longer${o.holdUntil ? `: until ${w.longDay(o.holdUntil)}` : ""}. You need not do anything.`
              : "Your bag is there.",
      },
      ...(d.hasFriend ? [{ text: "The page of your friend says it, too." }] : []),
      { facts: [["Open", w.doorLines(o, o.today).join("\n")]] },
      { button: "See your order", to: o.url },
    ],
  };
}

/** Bags wait there, or will, and the shop is somewhere else now. */
export function shopMoved(
  o: OrderInMail,
  d: {
    readonly directionsUrl: string;
    readonly hasFriend: boolean;
    /** null: it is on the shelf already. */
    readonly readyFrom: string | null;
  },
): Mail {
  const one = w.bagsIn(o.bags) === 1;
  return {
    subject: `${shopShort(o)} has moved`,
    blocks: [
      { title: `${o.shop} has moved.` },
      {
        text: d.readyFrom
          ? `You pick up your ${one ? "bag" : "bags"} at the new address.`
          : `Your ${one ? "bag waits" : "bags wait"} for you at the new address.`,
      },
      ...(d.hasFriend ? [{ text: "The page of your friend says it, too." }] : []),
      {
        facts: [
          ["Where", [o.address, o.neighborhood].filter(Boolean).join(", ")],
          ["Open", w.doorLines(o, o.today).join("\n")],
          ...(d.readyFrom ? ([["Ready", w.dayAndTime(d.readyFrom, o.timeZone, o.today)]] as const) : []),
          ...(o.holdUntil ? ([["Held until", w.day(o.holdUntil, o.today)]] as const) : []),
        ],
      },
      { button: "Directions", to: d.directionsUrl },
    ],
  };
}

export function friendPicksUp(o: OrderInMail, pageUrl: string | null = null): Mail {
  const from = w.firstName(o.name);
  const bags = o.bags.reduce((n, b) => n + b.quantity, 0);
  const until = o.holdUntil
    ? ` until ${w.day(o.holdUntil, o.today)}`
    : o.pickupFrom
      ? ` from ${w.dayAndTime(o.pickupFrom, o.timeZone, o.today)}`
      : "";
  return {
    subject: `${from} asked you to pick up some coffee`,
    blocks: [
      { title: `A small favor from ${from}.` },
      {
        text: `Pick up ${bags === 1 ? "one bag" : `${w.numberWord(bags)} bags`} at ${o.shop}, ${o.address}${until}. Say the name ${o.name} or show this code. It is paid.`,
      },
      { code: o.code },
      { facts: [["Open", w.doorLines(o, o.today).join("\n")]] },
      // The page says it when something changes, and it has "I am here".
      ...(pageUrl ? [{ button: "Open the page for the pickup", to: pageUrl }] : []),
      directionsTo(o),
    ],
  };
}

/** 5.30. One button for each payment. */
export function notPaid(d: { readonly cents: number; readonly bagUrl: string }): Mail {
  return {
    subject: "Your order did not go through",
    blocks: [
      { title: "Nothing was charged." },
      {
        text: `You pressed “Pay”, and your bank said no to ${w.usd(d.cents)}. So there is no order, and nobody roasts anything for you yet. Your bag is still there, on the phone or computer where you filled it.`,
      },
      { button: "Back to your bag", to: d.bagUrl },
    ],
  };
}

export function findOrder(d: {
  readonly payments: readonly {
    readonly number: string;
    readonly shops: readonly string[];
    readonly url: string;
  }[];
}): Mail {
  const one = d.payments.length === 1 ? d.payments[0] : undefined;
  return {
    subject: one ? "Your Eight Blocks order" : "Your Eight Blocks orders",
    blocks: [
      { title: one ? "Here is your order." : "Here are your orders." },
      {
        text: one
          ? `You asked for a link to order ${one.number}. It works for ${FIND_LINK_HOURS} hours.`
          : `You asked for links to your orders. They work for ${FIND_LINK_HOURS} hours.`,
      },
      ...d.payments.map((p, i) => ({
        button: one ? "Open my order" : `${p.number}, ${w.list(p.shops.map(w.shortShop))}`,
        to: p.url,
        quiet: i > 0,
      })),
    ],
  };
}

/** 5.11. Once for each coffee, a week after they first have it. */
export function buyItAgain(
  o: OrderInMail,
  d: {
    readonly coffee: string;
    readonly photo: string | null;
    readonly yesUrl: string;
    readonly noUrl: string;
    readonly again: { readonly cents: number; readonly url: string } | null;
  },
): Mail {
  return {
    subject: `One question about your ${d.coffee}`,
    blocks: [
      ...(d.photo ? [{ photo: d.photo, alt: `Bag of ${d.coffee}` }] : []),
      { title: "Would you buy it again?" },
      {
        buttons: [
          { label: "Yes", to: d.yesUrl },
          { label: "Not really", to: d.noUrl },
        ],
      },
      ...(d.again ? [{ button: `Reorder · ${w.price(d.again.cents)}`, to: d.again.url }] : []),
    ],
    why: `We ask once for each coffee, ${w.span(ASK_AFTER_DAYS)} after you first have it.`,
    foot: `From your order ${o.number} at ${o.shop}.`,
  };
}
