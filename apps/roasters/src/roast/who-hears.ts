import type { PackBag, RoastPlan } from "@eightblocks/contracts";

type Bags = Pick<RoastPlan, "bagsToPack">;

/** Whose bags are made of these coffees: one bag for each order. */
export function peopleFor(plan: Bags, coffees: readonly { readonly id: string }[]): readonly PackBag[] {
  const ids = new Set(coffees.map((c) => c.id));
  const bags = plan.bagsToPack.filter((b) => ids.has(b.product));
  return [...new Map(bags.map((b) => [b.number, b])).values()];
}

/**
 * Who hears that these bags get another day. Whoever waits for a later roast anyway gets the coffee on the same day as before ("one trip", Web 2.8).
 * null: it is called off, and each of them chooses.
 */
export const whoMoves = (bags: readonly PackBag[], to: string | null): readonly PackBag[] =>
  to === null ? bags : bags.filter((b) => b.waitsFor === null || b.waitsFor < to);

/**
 * Who hears "Just roasted" when these coffees are done. An order is roasted when all its bags are, as on the server: somebody with a bag that is
 * still missing here, or that comes out of another roast, hears of it once, with the last one. So does somebody whom we have asked about a bag.
 */
export function whoHears(plan: Bags, done: readonly { readonly id: string }[]): readonly PackBag[] {
  const ids = new Set(done.map((c) => c.id));
  const waits = new Set(
    plan.bagsToPack
      .filter((b) => b.waitsFor !== null || b.asked || (!b.roasted && !ids.has(b.product)))
      .map((b) => b.number),
  );
  return peopleFor(plan, done).filter((p) => !waits.has(p.number));
}
