import type { CoffeeColor, RoasterPage } from "@eightblocks/contracts";

export interface MonthDay {
  readonly on: string;
  readonly roasts: boolean;
  /** Of the first coffee that is roasted on it. */
  readonly color: CoffeeColor | null;
}
type Plan = Pick<RoasterPage, "plan" | "roastDays" | "closedDays"> & {
  readonly market: { readonly today: string };
};

const iso = (d: Date): string => d.toISOString().slice(0, 10);
const NAME = new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric", timeZone: "UTC" });

/**
 * One month as weeks from Sunday on. What stands in the plan is sure. Later days follow from the weekdays on which they roast, with the
 * color that this weekday has in the plan.
 */
export function monthOf(r: Plan, ahead: number) {
  const today = new Date(`${r.market.today}T00:00:00Z`);
  const first = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + ahead, 1));
  const count = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  const last = r.plan.at(-1)?.on ?? r.market.today;
  const colorOf = new Map(
    [...r.plan]
      .reverse()
      .flatMap((l) => (l.coffees[0] ? [[new Date(l.on).getUTCDay(), l.coffees[0].look.color] as const] : [])),
  );
  const days: (MonthDay | null)[] = Array.from({ length: first.getUTCDay() }, () => null);
  for (let n = 1; n <= count; n++) {
    const date = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), n));
    const on = iso(date);
    const line = r.plan.find((l) => l.on === on);
    const isUsual =
      on > last &&
      r.roastDays.includes(date.getUTCDay()) &&
      !r.closedDays.some((c) => c.from <= on && on <= c.until);
    const color = line
      ? (line.coffees[0]?.look.color ?? null)
      : isUsual
        ? (colorOf.get(date.getUTCDay()) ?? null)
        : null;
    days.push({ on, roasts: line !== undefined || isUsual, color });
  }
  while (days.length % 7 !== 0) days.push(null);
  const weeks = Array.from({ length: days.length / 7 }, (_, i) => days.slice(i * 7, i * 7 + 7));
  return { name: NAME.format(first), weeks };
}
