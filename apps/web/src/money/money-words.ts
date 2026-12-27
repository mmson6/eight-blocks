import type { AnswerOf, getPayoutYear, getStatement, PayoutLine } from "@eightblocks/contracts";
import * as w from "@eightblocks/words";

// What the money pages call things. The files say the same words as the pages.

export type Statement = AnswerOf<typeof getStatement>;
export type PayoutYear = AnswerOf<typeof getPayoutYear>;

export const BROUGHT_BY: Readonly<Record<Statement["orders"][number]["kind"], string>> = {
  yours: "Your customer",
  first: "New, from Eight Blocks",
  again: "Repeat, from Eight Blocks",
};

export const OTHER_LINES: Readonly<Record<Statement["others"][number]["what"], string>> = {
  refund: "Refund for a mistake of yours",
  new_bag: "New bag in place of a wrong one",
  label: "Label you printed",
  label_back: "Label that nobody used",
  postage: "Postage a customer paid",
  invoice: "Invoice a business paid here, less our part",
  correction: "Correction",
};

/** A sum with its sign, and nothing for nothing: "−$4.60". */
export const less = (cents: number): string => (cents === 0 ? "$0.00" : w.usd(-cents));

/** "tomorrow, Fri, Apr 16" */
export function arrives(on: string, today: string): string {
  const near = w.when(on, today);
  const day = w.day(on, today);
  return near === "today" || near === "tomorrow" ? `${near}, ${day}` : day;
}

/** "April", "January to March", "2027": the time a sales tax form is for. */
export function taxTime(from: string, until: string, today: string): string {
  if (from.slice(0, 7) === until.slice(0, 7)) return w.monthName(from, today);
  if (from.endsWith("-01-01") && until.endsWith("-12-31")) return from.slice(0, 4);
  return `${w.monthName(from)} to ${w.monthName(until, today)}`;
}

/** Where a payout is now. */
export function stands(p: PayoutLine, today: string): string {
  if (p.status === "failed") return "Came back";
  if (p.status === "paid") return "At your bank";
  // Banks take their time, and we only say that it is there when they have said so.
  return p.arrivesOn < today ? `Due ${w.day(p.arrivesOn, today)}` : `Arrives ${w.when(p.arrivesOn, today)}`;
}

type Months = PayoutYear["months"];
type Sums = Omit<Months[number], "month">;
export const YEAR_COLUMNS: readonly {
  readonly key: Exclude<keyof Sums, "orders">;
  readonly name: string;
  readonly minus?: true;
}[] = [
  { key: "coffeeCents", name: "Coffee sold" },
  { key: "commissionCents", name: "Commission", minus: true },
  { key: "cardFeesCents", name: "Card fees", minus: true },
  { key: "otherCents", name: "Labels and other" },
  { key: "toBankCents", name: "To your bank" },
  { key: "taxCollectedCents", name: "Sales tax collected" },
  { key: "taxSentCents", name: "Sales tax sent to you" },
  { key: "grossCents", name: "On the 1099-K" },
];
export function yearTotals(months: Months): Sums {
  const sum = (key: keyof Sums) => months.reduce((all, m) => all + m[key], 0);
  return {
    orders: sum("orders"),
    coffeeCents: sum("coffeeCents"),
    commissionCents: sum("commissionCents"),
    cardFeesCents: sum("cardFeesCents"),
    otherCents: sum("otherCents"),
    toBankCents: sum("toBankCents"),
    taxCollectedCents: sum("taxCollectedCents"),
    taxSentCents: sum("taxSentCents"),
    grossCents: sum("grossCents"),
  };
}
