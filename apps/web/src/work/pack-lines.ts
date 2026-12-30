import type { RoastPlan } from "@eightblocks/contracts";
import * as w from "@eightblocks/words";

export interface PackRow {
  readonly key: string;
  /** "House Espresso, 12 oz" */
  readonly name: string;
  readonly bags: number;
  readonly whole: number;
  /** "1 espresso, 1 drip" */
  readonly ground: string;
  readonly pickup: number;
  readonly ship: number;
  /** The orders with a bag of it. */
  readonly numbers: readonly string[];
}

/**
 * An order is roasted when all its bags are. These wait for a bag of another roast ("one trip"), or for an answer about one that nobody can make, and
 * hear of it once.
 */
export const waitForAnother = (plan: Pick<RoastPlan, "bagsToPack">): ReadonlySet<string> =>
  new Set(plan.bagsToPack.filter((b) => b.waitsFor !== null || b.asked).map((b) => b.number));

export const rowKey = (line: { readonly coffee: string; readonly size: string }): string =>
  `${line.coffee}, ${line.size}`;

/** The bags of a roast by coffee and size: what somebody at the packing table takes in one go. */
export function packed(pack: RoastPlan["pack"]): PackRow[] {
  const rows = new Map<string, RoastPlan["pack"][number][]>();
  for (const line of pack) {
    const key = rowKey(line);
    rows.set(key, [...(rows.get(key) ?? []), line]);
  }
  return [...rows].map(([key, lines]) => {
    const count = (test: (l: (typeof lines)[number]) => boolean) =>
      lines.filter(test).reduce((n, l) => n + l.quantity, 0);
    const grinds = [...new Set(lines.map((l) => l.grind).filter((g) => g !== "whole_bean"))];
    return {
      key,
      name: key,
      bags: count(() => true),
      whole: count((l) => l.grind === "whole_bean"),
      ground: grinds.map((g) => `${count((l) => l.grind === g)} ${w.grind(g)}`).join(", "),
      pickup: count((l) => l.get === "pickup"),
      ship: count((l) => l.get === "shipping"),
      numbers: [...new Set(lines.map((l) => l.number))],
    };
  });
}
