import * as w from "@hereabouts/words";
import type { CoffeeInMail, Mail, MoneyInMail } from "./render";

// Emails about one order (Web 5.2 to 5.8 and their neighbors). `docs/JOBS_AND_MESSAGES.md`, part 3, says when
// each of them goes out.

export interface BagInMail {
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
  readonly arrives: { readonly from: string; readonly until: string } | null;
  readonly changeUntil: string | null;
  readonly holdUntil: string | null;
  readonly name: string;
  readonly code: string;
  readonly url: string;
}

/** "12 oz, whole bean", "12 oz × 2, drip" */
export const bagLine = (b: Pick<BagInMail, "size" | "grind" | "quantity">): string =>
  `${b.size}${b.quantity > 1 ? ` × ${b.quantity}` : ""}, ${w.grind(b.grind)}`;

const coffees = (o: OrderInMail): CoffeeInMail[] =>
  o.bags.map((b) => ({ name: b.name, detail: bagLine(b), price: w.usd(b.cents), photo: b.photo }));

/** The first name of a place in a sentence: "Blue Door" for Blue Door Roasters. */
export const shortShop = (name: string): string =>
  name
    .replace(/\s+(Coffee\s+)?(Roasters|Roastery|Roasting|Coffee|Coffees|Co\.?|Company|Works)$/i, "")
    .trim() || name;

/** What happens next with this order, in one or two sentences. */
export function nextSteps(o: OrderInMail): string {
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
        `the ${shortShop(o.shop)} order until ${w.deadline(o.changeUntil as string, o.timeZone, o.today)}`,
    );
  return {
    subject: `${roasts ? "Your coffee is in the next roast" : "Your coffee is on the shelf"} (${d.number})`,
    blocks: [
      { title: d.firstName ? `Thanks, ${d.firstName}.` : "Thank you." },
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
export function ready(o: OrderInMail, directionsUrl: string, why?: "longer" | "wrong_tap"): Mail {
  return {
    subject: `Your coffee is ready at ${o.shop}`,
    blocks: [
      { title: "Ready when you are." },
      ...(why === "wrong_tap" ? [{ text: "That was a wrong tap: your bag is still on the shelf." }] : []),
      { text: `Say your name at the counter: **${o.name}**.` },
      {
        facts: [
          ["Where", [o.address, o.neighborhood].filter(Boolean).join(", ")],
          ["Open", w.openingHours(o.hours).join("\n")],
          ...(o.holdUntil ? ([["Held until", w.day(o.holdUntil, o.today)]] as const) : []),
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
    readonly receivesCents: number;
    readonly todayUrl: string;
    readonly settingsUrl: string;
    readonly why?: "shipped_after_all" | "new_bag";
  },
): Mail {
  const bags = o.bags.reduce((n, b) => n + b.quantity, 0);
  const who = w.shortName(o.name);
  const title =
    d.why === "shipped_after_all"
      ? `${who} would like it shipped after all.`
      : d.why === "new_bag"
        ? "New bag, we pay you its price."
        : `${who} ordered ${w.count(bags, "bag")}.`;
  return {
    subject:
      d.why === "shipped_after_all"
        ? `One pickup becomes a box (${o.number})`
        : o.roastOn
          ? `New order for ${w.weekdayName(o.roastOn)}’s roast`
          : "New order from your shelf",
    blocks: [
      { title },
      {
        facts: [
          ["Coffee", o.bags.map((b) => `${b.name}, ${bagLine(b)}`).join("\n")],
          o.roastOn
            ? ["Roast", w.day(o.roastOn, o.today)]
            : ["Roasted", w.day(o.roastedOn ?? o.today, o.today)],
          o.get === "pickup"
            ? ["Pickup", o.pickupFrom ? `From ${w.day(w.dayAt(o.pickupFrom, o.timeZone), o.today)}` : "Today"]
            : ["Ship to", o.address],
          ["You receive", w.usd(d.receivesCents)],
        ],
      },
      { button: "Open today", to: d.todayUrl },
    ],
    foot: `Prefer one email a day? [Change it](${d.settingsUrl})`,
  };
}
