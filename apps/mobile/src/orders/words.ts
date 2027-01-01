import type { Order } from "@eightblocks/contracts";
import * as w from "@eightblocks/words";

// Small words about an order that several pages of the app say. The top of its page is in star.ts, and a line of the list in brief.ts.

export const zoneOf = (o: Order): string => o.shop.timeZone;
/** "Blue Door Roasters, EB-1042" */
export const nameOf = (o: Pick<Order, "shop" | "number">): string => `${o.shop.name}, ${o.number}`;

/** "Guji Hambela", "2 Pink Bourbon", "Guji Hambela and Rwanda Nyamasheke" */
export const coffeesOf = (
  coffees: readonly { readonly name: string; readonly quantity: number }[],
): string => {
  const all = w.eachCoffee(coffees);
  const [first] = all;
  if (all.length === 1 && first)
    return first.quantity > 1 ? `${first.quantity} ${w.shortCoffee(first.name)}` : w.shortCoffee(first.name);
  return w.list(all.map((c) => w.shortCoffee(c.name)));
};
/** "Your Guji Hambela". Not only its first word: that works for Guji, and not for Pink Bourbon. */
export const theCoffee = (o: Pick<Order, "items">): string => {
  const [first, another] = w.eachCoffee(o.items);
  return first && !another ? w.shortCoffee(first.name) : "coffee";
};

/** At the counter: whoever stands there must not ring it up a second time. */
export const paidLine = (o: Pick<Order, "isTest" | "number">): string =>
  o.isTest ? `A test order. ${o.number}` : `Paid. ${o.number}`;

/** "At the end of the bar." and what comes after it: the words of the shop for whoever picks up (Web 8.7). */
export function whereToStand(
  o: Pick<Order, "shop">,
): { readonly title: string; readonly text: string } | null {
  const note = o.shop.pickupNote?.trim();
  if (!note) return null;
  const [title = note] = /^.+?[.!?](?=\s)/s.exec(note) ?? [];
  return { title, text: note.slice(title.length).trim() };
}

/** "today", "tomorrow", "Tuesday" */
export const dayInWords = (day: string, today: string): string => {
  const said = w.when(day, today);
  return said === "today" || said === "tomorrow" ? said : w.weekdayName(day);
};

/** What goes home with them. A bag of a stopped roast stays in the shop. */
export const bagsThere = (o: Pick<Order, "items">): Order["items"] => o.items.filter((i) => !i.stopped);
/** The color and the bag of an order are those of its first coffee, or of the first one that they still get. */
export const lookOf = (o: Pick<Order, "items">): Order["items"][number]["look"] =>
  (bagsThere(o)[0] ?? o.items[0])?.look ?? { color: "straw", bag: null };

/** What happened, what comes next. */
export const stepsOf = (o: Order): readonly w.OrderStep[] => w.orderSteps(o, "You get a notice");

/** "Apple Pay or a card". `wallet`: what this phone has, if somebody has set it up. */
export const waysToPay = (wallet: string | null): string => (wallet ? `${wallet} or a card` : "A card");

/** A name below each other, as it is called out: "Dana", "Kim". A short word stands beside another one where that makes no line longer. */
export function linesOfName(name: string): readonly string[] {
  const parts = name.trim().split(/\s+|(?<=-)/);
  const longest = Math.max(3, ...parts.map((p) => p.length));
  const lines: string[] = [];
  for (const part of parts) {
    const last = lines.at(-1);
    const both = last === undefined ? "" : `${last}${last.endsWith("-") ? "" : " "}${part}`;
    if (last !== undefined && both.length <= longest) lines[lines.length - 1] = both;
    else lines.push(part);
  }
  return lines;
}
