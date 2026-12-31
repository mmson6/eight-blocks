// Whoever does the taxes reads the numbers of a shop, and nothing changes by looking. A link to any other page would lead them to "There is no
// page here.", so it stays away. Each page asks once more whether somebody may see it, and the test of this file compares both.

/** The pages of a shop that they may read, by the names of their folders. */
export const BOOKS: readonly string[] = [
  "ahead",
  "ahead/cash",
  "ahead/green",
  "ahead/green/[lot]",
  "ahead/green/order",
  "ahead/roasting",
  "ahead/seasons",
  "ahead/what-if",
  "costs",
  "costs/bank",
  "costs/receipts/[id]",
  "costs/regular",
  "payouts",
  "payouts/[id]",
  "payouts/year/[year]",
  "review",
  "review/alerts",
  "review/bags",
  "review/bags/where",
  "review/coffees/[id]",
  "review/customers",
  "review/eightblocks",
  "review/goal",
  "review/how",
  "review/month",
  "review/month/print",
  "review/now",
  "review/sales",
  "review/sources",
  "tax",
  "tax/income",
  "tax/print",
  "tax/year",
  "wholesale/invoices",
  "wholesale/invoices/[number]",
  "wholesale/invoices/[number]/print",
];
/** What stands in an address for one thing has a number in it. "ahead/green/count" is a page of its own, and not a green coffee. */
const LIKE = BOOKS.map((page) => new RegExp(`^/?${page.replace(/\[\w+\]/g, "[^/]*\\d[^/]*")}(\\?|$)`));

/** What somebody may open from a page of numbers. "none": only the review, and nothing behind it. */
export type Opens = "all" | "books" | "none";
/** `to`: inside the shop, "tax/income" or "/ahead/green/order?lot=…". */
export const mayOpen = (opens: Opens, to: string): boolean =>
  opens === "all" || (opens === "books" && LIKE.some((like) => like.test(to)));
