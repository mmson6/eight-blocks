import { day, dayAt, list, sentence, time, usd, weekdayName } from "./base";

// The same coffee again and again (Web 12.6 and 12.7, 5.49 to 5.51).

const NUMBERS = ["", "", "two", "three", "four", "five", "six", "seven", "eight"] as const;

/** "every two weeks". Four weeks are not a month: a year has thirteen of them. */
export const everyWeeks = (n: number): string => (n === 1 ? "every week" : `every ${NUMBERS[n] ?? n} weeks`);

/** "2 bags for $42.00, shipping $5.50" */
export const eachTimeIs = (o: {
  readonly quantity: number;
  readonly unitCents: number;
  readonly shippingCents: number;
  readonly get: "pickup" | "shipping";
}): string =>
  [
    `${o.quantity === 1 ? "1 bag" : `${o.quantity} bags`} for ${usd(o.unitCents * o.quantity)}`,
    o.get === "pickup"
      ? "picked up"
      : o.shippingCents === 0
        ? "shipped for free"
        : `shipping ${usd(o.shippingCents)}`,
  ].join(", ");

export interface RegularOffer {
  readonly everyWeeks: number;
  readonly get: "pickup" | "shipping";
  readonly quantity: number;
  readonly unitCents: number;
  readonly shippingCents: number;
}
export const eachCents = (o: RegularOffer): number => o.unitCents * o.quantity + o.shippingCents;

/**
 * What stands beside the button, and what we keep with the yes: how much, how often, until when, how it ends, and whether it can
 * cost more (docs/FLOWS.md, part 8).
 */
export const regularTerms = (o: RegularOffer, card = "this card"): string =>
  [
    `${usd(eachCents(o))} plus tax, charged to ${card} ${everyWeeks(o.everyWeeks)}, when orders for that roast close.`,
    "Until then you can skip it, change it or stop online.",
    "It goes on until you stop.",
    "We email you the day before each charge.",
    "If the price goes up, we tell you one turn before it counts.",
  ].join(" ");

/** "Fri, Apr 30 and Fri, May 14" */
export const nextDays = (days: readonly string[], today?: string): string =>
  list(days.map((d) => day(d, today)));

/** "Thursday evening" */
export function partOfDay(at: string, timeZone: string): string {
  const hour = Number(
    new Intl.DateTimeFormat("en-US", { timeZone, hour: "numeric", hourCycle: "h23" }).format(new Date(at)),
  );
  return `${weekdayName(dayAt(at, timeZone))} ${hour < 12 ? "morning" : hour < 17 ? "afternoon" : "evening"}`;
}

/** Why a turn did not happen, as its own sentence. */
export const SKIPPED = {
  customer: "Skipped",
  card: "No card worked",
  sold_out: "Sold out",
  no_roast: "No roast",
  roast_full: "The roast was full",
  shop_away: "The roaster took a break",
  too_late: "We were too late",
  paused: "Paused",
  stopped: "Stopped",
} as const;

/** "Every two weeks, paused" */
export const regularState = (o: {
  readonly everyWeeks: number;
  readonly status: "active" | "paused" | "stopped";
}): string => `${sentence(everyWeeks(o.everyWeeks))}${o.status === "active" ? "" : `, ${o.status}`}`;

/** "Thu, Apr 29, 6:00 pm" */
export const until = (at: string, timeZone: string, today?: string): string =>
  `${day(dayAt(at, timeZone), today)}, ${time(at, timeZone)}`;
