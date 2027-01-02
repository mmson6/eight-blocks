import type { PlainDate } from "../shared/plain-date";

// In which order somebody packs (roasters 4.8), and with it the order of the stickers that come out of the printer: coffee by coffee as they are
// roasted, whole bean first, the small bags before the large ones, and then by name. Whoever has several bags reads "1 of 2" on the first one.

export interface OneBag {
  readonly orderId: string;
  /** The name that is called out. */
  readonly name: string;
  readonly itemId: string;
  /** Of a line with two bags the second one is 2. Every coffee of a set is a bag of its own. */
  readonly bag: number;
  readonly productId: string;
  readonly coffee: string;
  readonly grams: number;
  readonly grind: string;
  readonly roastedOn: PlainDate | null;
}
export interface BagInOrder extends OneBag {
  /** "1 of 2": counted over the whole order, also when its bags are different coffees. */
  readonly n: number;
  readonly of: number;
}

const GRINDS: readonly string[] = ["whole_bean", "french_press", "drip", "espresso"];
const grindPlace = (grind: string): number => {
  const at = GRINDS.indexOf(grind);
  return at < 0 ? GRINDS.length : at;
};

interface Line {
  readonly id: string;
  readonly productId: string;
  readonly name: string;
  readonly grams: number;
  readonly grind: string;
  readonly quantity: number;
  readonly roastedOn: PlainDate | null;
  readonly madeOf: readonly { readonly productId: string; readonly name: string; readonly grams: number }[];
}

/** The bags of one line of an order. */
export const bagsOfLine = (orderId: string, name: string, i: Line): OneBag[] => {
  const parts = i.madeOf.length > 0 ? i.madeOf : [{ productId: i.productId, name: i.name, grams: i.grams }];
  return Array.from({ length: i.quantity }, (_, q) =>
    parts.map((p, k) => ({
      orderId,
      name,
      itemId: i.id,
      bag: q * parts.length + k + 1,
      productId: p.productId,
      coffee: p.name,
      grams: p.grams,
      grind: i.grind,
      roastedOn: i.roastedOn,
    })),
  ).flat();
};

/** `placeOf`: where a coffee stands in the roast of the shop. Those without a place come after the others. */
export function inPackingOrder(
  bags: readonly OneBag[],
  placeOf: (productId: string) => number | undefined,
): BagInOrder[] {
  const last = Number.MAX_SAFE_INTEGER;
  const sorted = [...bags].sort(
    (a, b) =>
      (placeOf(a.productId) ?? last) - (placeOf(b.productId) ?? last) ||
      a.coffee.localeCompare(b.coffee) ||
      grindPlace(a.grind) - grindPlace(b.grind) ||
      a.grams - b.grams ||
      a.name.localeCompare(b.name) ||
      a.orderId.localeCompare(b.orderId) ||
      a.bag - b.bag,
  );
  const all = new Map<string, number>();
  for (const b of sorted) all.set(b.orderId, (all.get(b.orderId) ?? 0) + 1);
  const seen = new Map<string, number>();
  return sorted.map((b) => {
    const n = (seen.get(b.orderId) ?? 0) + 1;
    seen.set(b.orderId, n);
    return { ...b, n, of: all.get(b.orderId) ?? 1 };
  });
}
