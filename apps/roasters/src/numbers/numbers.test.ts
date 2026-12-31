import { describe, expect, it } from "vitest";
import { partsOf, weeksOf } from "./spans";
import { type Statement, sumsOf } from "./statement";

const week = (from: string, until: string, counter: number, here: number) => ({
  from,
  until,
  cents: counter + here,
  complete: true,
  places: [
    { place: "eightblocks" as const, cents: here },
    { place: "counter" as const, cents: counter },
    { place: "website" as const, cents: 0 },
  ],
});
const WEEKS = [
  week("2027-03-22", "2027-03-28", 100, 20),
  week("2027-03-29", "2027-04-04", 200, 30),
  week("2027-04-05", "2027-04-11", 300, 40),
  week("2027-04-12", "2027-04-18", 400, 50),
];

describe("sales, put together", () => {
  it("shows the newest week first, and no place where nothing was sold", () => {
    const [last] = partsOf(WEEKS, "week");
    expect(last).toMatchObject({ from: "2027-04-12", cents: 450 });
    expect(last?.places).toEqual([
      { place: "counter", cents: 400 },
      { place: "eightblocks", cents: 50 },
    ]);
  });

  it("puts a week into the month in which it begins, so each counts once", () => {
    const months = partsOf(WEEKS, "month");
    expect(months.map((m) => [m.from, m.until, m.cents])).toEqual([
      ["2027-04-05", "2027-04-18", 790],
      ["2027-03-22", "2027-04-04", 350],
    ]);
    expect(partsOf(WEEKS, "year")).toMatchObject([{ cents: 1140 }]);
  });

  it("says when a number is missing, also for the month with that week in it", () => {
    const some = WEEKS.map((row, i) => (i === 3 ? { ...row, complete: false } : row));
    expect(partsOf(some, "week").map((p) => p.isComplete)).toEqual([false, true, true, true]);
    expect(partsOf(some, "month").map((p) => p.isComplete)).toEqual([false, true]);
  });
});

it("finds the lowest day of each week in the bank", () => {
  const days = Array.from({ length: 16 }, (_, i) => ({
    on: `2027-04-${String(i + 1).padStart(2, "0")}`,
    balance: i === 9 ? 100 : 1000 + i,
  }));
  expect(weeksOf(days)).toEqual([
    { on: "2027-04-01", balance: 1000 },
    { on: "2027-04-10", balance: 100 },
    { on: "2027-04-15", balance: 1014 },
  ]);
});

describe("a payout, to the cent", () => {
  const statement = (more: Partial<Statement>, payout: Partial<Statement["payout"]> = {}): Statement => ({
    kind: "sales",
    bankLast4: "2210",
    payout: {
      id: "1",
      from: "2027-04-12",
      until: "2027-04-18",
      orders: 18,
      coffeeCents: 37_200,
      commissionCents: 4180,
      cardFeesCents: 1780,
      businessesCents: 0,
      otherCents: 0,
      cents: 31_240,
      status: "paid",
      arrivesOn: "2027-04-23",
      failed: null,
      ...payout,
    },
    orders: [],
    others: [],
    shippingCents: 0,
    labelsCents: 0,
    taxCents: 0,
    taxKeptUntil: null,
    discountsCents: 0,
    ...more,
  });

  it("goes from what customers paid down to what the bank gets", () => {
    expect(sumsOf(statement({})).map((l) => [l.name, l.amount])).toEqual([
      ["18 orders", "$372.00"],
      ["Eight Blocks", "−$41.80"],
      ["Cards", "−$17.80"],
      ["To your bank", "$312.40"],
    ]);
  });

  it("names what is left, so that the last line is always the sum of the others", () => {
    const label = { on: "2027-04-13", number: "EB-1", what: "label" as const, cents: -900 };
    const lines = sumsOf(
      statement({ others: [label, label], discountsCents: 300 }, { cents: 29_140, otherCents: -2100 }),
    );
    expect(lines.slice(3)).toEqual([
      { name: "Label you printed (2)", amount: "−$18.00" },
      { name: "Other corrections", amount: "−$3.00" },
      { name: "To your bank", amount: "$291.40", strong: true },
    ]);
    const cents = lines
      .slice(0, -1)
      .reduce((n, l) => n + Math.round(Number(l.amount.replace("−", "-").replace(/[$,]/g, "")) * 100), 0);
    expect(cents).toBe(29_140);
  });

  it("is one line when it is the sales tax that we had set aside", () => {
    expect(sumsOf(statement({ kind: "sales_tax" }, { cents: 4305 }))).toEqual([
      { name: "Sales tax that we had set aside", amount: "$43.05", strong: true },
    ]);
  });
});
