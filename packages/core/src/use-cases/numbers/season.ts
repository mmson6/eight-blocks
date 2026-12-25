import type { Book } from "../../business/book";
import type { LotTerms } from "../../business/outlook";
import { type SeasonPlan, seasonPlan } from "../../business/season-plan";
import { arrival } from "../../orders/arrival";
import { addDays, type PlainDate, plainDate, weekday } from "../../shared/plain-date";
import type { Desk, NumbersShop } from "./desk";

/** Dates worked back from December, with what this shop's printer, importer and roaster need (Web 16.13). */
export function seasonOf(
  book: Book,
  shop: Pick<NumbersShop, "roastDays" | "machine" | "tax">,
  desk: Pick<Desk, "expenses" | "suppliers">,
  lots: readonly LotTerms[],
): SeasonPlan | null {
  const year = Number(book.today.slice(0, 4));
  const printer = desk.expenses.find((e) => e.category === "bags_labels")?.paidTo;
  const known = desk.suppliers.find((s) => s.name === printer);
  // The last roast whose box is there on December 23, with three days in the mail.
  let lastRoast: PlainDate | null = null;
  const holidays = shop.tax?.rules.holidays ?? [];
  for (
    let d = plainDate(`${year}-12-23`);
    lastRoast === null && d > plainDate(`${year}-12-08`);
    d = addDays(d, -1)
  ) {
    if (!shop.roastDays.includes(weekday(d))) continue;
    if (arrival(addDays(d, 1), { min: 2, max: 3 }, holidays).until < plainDate(`${year}-12-24`))
      lastRoast = d;
  }
  return seasonPlan(book, {
    printerDays: known?.leadDays ?? 35,
    importerDays: Math.max(12, ...lots.map((l) => l.leadDays)),
    machine: shop.machine,
    roastDaysAWeek: shop.roastDays.length,
    lastRoast,
  });
}
