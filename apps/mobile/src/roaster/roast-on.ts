import type { CoffeeColor, RoasterPage } from "@eightblocks/contracts";

type Plan = Pick<RoasterPage, "plan" | "roastDays" | "closedDays"> & {
  readonly market: { readonly today: string };
};

/**
 * What a roastery does on a day. What stands in the plan is sure. Later days follow from the weekdays on which they roast, with the color
 * that this weekday has in the plan.
 */
export function roastOn(
  r: Plan,
  on: string,
): { readonly roasts: boolean; readonly color: CoffeeColor | null } {
  const line = r.plan.find((l) => l.on === on);
  if (line) return { roasts: true, color: line.coffees[0]?.look.color ?? null };
  const weekday = new Date(`${on}T00:00:00Z`).getUTCDay();
  const last = r.plan.at(-1)?.on ?? r.market.today;
  const isUsual =
    on > last && r.roastDays.includes(weekday) && !r.closedDays.some((c) => c.from <= on && on <= c.until);
  if (!isUsual) return { roasts: false, color: null };
  const like = r.plan.find((l) => l.coffees[0] && new Date(`${l.on}T00:00:00Z`).getUTCDay() === weekday);
  return { roasts: true, color: like?.coffees[0]?.look.color ?? null };
}
