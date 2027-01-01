import { count, dateName, day, firstName, list, monthDay, shortCoffee, sizeTimes } from "./base";
import { bagsIn, NEW_BAG_FOR_THEM, newBags, WHY_NOBODYS } from "./orders";

// What a shop reads about one of its orders, on the website and in its app. The customer reads other words about the same thing (orders.ts).

/** What we asked the customer. */
const ASKED = {
  moved: "They may take the money instead of the new day",
  cannot_make: "They pick the next roast, another coffee, or the money",
  returned: "They say whether it goes out again, or waits for them at your counter",
  shop_closed: "They stood before a closed door. They pick another day, a box, or the money",
  not_ready: "They wait, or take the money back",
  late: "The box is late. They wait, or pick a new bag or the money",
} as const;
/** A box that comes back to a shop where nobody can pick anything up. */
const RETURNED_TO_NO_COUNTER = "They say whether it goes out again, or take the money back";
/** What happens if they say nothing. When a shop is late for the second time it is the money (`whenSilent` in packages/core). */
const SILENT: Readonly<Record<string, string>> = {
  new_day: "the new day counts",
  refund: "the money goes back",
  pick_up: "it waits on your shelf",
  wait: "they wait for it",
};
export interface AskedThem {
  readonly kind: keyof typeof ASKED;
  readonly withoutAnswer: string;
}
export const askedThem = (a: AskedThem): string =>
  a.kind === "returned" && a.withoutAnswer !== "pick_up" ? RETURNED_TO_NO_COUNTER : ASKED[a.kind];
/** "Without an answer the new day counts" */
export const ifSilent = (a: Pick<AskedThem, "withoutAnswer">): string =>
  `Without an answer ${SILENT[a.withoutAnswer] ?? "nothing changes"}`;

interface OfOrder {
  readonly name: string;
  readonly quantity: number;
  /** Its roast was stopped, so this bag must not leave the shop. */
  readonly stopped: boolean;
}
/** Every bag of it is from a stopped roast. */
export const isAllStopped = (items: readonly OfOrder[]): boolean =>
  items.length > 0 && items.every((i) => i.stopped);
/** "The Guji Hambela stays here", if the others may go. null: nothing was stopped, or all of it was. */
export function staysHere(items: readonly OfOrder[]): string | null {
  const stopped = items.filter((i) => i.stopped);
  if (stopped.length === 0 || isAllStopped(items)) return null;
  const bags = stopped.reduce((n, i) => n + i.quantity, 0);
  const names = [...new Set(stopped.map((i) => shortCoffee(i.name)))];
  return `The ${bags > names.length ? `${bags} bags of ` : ""}${list(names)} ${bags === 1 ? "stays" : "stay"} here`;
}
/** Why, beside that line. */
export const whyItStays = (items: readonly OfOrder[]): string =>
  `${items.reduce((n, i) => n + (i.stopped ? i.quantity : 0), 0) === 1 ? "Its" : "Their"} roast was stopped`;
/** "House Espresso, 12 oz × 2; Guji, 12 oz" */
export const bagsOnList = (
  items: readonly { readonly name: string; readonly size: string; readonly quantity: number }[],
): string => items.map((i) => `${i.name}, ${sizeTimes(i)}`).join("; ");
/** "Nyamasheke, 12 oz, whole bean": what goes out of the shop. If all of it was stopped, all of it. */
export const thatGo = <I extends { readonly stopped: boolean }>(items: readonly I[]): readonly I[] => {
  const goes = items.filter((i) => !i.stopped);
  return goes.length > 0 ? goes : items;
};

/**
 * With which bag can something be wrong? Nobody misses one that is not roasted yet, and one of a stopped roast stays here anyway. If none of them is
 * there, they all stand in the list: somebody looks for one all the same.
 */
export const maybeWrong = <I extends { readonly stopped: boolean; readonly roastedOn: string | null }>(
  items: readonly I[],
): readonly I[] => {
  const here = items.filter((i) => i.roastedOn !== null && !i.stopped);
  return here.length > 0 ? here : items;
};

/** On the page of a stop: this box was packed before anybody knew. */
export const packedBefore = (why: keyof typeof STAYS_BECAUSE | "part"): string =>
  why === "part"
    ? "It has a label. Take this coffee out, and the rest can go"
    : "It has a label. Take it out of the mail";

const STAYS_BECAUSE = {
  stopped: "Its roast was stopped",
  money_back: "The money went back",
  new_bag: "They get another bag for it",
} as const;
/** It has a label, and must not go out like this (`WhyItStays` in packages/contracts). */
export const mustStay = (hint: string | null): hint is keyof typeof STAYS_BECAUSE | "part" =>
  hint === "part" || (hint !== null && hint in STAYS_BECAUSE);
/** A box that has a label already, and must not go out like this. `name`: "Dana K." `stays`: the coffees that were stopped. */
export function keepBoxBack(o: {
  readonly why: keyof typeof STAYS_BECAUSE | "part";
  readonly name: string;
  readonly stays: readonly string[];
}): { readonly title: string; readonly text: string } {
  if (o.why === "part")
    return {
      title: `Take the ${list([...new Set(o.stays.map(shortCoffee))])} out of ${o.name}’s box`,
      text: `${o.stays.length === 1 ? "Its" : "Their"} roast was stopped. The rest can go`,
    };
  return {
    title: `Do not send ${o.name}’s box`,
    text: `${STAYS_BECAUSE[o.why]}. Take it out of the mail, and cancel its label`,
  };
}
/** A roast is stopped, and nobody has said yet that its bags are off the shelf (roasters 4.16). It stands on the Today page until then. */
export const offTheShelf = (s: {
  readonly kind: "quality" | "safety";
  readonly coffee: string;
  readonly roastedOn: string;
}): { readonly title: string; readonly why: string; readonly text: string } => {
  const why = s.kind === "safety" ? "Nobody should drink it" : "Its roast was stopped";
  return {
    title: `Take the ${dateName(s.roastedOn)} ${shortCoffee(s.coffee)} off the shelf`,
    why,
    text: `${why}. ${NOT_HAND_OVER}`,
  };
};
export const NOT_HAND_OVER = "Do not sell it, and do not hand it over";
/** Bags of a roast that stay in the shop: "3 bags stay here. Nobody packs them" */
export const stayHere = (bags: number): string =>
  bags === 1 ? "Its bag stays here. Nobody packs it" : `Its ${bags} bags stay here. Nobody packs them`;

/** An order as far as these words need it (`ShopOrder` in packages/contracts). */
interface AtShop {
  readonly called: string;
  readonly customer: { readonly name: string };
  readonly gift: object | null;
  readonly problems: readonly { readonly kind: string; readonly status: string }[];
  readonly newBagState: keyof typeof NEW_BAG_FOR_THEM | null;
  readonly isReplaced: boolean;
  readonly moneyInstead: boolean;
}
/** Whom we ask, and who decides. A gift stands in the lists under the name of whoever drinks it, and its giver has paid for it. */
export const decides = (o: Pick<AtShop, "called" | "customer" | "gift">): string =>
  firstName(o.gift ? o.customer.name : o.called) || "The customer";
/** The shop or the mail says that they have it, and they do not. We believed them. */
export const whoHasIt = (o: Pick<AtShop, "problems">): "somebody" | "nobody" | null => {
  const is = (kind: string) => o.problems.some((p) => p.kind === kind && p.status === "approved");
  return is("given_to_someone_else") ? "somebody" : is("not_here") ? "nobody" : null;
};
/** How many bags a report is about: "1 of 2 bags", "2 bags", and nothing for the only one. `inOrder` is 0 when the order goes on without it. */
export const bagsMeant = (meant: number, inOrder: number): string =>
  meant < inOrder ? `${meant} of ${count(inOrder, "bag")}` : meant > 1 ? count(meant, "bag") : "";
/** What they get instead of an order that did not come, or that was not right. null: they have it, or still wait for some of it. */
export const theyGet = (o: Pick<AtShop, "newBagState" | "isReplaced" | "moneyInstead">): string | null =>
  !o.isReplaced
    ? null
    : o.newBagState
      ? NEW_BAG_FOR_THEM[o.newBagState]
      : WHY_NOBODYS[o.moneyInstead ? "money_back" : "new_bag"];
/** What they know about a bag that has to stay, and what they want for it. */
export function wantsForIt(
  o: Pick<AtShop, "called" | "customer" | "gift"> & {
    readonly stop: {
      readonly told: boolean;
      readonly choice: "new_bag" | "refund" | "settled" | null;
    } | null;
    readonly items: readonly { readonly quantity: number; readonly stopped: boolean }[];
  },
): string {
  const first = decides(o);
  if (o.stop && !o.stop.told) return `We look at this roast first, and then we write to ${first}`;
  const bags = bagsIn(o.items.filter((i) => i.stopped));
  return {
    new_bag: `${first} gets ${newBags(Math.max(1, bags))} for it`,
    refund: `${first} took the money for it`,
    settled: `${first} got something for it before`,
    open: `${first} knows it, and chooses: ${bags > 1 ? "new bags" : "a new bag"} or the money`,
  }[o.stop?.choice ?? "open"];
}
/** Beside a coffee of an order with bags from two roasts: the line above names only the last day. "": all of it is from one roast. */
export const fromRoast = (
  items: readonly { readonly roastedOn: string | null }[],
  { roastedOn }: { readonly roastedOn: string | null },
): string =>
  roastedOn && new Set(items.map((i) => i.roastedOn)).size > 1
    ? `, from the ${monthDay(roastedOn)} roast`
    : "";
/** Beside a coffee that was stopped. If all of it was, the page has said the rest above. */
export const whyStopped = (o: Parameters<typeof wantsForIt>[0]): string =>
  `Its roast was stopped${o.items.every((i) => i.stopped) ? "" : `. ${wantsForIt(o)}`}`;
/** Among the boxes that somebody packs: one that should not be here anymore. */
export const shouldHaveLeft = (on: string | null, today: string): string =>
  `It should have left${on ? (on === today ? " earlier today" : ` on ${day(on, today)}`) : ""}. Print it first`;
/** "The box leaves Tue, Apr 20", or that it should have. */
export const boxLeaves = (on: string, today: string): string =>
  `The box ${on < today ? "should have left" : "leaves"} ${day(on, today)}`;
