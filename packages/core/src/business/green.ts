import { type Cents, cents } from "../shared/money";
import { addDays, daysBetween, type PlainDate } from "../shared/plain-date";

export interface GreenInput {
  readonly today: PlainDate;
  readonly onHandLb: number;
  /** Green pounds needed in each week ahead. After the last one, that last week repeats. */
  readonly usePerWeekLb: readonly number[];
  /** Days from ordering until it stands in the shop. */
  readonly leadDays: number;
  /** Days of stock that should be left when it arrives. */
  readonly safetyDays: number;
  /** Size of the bags the importer sells. */
  readonly bagLb: number;
  readonly coverWeeks: number;
  readonly centsPerLb: Cents;
}

export interface GreenPlan {
  /** Null when nothing is used. */
  readonly runsOutOn: PlainDate | null;
  readonly orderBy: PlainDate | null;
  /** "late": even an order today arrives after it runs out. "now": today is the day. */
  readonly state: "fine" | "soon" | "now" | "late";
  readonly suggestLb: number;
  readonly suggestCents: Cents;
}

const LONGEST_LOOK_DAYS = 365;
const SOON_DAYS = 14;

/** "When do I run out, and when must I order?" */
export function greenPlan(input: GreenInput): GreenPlan {
  const useOn = (day: number): number => {
    const week = Math.min(Math.floor(day / 7), input.usePerWeekLb.length - 1);
    return (input.usePerWeekLb[week] ?? 0) / 7;
  };
  const needed = (fromDay: number, days: number): number =>
    Array.from({ length: days }, (_, i) => useOn(fromDay + i)).reduce((s, x) => s + x, 0);

  let left = input.onHandLb;
  let day = 0;
  while (left > 0 && day < LONGEST_LOOK_DAYS) {
    left -= useOn(day);
    if (left > 0) day++;
  }
  if (left > 0) {
    return { runsOutOn: null, orderBy: null, state: "fine", suggestLb: 0, suggestCents: cents(0) };
  }

  const runsOutOn = addDays(input.today, day);
  const orderBy = addDays(runsOutOn, -(input.leadDays + input.safetyDays));
  const until = daysBetween(input.today, orderBy);
  const state = day < input.leadDays ? "late" : until <= 0 ? "now" : until <= SOON_DAYS ? "soon" : "fine";

  const arrival = Math.max(day - input.safetyDays, input.leadDays);
  const wanted = needed(arrival, input.coverWeeks * 7);
  const suggestLb = Math.max(1, Math.round(wanted / input.bagLb)) * input.bagLb;
  return {
    runsOutOn,
    orderBy,
    state,
    suggestLb,
    suggestCents: cents(Math.round(suggestLb * input.centsPerLb)),
  };
}
