import { addDays, addMonths, type PlainDate } from "./plain-date";

/** Both days belong to it. */
export interface Period {
  readonly from: PlainDate;
  readonly until: PlainDate;
}
/** How often a state wants the sales tax. */
export type FilesEvery = "month" | "quarter" | "year";
const MONTHS: Readonly<Record<FilesEvery, number>> = { month: 1, quarter: 3, year: 12 };

/** The month, quarter or year that this day is in. */
export function periodOf(every: FilesEvery, day: PlainDate): Period {
  const months = MONTHS[every];
  const month = Number(day.slice(5, 7)) - 1;
  const first = String(month - (month % months) + 1).padStart(2, "0");
  const from = `${day.slice(0, 4)}-${first}-01` as PlainDate;
  return { from, until: addDays(addMonths(from, months), -1) };
}
export const periodBefore = (every: FilesEvery, p: Period): Period => periodOf(every, addDays(p.from, -1));
export const periodAfter = (every: FilesEvery, p: Period): Period => periodOf(every, addDays(p.until, 1));
