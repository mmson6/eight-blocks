import type { Cents } from "../shared/money";
import type { PlainDate } from "../shared/plain-date";

// The bag of a customer lives in their browser. It never holds stock, and it can be days old. So the server
// looks at it each time it opens and again before paying, and says what is true now (Web 2.1, 2.9).

/** One size of one coffee, as the customer put it into the bag. */
export interface Wish {
  readonly variantId: string;
  readonly grind: string;
  readonly quantity: number;
  /** A bag that is already roasted, or one from the next roast. */
  readonly from: "shelf" | "roast";
  /** What stood on the page at that moment. */
  readonly saw: { readonly priceCents: number; readonly day: PlainDate | null } | null;
  /** Not before this day: a gift may wait for a later roast (Web 12.9). Without it the next one makes it. */
  readonly notBefore?: PlainDate;
}

export interface OpenRoast {
  readonly id: string;
  readonly roastOn: PlainDate;
  readonly orderBy: Date;
  readonly pickupFrom: Date;
  readonly boxesLeaveAt: Date;
  /** How many bags still fit. null: no limit. */
  readonly room: number | null;
}

/** What the shop sells now. `null` instead of this: the size does not exist any more. */
export interface OnSale {
  readonly price: Cents;
  readonly grinds: readonly string[];
  /** `gone`: archived, or the owner took it off the menu. `size_gone`: the coffee is there, this size is not. */
  readonly state: "on_sale" | "sold_out" | "season_over" | "gone" | "size_gone";
  readonly shopTakesOrders: boolean;
  /** Bags that are roasted and fresh enough. */
  readonly shelf: { readonly bags: number; readonly roastedOn: PlainDate } | null;
  /** Roasts that this coffee is part of and that still take orders, the next one first. */
  readonly roasts: readonly OpenRoast[];
}

export type Take =
  | { readonly from: "shelf"; readonly roastedOn: PlainDate }
  | { readonly from: "roast"; readonly roast: OpenRoast };

export type Problem = "gone" | "size_gone" | "sold_out" | "shop_paused";

/** What the customer should know before going on. The words are in docs/WORDS.md, part 3. */
export type Changed =
  | { readonly what: "price"; readonly was: Cents; readonly now: Cents }
  | { readonly what: "day"; readonly was: PlainDate; readonly now: PlainDate }
  | { readonly what: "grind"; readonly was: string }
  /** The shelf has fewer bags than wanted. */
  | { readonly what: "fewer"; readonly was: number; readonly now: number };

export interface LineNow {
  readonly price: Cents;
  readonly grind: string;
  readonly quantity: number;
  /** null when there is a problem: this line cannot be bought now. */
  readonly take: Take | null;
  readonly problem: Problem | null;
  /** Sold out on the shelf, but the next roast makes it: "Switch to Apr 22". */
  readonly instead: OpenRoast | null;
  readonly changed: readonly Changed[];
}

/**
 * What one line of the bag is worth now. A roast that is full or closed is left for the next one, before
 * paying and never after. `wanted` counts bags of the same roast in other lines of this bag, because they
 * need room too.
 */
export function lineNow(
  wish: Wish,
  sale: OnSale,
  now: Date,
  alsoWanted: ReadonlyMap<string, number> = new Map(),
): LineNow {
  const changed: Changed[] = [];
  if (wish.saw && wish.saw.priceCents !== sale.price) {
    changed.push({ what: "price", was: wish.saw.priceCents as Cents, now: sale.price });
  }
  let grind = wish.grind;
  if (!sale.grinds.includes(grind)) {
    changed.push({ what: "grind", was: grind });
    grind = sale.grinds[0] ?? grind;
  }
  const base = { price: sale.price, grind, quantity: wish.quantity, changed };
  const no = (problem: Problem, instead: OpenRoast | null = null): LineNow => ({
    ...base,
    take: null,
    problem,
    instead,
  });

  if (sale.state === "gone") return no("gone");
  if (sale.state === "size_gone") return no("size_gone");
  if (!sale.shopTakesOrders) return no("shop_paused");

  const next =
    sale.state === "on_sale"
      ? (sale.roasts.find(
          (r) =>
            now < r.orderBy &&
            (wish.notBefore === undefined || r.roastOn >= wish.notBefore) &&
            (r.room === null || r.room - (alsoWanted.get(r.id) ?? 0) >= wish.quantity),
        ) ?? null)
      : null;

  if (wish.from === "shelf") {
    const bags = (sale.shelf?.bags ?? 0) - (alsoWanted.get("shelf") ?? 0);
    if (!sale.shelf || bags < 1) return no("sold_out", next);
    const take: Take = { from: "shelf", roastedOn: sale.shelf.roastedOn };
    if (bags >= wish.quantity) return { ...base, take, problem: null, instead: null };
    changed.push({ what: "fewer", was: wish.quantity, now: bags });
    return { ...base, quantity: bags, take, problem: null, instead: next };
  }

  if (!next) return no("sold_out");
  if (wish.saw?.day && wish.saw.day !== next.roastOn) {
    changed.push({ what: "day", was: wish.saw.day, now: next.roastOn });
  }
  return { ...base, take: { from: "roast", roast: next }, problem: null, instead: null };
}

/** One order: what one shop hands over or sends at one time. */
export interface Trip<L> {
  readonly lines: readonly L[];
  /** The roast that decides the date. null: everything in it is roasted already. */
  readonly roast: OpenRoast | null;
  /** Changes and cancelling end here: with the first roast that closes. null: until the shop sets the bag aside. */
  readonly changeUntil: Date | null;
}

/**
 * The orders at one shop. "One trip" waits for the later date (Web 2.8), which is the default and the only way
 * for a box. "Two trips" makes one order for each date.
 */
export function tripsOf<L extends { readonly take: Take }>(
  lines: readonly L[],
  trips: "one" | "two",
): readonly Trip<L>[] {
  const byDate = new Map<string, L[]>();
  for (const line of lines) {
    const key = line.take.from === "shelf" ? "" : line.take.roast.roastOn;
    byDate.set(key, [...(byDate.get(key) ?? []), line]);
  }
  const groups =
    trips === "two" ? [...byDate.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([, g]) => g) : [lines];
  return groups
    .filter((group) => group.length > 0)
    .map((group) => {
      const roasts = group.flatMap((l) => (l.take.from === "roast" ? [l.take.roast] : []));
      const last = [...roasts].sort((a, b) => (a.roastOn < b.roastOn ? 1 : -1))[0] ?? null;
      const changeUntil = roasts.reduce<Date | null>(
        (first, r) => (first === null || r.orderBy < first ? r.orderBy : first),
        null,
      );
      return { lines: group, roast: last, changeUntil };
    });
}
