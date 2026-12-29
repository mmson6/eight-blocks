import type { BagWish, ShopChoice } from "@eightblocks/contracts";
import { keep, keptValue, useKept } from "@eightblocks/phone/platform/kept-value";

// The bag stays on this phone until it is paid. It holds what somebody wants and what they saw, no name and no address. The server is asked
// for every price and every date anew (Web 2.1).

export interface BagHere {
  readonly lines: readonly BagWish[];
  readonly shops: readonly ShopChoice[];
}
export const EMPTY: BagHere = { lines: [], shops: [] };

/** The server takes no more. */
export const MOST_OF_ONE = 20;
const MOST_LINES = 30;

export const bagsIn = (bag: BagHere): number => bag.lines.reduce((n, l) => n + l.quantity, 0);

/** The same coffee in the same size, grind and roast is one line. */
const same = (a: BagWish, b: BagWish): boolean =>
  a.variantId === b.variantId && a.grind === b.grind && a.from === b.from;

export function withLine(bag: BagHere, line: BagWish): BagHere {
  const there = bag.lines.some((l) => same(l, line));
  return {
    ...bag,
    lines: there
      ? bag.lines.map((l) =>
          same(l, line) ? { ...line, quantity: Math.min(MOST_OF_ONE, l.quantity + line.quantity) } : l,
        )
      : [...bag.lines, line].slice(0, MOST_LINES),
  };
}

/** Changes the line at this place. Zero bags takes it out. If it becomes the same as another line, they are one from now on. */
export function changeLine(bag: BagHere, at: number, change: Partial<BagWish>): BagHere {
  const line = bag.lines[at];
  if (!line) return bag;
  const next = { ...line, ...change };
  const others = bag.lines.filter((_, i) => i !== at);
  if (next.quantity < 1) return { ...bag, lines: others };
  if (others.some((l) => same(l, next))) return withLine({ ...bag, lines: others }, next);
  return { ...bag, lines: bag.lines.map((l, i) => (i === at ? next : l)) };
}

export const withShop = (bag: BagHere, choice: ShopChoice): BagHere => ({
  ...bag,
  shops: [...bag.shops.filter((s) => s.roasteryId !== choice.roasteryId), choice],
});

export const bagNow = (): BagHere => keptValue<BagHere>("bag") ?? EMPTY;
export const changeBag = (change: (bag: BagHere) => BagHere): void => {
  const next = change(bagNow());
  keep("bag", next.lines.length === 0 ? null : next);
};
export const useBag = (): BagHere => useKept<BagHere>("bag", EMPTY)[0];
