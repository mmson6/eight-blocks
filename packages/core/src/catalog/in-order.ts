import type { PlainDate } from "../shared/plain-date";

/** What decides the place of a coffee in a list. */
export interface InAList {
  readonly roasteryId: string;
  /** The day the bags on the shelf were roasted. Null: none is ready, or the list shows only roasts. */
  readonly readyRoastedOn: PlainDate | null;
  /** The next roast that still takes orders. Null: none is planned. */
  readonly nextRoastOn: PlainDate | null;
  /** Null when nobody said where they are. */
  readonly miles: number | null;
  /** The roaster's own order of the menu (Web 8.1). */
  readonly place: number;
  /** The shop missed a goal of its scorecard two months in a row (Web 13.3, from version 1.1). */
  readonly behind?: boolean;
}

const early = (a: PlainDate | null, b: PlainDate | null): number =>
  a === b ? 0 : a === null ? 1 : b === null ? -1 : a < b ? -1 : 1;

/**
 * The order of coffees, in every list: what is ready now, the freshest roast first. Then the next roast,
 * then the closest roaster, then the roaster's own order. A shop that was late too often stands behind all
 * others until its numbers recover. Nobody can pay for a better place, and nothing here asks what we earn
 * (docs/PRODUCT.md, "Who stands first").
 */
export function inOrder<T extends InAList>(coffees: readonly T[]): T[] {
  return [...coffees].sort((a, b) => {
    if (Boolean(a.behind) !== Boolean(b.behind)) return a.behind ? 1 : -1;
    if (a.readyRoastedOn || b.readyRoastedOn) {
      if (!a.readyRoastedOn || !b.readyRoastedOn) return a.readyRoastedOn ? -1 : 1;
      if (a.readyRoastedOn !== b.readyRoastedOn) return a.readyRoastedOn > b.readyRoastedOn ? -1 : 1;
    } else {
      const next = early(a.nextRoastOn, b.nextRoastOn);
      if (next !== 0) return next;
    }
    const near = (a.miles ?? Number.MAX_VALUE) - (b.miles ?? Number.MAX_VALUE);
    if (near !== 0) return near;
    return a.roasteryId === b.roasteryId ? a.place - b.place : a.roasteryId < b.roasteryId ? -1 : 1;
  });
}

/** The first coffee of each roaster, for a short list such as "Three for you" (App 1.11, Web 12.4). */
export function oneFromEach<T extends InAList>(coffees: readonly T[], count: number): T[] {
  const seen = new Set<string>();
  return inOrder(coffees)
    .filter((c) => !seen.has(c.roasteryId) && seen.add(c.roasteryId))
    .slice(0, count);
}
