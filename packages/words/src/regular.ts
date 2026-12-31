import { day, dayAt, inZone, list, sentence, time, usd, weekdayName } from "./base";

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

const HOUR = inZone("en-US", { hour: "numeric", hourCycle: "h23" });
/** "Thursday evening" */
export function partOfDay(at: string, timeZone: string): string {
  const hour = Number(HOUR(timeZone).format(new Date(at)));
  return `${weekdayName(dayAt(at, timeZone))} ${hour < 12 ? "morning" : hour < 17 ? "afternoon" : "evening"}`;
}

/** "Every two weeks, paused" */
export const regularState = (o: {
  readonly everyWeeks: number;
  readonly status: "active" | "paused" | "stopped";
}): string => `${sentence(everyWeeks(o.everyWeeks))}${o.status === "active" ? "" : `, ${o.status}`}`;

/** "Thu, Apr 29, 6:00 pm" */
export const until = (at: string, timeZone: string, today?: string): string =>
  `${day(dayAt(at, timeZone), today)}, ${time(at, timeZone)}`;

/** Why the coffee cannot be had now, and until when. */
interface Break {
  readonly notNow: "gone" | "sold_out" | "shop_away" | null;
  readonly backOn: string | null;
}
/** Nothing comes from a roast on this day. Its orders close before it, so the day on which they are back is still too early. */
export const isAwayOn = (o: Break, on: string): boolean =>
  o.notNow === "shop_away" && o.backOn !== null && on <= o.backOn;
/** Below the day of a roast, as long as nobody knows whether it comes. null: nothing speaks against it. */
export const onlyIf = (o: Break): string | null =>
  o.notNow === "sold_out"
    ? "If they have it by then"
    : o.notNow === "shop_away" && o.backOn === null
      ? "If they are back by then"
      : null;
/** It has stopped. `again`: how to begin once more, as long as the shop does not leave. */
export const stoppedSays = (
  shop: string,
  o: { readonly lastDay: string | null; readonly today: string },
  again: string,
): string =>
  o.lastDay === null
    ? `Nothing more is charged. ${again}`
    : o.lastDay < o.today
      ? `${shop} does not sell here anymore. Nothing more is charged.`
      : "Nothing more is charged.";
/** They leave, and we know the day. Whoever counts on this coffee reads it before that. */
export const sellsUntil = (shop: string, lastDay: string, today: string): readonly [string, string] => [
  `${shop} sells here until ${day(lastDay, today)}`,
  "After that this stops by itself, and nothing more is charged.",
];
/** "Cedar & Sons takes a break until Fri, Jun 4" */
export const awaySays = (shop: string, o: Break & { readonly today: string }): string =>
  `${shop} takes a break${o.backOn && o.backOn > o.today ? ` until ${day(o.backOn, o.today)}` : ""}`;
