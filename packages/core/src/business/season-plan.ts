import { type Cents, cents } from "../shared/money";
import { addDays, mondayOf, type PlainDate, plainDate } from "../shared/plain-date";
import type { Book } from "./book";
import { growth, monthsOfYear } from "./outlook";
import { usualWeek } from "./review";

// Dates worked back from December (Web 16.13). Only for a shop that has a year behind it.

export type SeasonStep =
  /** Bags, labels and gift boxes: six weeks before December and as long as the printer needs. */
  | {
      readonly what: "order_bags";
      readonly on: PlainDate;
      readonly weeks: number;
      readonly bagsLastDecember: number;
    }
  | {
      readonly what: "order_green";
      readonly on: PlainDate;
      readonly lastYearLb: number;
      readonly usualLb: number;
      readonly growthPercent: number | null;
      readonly planLb: number;
      readonly cents: Cents | null;
    }
  | { readonly what: "gift_set"; readonly on: PlainDate }
  | { readonly what: "more_roast_days"; readonly on: PlainDate; readonly batchesADay: number }
  | { readonly what: "last_roast"; readonly on: PlainDate }
  | { readonly what: "week_off"; readonly on: PlainDate; readonly leftLastYear: Cents };

export interface SeasonFacts {
  /** What the printer of the bags needs, in days. */
  readonly printerDays: number;
  readonly importerDays: number;
  readonly machine: { readonly largestLb: number; readonly batchesADay: number } | null;
  readonly roastDaysAWeek: number;
  /** The last roast whose boxes are there before December 24. */
  readonly lastRoast: PlainDate | null;
}
const round = (n: number, to: number): number => Math.round(n / to) * to;

export interface SeasonPlan {
  readonly year: number;
  readonly months: readonly { readonly month: string; readonly bags: number }[];
  readonly average: number;
  /** June to August against an average month, in percent. Below zero: less. */
  readonly summerPercent: number;
  readonly steps: readonly SeasonStep[];
}

export function seasonPlan(book: Book, f: SeasonFacts): SeasonPlan | null {
  const past = monthsOfYear(book);
  if (!past || past.average <= 0) return null;
  const thisYear = Number(book.today.slice(0, 4));
  const december = plainDate(`${thisYear}-12-01`);
  const steps: SeasonStep[] = [];
  const bagsLastDecember = past.months[11]?.bags ?? 0;

  steps.push({
    what: "order_bags",
    on: mondayOf(addDays(december, -42 - f.printerDays)),
    weeks: Math.round(f.printerDays / 7),
    bagsLastDecember: round(bagsLastDecember, 10),
  });

  // The eight weeks before Christmas, a year ago and now.
  const first = mondayOf(plainDate(`${thisYear - 1}-11-01`));
  const eight = Array.from({ length: 8 }, (_, i) => book.week(addDays(first, 7 * i)));
  const all = Array.from({ length: 52 }, (_, i) => book.week(addDays(first, 7 * (i - 44)))).filter(
    (w) => book.firstWeek !== null && w.from >= book.firstWeek,
  );
  const pounds = eight.reduce((n, w) => n + w.greenLb, 0);
  const spent = eight.reduce((n, w) => n + w.beans, 0);
  const usual = all.length === 0 ? 0 : (all.reduce((n, w) => n + w.greenLb, 0) / all.length) * 8;
  const more = growth(book);
  if (pounds > 0) {
    const planLb = round(pounds * (1 + (more ?? 0)), 50);
    steps.push({
      what: "order_green",
      on: mondayOf(addDays(plainDate(`${thisYear}-11-01`), -f.importerDays)),
      lastYearLb: round(pounds, 10),
      usualLb: round(usual, 10),
      growthPercent: more === null ? null : Math.round(more * 100),
      planLb,
      cents: spent > 0 ? cents(round((planLb * spent) / pounds, 10_000)) : null,
    });
  }

  steps.push({ what: "gift_set", on: plainDate(`${thisYear}-11-01`) });

  if (f.machine && f.roastDaysAWeek > 0) {
    const { largestLb, batchesADay } = f.machine;
    const room = largestLb * batchesADay * f.roastDaysAWeek;
    const full = eight.findIndex((w) => w.greenLb * (1 + (more ?? 0)) > room);
    if (full >= 0) {
      steps.push({
        what: "more_roast_days",
        on: addDays(mondayOf(plainDate(`${thisYear}-11-01`)), 7 * full),
        batchesADay,
      });
    }
  }
  if (f.lastRoast) steps.push({ what: "last_roast", on: f.lastRoast });

  const between = book.week(mondayOf(plainDate(`${thisYear - 1}-12-30`)));
  const week = usualWeek(book);
  if (week && between.kept < week.kept / 2) {
    steps.push({ what: "week_off", on: plainDate(`${thisYear}-12-26`), leftLastYear: between.kept });
  }
  const summer = past.months.slice(5, 8).reduce((n, m) => n + m.bags, 0) / 3;
  return {
    ...past,
    summerPercent: Math.round((summer / past.average - 1) * 100),
    steps: steps.sort((a, b) => (a.on < b.on ? -1 : 1)),
  };
}
