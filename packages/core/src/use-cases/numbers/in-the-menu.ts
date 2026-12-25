import { greenPage } from "./ahead";
import { costsPage } from "./costs";
import type { OpenNumbers } from "./open";

/** The numbers in the menu of a shop on a phone (Web 9.5). Null: they have not begun. */
export async function menuNumbers(at: OpenNumbers) {
  const { book, desk } = at;
  if (!book.hasOwnNumbers || book.firstWeek === null || book.firstWeek > book.lastWeek) return null;
  const last = book.week(book.lastWeek);
  const tax = await at.salesTax();
  const paid = desk.expenses.length > 0 ? costsPage(at) : null;
  return {
    /** Null: a number is missing. */
    kept: last.missing.length === 0 ? last.kept : null,
    ahead: desk.lots.length > 0 ? (await greenPage(at)).title : null,
    paid: paid && { month: paid.month, cents: paid.total },
    tax: tax && !tax.filed && tax.until < at.today ? { cents: tax.sheet.toPay, dueOn: tax.dueOn } : null,
  };
}
