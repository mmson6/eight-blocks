import type { SalesTaxPage } from "@eightblocks/contracts";
import * as w from "@eightblocks/words";

export type TaxSheet = Extract<SalesTaxPage, { ready: true }>;

export type FilesEvery = TaxSheet["every"];
/** How often a shop files. */
export const FILES: Readonly<Record<FilesEvery, string>> = {
  month: "Every month",
  quarter: "Every three months",
  year: "Once a year",
};

export interface TaxLine {
  readonly key: string;
  /** "5c. Coffee beans", with the number of the state's form. */
  readonly name: string;
  readonly amount: string;
  readonly from: string;
}

/** The sheet as the state's form wants it, for the page and for paper (Web 17.5). */
export function taxLines(p: TaxSheet, today: string): readonly TaxLine[] {
  const { sheet: s, form } = p;
  const line = (key: string, name: string, cents: number, from: string, less = false): TaxLine => ({
    key,
    name: `${form.lines[key] ? `${form.lines[key]}. ` : ""}${name}`,
    amount: `${less && cents > 0 ? "−" : ""}${w.whole(cents)}`,
    from,
  });
  const tax = s.groceriesTax + s.generalTax;
  const rates = p.groceryRates.map((r) => w.percent(r)).join(" and ");
  const noTax = p.groceryRates.every((r) => r === 0);
  const comesOff = [
    p.resale > 0 ? `${w.whole(p.resale)} to cafés that sell it on` : "",
    tax > 0 ? `the ${w.whole(tax)} of tax` : "",
  ].filter(Boolean);
  return [
    line(
      "tookIn",
      "Everything you took in",
      s.tookIn,
      `All your places, ${w.periodShort(p.from, p.until)}, with the tax in it`,
    ),
    line(
      "comesOff",
      "What comes off",
      s.comesOff,
      comesOff.length > 0 ? w.sentence(comesOff.join(", and ")) : "Nothing",
    ),
    line(
      "taxed",
      "What is taxed",
      s.taxed,
      `Line ${form.lines.tookIn ?? 1} less line ${form.lines.comesOff ?? 2}`,
    ),
    line(
      "general",
      "Drinks, food, mugs, filters",
      s.general,
      `Taxed at the general rate, ${w.percent(p.generalRateBps)}.${s.general === 0 ? " You typed none" : ""}`,
    ),
    ...(s.general > 0
      ? [line("generalTax", `Tax on them, ${w.percent(p.generalRateBps)}`, s.generalTax, "")]
      : []),
    line("groceries", "Coffee beans", s.groceries, "They count as groceries"),
    line(
      "groceriesTax",
      noTax ? "Tax on them" : `Tax on them, ${rates}`,
      s.groceriesTax,
      noTax
        ? "Your state takes none on groceries"
        : p.changedOn
          ? `The rate changed on ${w.monthDay(p.changedOn)}. Each month counts with its own`
          : "",
    ),
    ...(p.discountBps > 0
      ? [
          line(
            "discount",
            "For filing on time",
            s.discount,
            p.filed || p.onTime
              ? `${w.percent(p.discountBps)} is yours if you file by ${w.day(p.dueOn, today)}`
              : `It was yours until ${w.day(p.dueOn, today)}`,
            true,
          ),
        ]
      : []),
    line("toPay", "To pay", s.toPay, ""),
  ];
}
