/**
 * A calendar day such as "2027-04-15": no time, no zone. Roast days, due dates and forecasts are
 * days, not moments. Nothing here reads the clock; the caller says which day it is.
 */
export type PlainDate = string & { readonly __unit: "plain-date" };

const DAY_MS = 86_400_000;
const ms = (day: PlainDate): number => Date.parse(`${day}T00:00:00Z`);
const fromMs = (value: number): PlainDate => new Date(value).toISOString().slice(0, 10) as PlainDate;

export function plainDate(text: string): PlainDate {
  const value = Date.parse(`${text}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text) || Number.isNaN(value) || fromMs(value) !== text) {
    throw new RangeError(`Not a calendar day: "${text}"`);
  }
  return text as PlainDate;
}

export const addDays = (day: PlainDate, count: number): PlainDate => fromMs(ms(day) + count * DAY_MS);

/** The same day some months later. Aug 31 plus six months is the last day of February. */
export function addMonths(day: PlainDate, count: number): PlainDate {
  const [year, month, date] = day.split("-").map(Number) as [number, number, number];
  const lastDate = new Date(Date.UTC(year, month + count, 0)).getUTCDate();
  return fromMs(Date.UTC(year, month - 1 + count, Math.min(date, lastDate)));
}

/** Whole days from `from` to `to`. Negative when `to` is earlier. */
export const daysBetween = (from: PlainDate, to: PlainDate): number =>
  Math.round((ms(to) - ms(from)) / DAY_MS);

/** 0 is Sunday, 6 is Saturday. */
export const weekday = (day: PlainDate): number => new Date(ms(day)).getUTCDay();

/** The Monday of its week. A week of a shop runs from Monday to Sunday. */
export const mondayOf = (day: PlainDate): PlainDate => addDays(day, -((weekday(day) + 6) % 7));

/** "2027-03" */
export const monthOf = (day: PlainDate): string => day.slice(0, 7);
export const firstOfMonth = (month: string): PlainDate => plainDate(`${month}-01`);
export const lastOfMonth = (month: string): PlainDate => addDays(addMonths(firstOfMonth(month), 1), -1);

/** The next day that is neither a weekend nor in `holidays`; the day itself if it already is one. */
export function nextWorkday(day: PlainDate, holidays: readonly PlainDate[] = []): PlainDate {
  let d = day;
  while (weekday(d) === 0 || weekday(d) === 6 || holidays.includes(d)) d = addDays(d, 1);
  return d;
}
