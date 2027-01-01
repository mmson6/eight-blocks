import type { PlainDate } from "../shared/plain-date";
import type { GetsThere } from "./on-its-way";

/** What is true about a regular order of a café or an office (docs/WHOLESALE.md, part 6). One that was stopped is on no page anymore. */
export type BusinessRegularNow<Moment = Date> =
  /** They wanted it so. null: until somebody says "Go on". */
  | { readonly is: "paused"; readonly until: string | null }
  /** Nothing in it comes back by itself, and it waits until they pick another coffee. */
  | { readonly is: "coffee_is_over" }
  /** The next one has its roast. `changeUntil`: until then it can be changed or skipped. null: orders for that roast have closed. */
  | {
      readonly is: "next_is_planned";
      readonly number: string;
      readonly roastOn: string;
      readonly goesOutOn: string;
      readonly getsThere: GetsThere;
      readonly changeUntil: Moment | null;
    }
  | { readonly is: "looks_for_a_roast" }
  /** The roaster stops selling here, and nothing comes before that anymore. */
  | { readonly is: "shop_leaves" };

export function businessRegularNow(
  o: {
    readonly status: "active" | "paused" | "stopped";
    readonly pausedUntil: PlainDate | null;
    readonly isAllOver: boolean;
    readonly next: {
      readonly number: string;
      readonly roastOn: PlainDate | null;
      readonly goesOutOn: PlainDate | null;
      readonly getsThere: GetsThere;
      readonly openUntil: Date | null;
    } | null;
    /** The last day on which the roaster sells here. */
    readonly lastDay: PlainDate | null;
  },
  now: Date,
): BusinessRegularNow {
  const isPaused = o.status === "paused";
  // Only they name a day. Without one it can be either, and another coffee lets it go on.
  if (isPaused && (o.pausedUntil !== null || !o.isAllOver)) return { is: "paused", until: o.pausedUntil };
  if (isPaused) return { is: "coffee_is_over" };
  const { next } = o;
  if (next?.roastOn && next.goesOutOn) {
    const { number, roastOn, goesOutOn, getsThere, openUntil } = next;
    const changeUntil = openUntil && now < openUntil ? openUntil : null;
    return { is: "next_is_planned", number, roastOn, goesOutOn, getsThere, changeUntil };
  }
  if (o.isAllOver) return { is: "coffee_is_over" };
  return { is: o.lastDay ? "shop_leaves" : "looks_for_a_roast" };
}
