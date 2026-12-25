import { type Cents, cents } from "../shared/money";
import type { Period } from "../shared/period";
import { addDays, daysBetween, nextWorkday, type PlainDate, plainDate } from "../shared/plain-date";
import { averageOf, type Book } from "./book";
import { putAside } from "./tax";

// Income tax comes four times a year for whoever works for themselves (Web 17.7). Arithmetic, no advice.

export interface IncomeTaxPart extends Period {
  readonly dueOn: PlainDate;
}
/** The four parts of a year, and the day on which each has to be paid. */
export function incomeTaxParts(year: number, holidays: readonly PlainDate[] = []): IncomeTaxPart[] {
  const day = (y: number, rest: string) => plainDate(`${y}-${rest}`);
  return (
    [
      ["01-01", "03-31", year, "04-15"],
      ["04-01", "05-31", year, "06-15"],
      ["06-01", "08-31", year, "09-15"],
      ["09-01", "12-31", year + 1, "01-15"],
    ] as const
  ).map(([from, until, dueYear, due]) => ({
    from: day(year, from),
    until: day(year, until),
    dueOn: nextWorkday(day(dueYear, due), holidays),
  }));
}

/** What a part of the year will need: a share of what was kept so far, and of a usual week for each one to come. */
export function incomeTaxFor(book: Book, part: Period, rateBps: number): Cents {
  const weeks = book
    .weeks(60)
    .filter((w) => w.from >= part.from && w.from <= part.until && w.missing.length === 0);
  const last = book.lastWeek;
  const usual = averageOf(book.completeWeeks(8), (w) => w.kept);
  const open =
    last >= part.until
      ? 0
      : daysBetween(last < part.from ? addDays(part.from, -7) : last, part.until) / 7 - 1;
  const kept = weeks.reduce((n, w) => n + w.kept, 0) + usual * Math.max(0, open);
  // Ten dollars more or less would only look exact.
  return cents(Math.round(putAside(cents(Math.round(kept)), rateBps) / 1000) * 1000);
}
