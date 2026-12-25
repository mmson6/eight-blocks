import { describe, expect, it } from "vitest";
import { cents } from "../shared/money";
import { addDays, type PlainDate, plainDate } from "../shared/plain-date";
import { openBook } from "./book";
import { findSteps, type StepFacts } from "./find-steps";
import type { LotAhead } from "./outlook";
import type { People } from "./people";
import { GUJI, HOUSE, smallShop, sold, TODAY, WEEK } from "./small-shop";

// Which things are worth a line on Monday (docs/NUMBERS.md, part 3). `threeThings` picks from them.

const day = plainDate;
const NOTHING: StepFacts = {
  orders: [],
  lots: [],
  leadDays: () => 10,
  salesTax: null,
  incomeTax: null,
  taxRate: null,
  licenseEndsOn: null,
  pageUntil: new Map(),
  bank: null,
  renewals: [],
  seasons: [],
  oddBatches: [],
  mistakes: [],
  people: null,
  usual: null,
  page: [],
  priceChangedOn: new Map(),
  hasSet: true,
  bills: [],
  startedOn: null,
  hasBills: true,
};
const found = (f: Partial<StepFacts>, book = openBook(smallShop())) => findSteps(book, { ...NOTHING, ...f });
const kinds = (f: Partial<StepFacts>, book?: ReturnType<typeof openBook>) =>
  found(f, book).map((s) => s.kind);
const inDays = (n: number): PlainDate => addDays(TODAY, n);
const lot = (o: Partial<LotAhead>): LotAhead => ({
  lotId: "guji-green",
  supplierId: "lakefront",
  onHandLb: 30,
  aWeekLb: 16,
  days: 13,
  centsPerLb: cents(700),
  bags: 0,
  bagLb: 66,
  isLast: true,
  runsOutOn: inDays(13),
  orderBy: null,
  state: "now",
  suggestLb: 0,
  suggestCents: cents(0),
  ...o,
});

describe("things with a date", () => {
  it("say nothing when there is nothing", () => {
    expect(found({})).toEqual([]);
  });
  it("order green three weeks ahead, and not earlier", () => {
    const order = (by: PlainDate) => ({
      by,
      arrives: addDays(by, 10),
      supplierId: "lakefront",
      lines: [{ lotId: "guji-green", bags: 3, pounds: 198, cents: cents(146_520) }],
      cents: cents(146_520),
    });
    expect(kinds({ orders: [order(inDays(21))] })).toEqual(["order_green"]);
    expect(kinds({ orders: [order(inDays(22))] })).toEqual([]);
    expect(found({ orders: [order(inDays(5))] })[0]).toMatchObject({
      due: inDays(5),
      about: "lakefront",
      detail: { lots: [{ lotId: "guji-green", bags: 3 }], leadDays: 10 },
    });
  });
  it("name a tax ten days before, a license thirty, and a new rate only before it begins", () => {
    const tax = (due: PlainDate) => ({
      from: day("2027-01-01"),
      until: day("2027-03-31"),
      due,
      cents: cents(45_700),
    });
    expect(kinds({ salesTax: { ...tax(inDays(10)), gaps: 2 } })).toEqual(["sales_tax"]);
    expect(kinds({ salesTax: { ...tax(inDays(11)), gaps: 0 } })).toEqual([]);
    expect(kinds({ incomeTax: tax(inDays(3)) })).toEqual(["income_tax"]);
    expect(kinds({ licenseEndsOn: inDays(30) })).toEqual(["license"]);
    expect(kinds({ licenseEndsOn: inDays(31) })).toEqual([]);
    const rate = (from: PlainDate) => ({ town: "Chicago", rateBps: 250, from });
    expect(kinds({ taxRate: rate(inDays(20)) })).toEqual(["tax_rate"]);
    expect(kinds({ taxRate: rate(TODAY) })).toEqual([]);
  });
  it("see a coffee whose green ends before its page says so", () => {
    expect(found({ lots: [lot({})] })[0]).toMatchObject({
      kind: "page_date",
      about: "guji",
      detail: { coffeeId: "guji", pageSays: null, endsOn: inDays(13) },
    });
    expect(kinds({ lots: [lot({})], pageUntil: new Map([["guji", inDays(30)]]) })).toEqual(["page_date"]);
    expect(kinds({ lots: [lot({})], pageUntil: new Map([["guji", inDays(10)]]) })).toEqual([]);
    expect(kinds({ lots: [lot({ isLast: false })] })).toEqual([]);
  });
  it("warn of a tight day four weeks ahead", () => {
    const bank = (n: number) => ({ tightOn: inDays(n), cents: cents(148_200), floor: cents(250_000) });
    expect(kinds({ bank: bank(28) })).toEqual(["cash_tight"]);
    expect(kinds({ bank: bank(29) })).toEqual([]);
  });
  it("name a yearly bill a month before it comes, while one can still ask somebody else", () => {
    const bill = (on: PlainDate, amount = 177_600) => ({
      id: "x",
      name: "Insurance",
      cents: cents(amount),
      on,
    });
    expect(found({ renewals: [bill(inDays(50))] })[0]).toMatchObject({ kind: "renewal", due: inDays(20) });
    expect(found({ renewals: [bill(inDays(12))] })[0]?.due).toBe(inDays(12));
    expect(kinds({ renewals: [bill(inDays(12), 49_900)] })).toEqual([]);
  });
});

describe("tips", () => {
  const weeks = Array.from({ length: 13 }, (_, i) => addDays(WEEK, -7 * (12 - i)));
  const covered = (["counter", "website"] as const).map((place) => ({
    place,
    from: weeks[0] as PlainDate,
    until: addDays(WEEK, 6),
  }));

  it("name a batch by what it cost, at the price of the coffee", () => {
    const odd = { coffeeId: "house", on: day("2027-04-08"), lossBps: 2600, usualBps: 2000, shortLb: 1.2 };
    // $18 for 340 g are $24.01 a pound.
    expect(found({ oddBatches: [odd] })[0]).toMatchObject({ kind: "batch_loss", worthCents: 2882 });
  });
  it("see a mistake only when it is a habit", () => {
    const m = (count: number) => ({ problem: "wrong_coffee", count, cents: cents(12_000) });
    expect(kinds({ mistakes: [m(2)] })).toEqual([]);
    expect(found({ mistakes: [m(3)] })[0]).toMatchObject({ kind: "problem_pattern", worthCents: 2000 });
  });
  it("ask to write to regulars when three of them are quiet, by what they usually buy", () => {
    const quiet = (n: number) =>
      ({ quiet: Array.from({ length: n }, () => ({ bagsAMonth: 2 })), curves: [] }) as unknown as People;
    const usual = { leftPerBag: 1400 } as StepFacts["usual"];
    expect(kinds({ people: quiet(2), usual })).toEqual([]);
    expect(found({ people: quiet(4), usual })[0]).toMatchObject({
      kind: "quiet_regulars",
      worthCents: 11_200,
    });
  });
  it("raise a price only of the coffee that leaves the least, by far, and not twice in eight weeks", () => {
    const cheap = {
      ...HOUSE,
      id: "cheap",
      name: "Brazil",
      sizes: [{ id: "c", label: "12 oz", grams: 340, price: cents(900), packaging: cents(70), onSale: true }],
    };
    const book = openBook(
      smallShop({
        coffees: [HOUSE, GUJI, cheap],
        sold: weeks.map((m) => sold(addDays(m, 2), 10, { coffeeId: "cheap", cents: cents(9_000) })),
        covered,
      }),
    );
    const page = ["house", "guji", "cheap"];
    const [step] = found({ page }, book);
    // Ten bags a week with a dollar more each.
    expect(step).toMatchObject({ kind: "raise_price", about: "cheap", worthCents: 4350 });
    expect(kinds({ page, priceChangedOn: new Map([["cheap", inDays(-30)]]) }, book)).not.toContain(
      "raise_price",
    );
    expect(kinds({ page, priceChangedOn: new Map([["cheap", inDays(-60)]]) }, book)).toContain("raise_price");
    // The two that leave the most belong on top. Here they are.
    expect(kinds({ page }, book)).not.toContain("menu_order");
    expect(kinds({ page: ["cheap", "house", "guji"] }, book)).toContain("menu_order");
  });
  it("offer a big bag where a coffee sells every day in small ones", () => {
    const book = openBook(smallShop({ sold: weeks.map((m) => sold(addDays(m, 2), 10)), covered }));
    expect(found({ page: ["house"] }, book)).toMatchObject([
      { kind: "two_pound", about: "house", detail: { hasSize: false } },
    ]);
    const few = openBook(smallShop({ sold: weeks.map((m) => sold(addDays(m, 2), 9)), covered }));
    expect(found({ page: ["house"] }, few)).toEqual([]);
  });
  it("look at a bill that is $20 and a tenth above the usual one", () => {
    const bill = (amount: number, on = inDays(-5)) => ({
      id: "power",
      name: "Power",
      cents: cents(amount),
      usual: cents(28_500),
      on,
    });
    expect(kinds({ bills: [bill(31_000)] })).toEqual([]);
    expect(found({ bills: [bill(32_210)] })[0]).toMatchObject({ kind: "bill_jumped", worthCents: 3710 });
    expect(kinds({ bills: [bill(32_210, inDays(-46))] })).toEqual([]);
  });
  it("ask a new shop for the number that is still a guess, for eight weeks", () => {
    const book = openBook(
      smallShop({
        coffees: [{ ...HOUSE, lossFrom: "usual" }, GUJI],
        sold: [sold("2027-04-07", 10)],
        covered,
      }),
    );
    expect(found({ startedOn: inDays(-10) }, book)).toMatchObject([{ kind: "make_it_exact" }]);
    expect(found({ startedOn: inDays(-60) }, book)).toEqual([]);
  });
});
