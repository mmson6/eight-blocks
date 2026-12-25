import { addDays, type PlainDate, plainDate, weekday } from "../shared/plain-date";

export interface MailHolidayName {
  readonly on: PlainDate;
  readonly name: string;
}

/** The nth Monday (1) or Thursday (4) of a month. Below zero counts from the end. */
function nth(year: number, month: number, day: number, n: number): PlainDate {
  const two = (x: number) => String(x).padStart(2, "0");
  if (n > 0) {
    const first = plainDate(`${year}-${two(month)}-01`);
    return addDays(first, ((day - weekday(first) + 7) % 7) + (n - 1) * 7);
  }
  const last = addDays(plainDate(month === 12 ? `${year + 1}-01-01` : `${year}-${two(month + 1)}-01`), -1);
  return addDays(last, -((weekday(last) - day + 7) % 7));
}
/** No mail comes on a Sunday anyway, so a holiday on a Sunday is kept on the Monday after it. */
const kept = (on: PlainDate): PlainDate => (weekday(on) === 0 ? addDays(on, 1) : on);

/**
 * The eleven days of a year on which the U.S. mail rests, worked out from their rules. One of us compares them with the list
 * of USPS before they count (Web 10.16).
 */
export function usualMailHolidays(year: number): readonly MailHolidayName[] {
  const on = (day: string) => kept(plainDate(`${year}-${day}`));
  return [
    { on: on("01-01"), name: "New Year’s Day" },
    { on: nth(year, 1, 1, 3), name: "Martin Luther King Jr. Day" },
    { on: nth(year, 2, 1, 3), name: "Presidents’ Day" },
    { on: nth(year, 5, 1, -1), name: "Memorial Day" },
    { on: on("06-19"), name: "Juneteenth" },
    { on: on("07-04"), name: "Independence Day" },
    { on: nth(year, 9, 1, 1), name: "Labor Day" },
    { on: nth(year, 10, 1, 2), name: "Columbus Day" },
    { on: on("11-11"), name: "Veterans Day" },
    { on: nth(year, 11, 4, 4), name: "Thanksgiving" },
    { on: on("12-25"), name: "Christmas" },
  ];
}
