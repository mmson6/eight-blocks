import type { RoastPlan } from "@eightblocks/contracts";

/** What a printed plan says, without the ticks: they are no reason to print it again. */
export const planStamp = (plan: Pick<RoastPlan, "coffees">): string =>
  plan.coffees
    .map((c) => `${c.id} ${c.batches ? `${c.batches.count} x ${c.batches.eachGrams}` : c.greenGrams}`)
    .sort()
    .join("|");
export const packStamp = (plan: Pick<RoastPlan, "bagsToPack">): string =>
  plan.bagsToPack
    .map((b) => `${b.item} ${b.bag} ${b.size} ${b.grind} ${b.name}`)
    .sort()
    .join("|");
