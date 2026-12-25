import { describe, expect, it } from "vitest";
import { cents } from "../shared/money";
import { addDays, plainDate } from "../shared/plain-date";
import { costsOf, type DatedCost, type Payment, usualBill } from "./costs";
import { estimateFromTotal } from "./estimate";
import { shopCostsFor } from "./kept";

const day = plainDate;
const MONDAY = day("2027-03-22");
const always = { startsOn: null, endsOn: null };
const rent: DatedCost = { name: "Rent", amountCents: cents(240_000), every: "month", ...always };
const wages: DatedCost = { name: "Wages", amountCents: cents(36_000), every: "week", ...always };
const pay = (o: Partial<Payment>): Payment => ({
  kind: "repairs",
  amountCents: cents(14_860),
  paidOn: day("2027-03-23"),
  isRegular: false,
  lastsYears: null,
  ...o,
});

describe("which costs belong to a week", () => {
  it("spreads what comes back, and counts a repair in the week it was paid", () => {
    const week = costsOf(MONDAY, 7, [rent, wages], [pay({})]);
    expect(week.shop).toBe(shopCostsFor([rent, wages], 7));
    expect(week.oneOffs).toBe(14_860);
    expect(costsOf(addDays(MONDAY, 7), 7, [rent, wages], [pay({})]).oneOffs).toBe(0);
  });
  it("does not count the rent twice when it is paid", () => {
    const paid = pay({ kind: "rent", amountCents: cents(240_000), isRegular: true });
    expect(costsOf(MONDAY, 7, [rent], [paid])).toEqual({ shop: shopCostsFor([rent], 7), oneOffs: 0 });
  });
  it("does not count green, bags or postage again: they are in every bag that is sold", () => {
    const list = [pay({ kind: "green" }), pay({ kind: "bags_labels" }), pay({ kind: "postage" })];
    expect(costsOf(MONDAY, 7, [], list)).toEqual({ shop: 0, oneOffs: 0 });
  });
  it("never counts money that was not the shop's to spend", () => {
    const list = (["sales_tax", "income_tax", "owner_pay", "loan_payback"] as const).map((kind) =>
      pay({ kind }),
    );
    expect(costsOf(MONDAY, 7, [], list)).toEqual({ shop: 0, oneOffs: 0 });
    expect(costsOf(MONDAY, 7, [], [pay({ kind: "loan_interest" })]).oneOffs).toBe(14_860);
  });
  it("spreads a new roaster over the years it lasts, to the cent", () => {
    const roaster = pay({ kind: "equipment", amountCents: cents(1_825_000), paidOn: MONDAY, lastsYears: 10 });
    expect(costsOf(MONDAY, 7, [], [roaster]).shop).toBe(3_500); // 5.00 a day
    expect(costsOf(MONDAY, 3650, [], [roaster]).shop).toBe(1_825_000);
    expect(costsOf(addDays(MONDAY, 3650), 7, [], [roaster]).shop).toBe(0);
    // Bought on Wednesday: five days of that week.
    expect(costsOf(MONDAY, 7, [], [{ ...roaster, paidOn: addDays(MONDAY, 2) }]).shop).toBe(2_500);
  });
  it("changes the rent on the day it changes, and leaves old weeks alone", () => {
    const old = { ...rent, endsOn: day("2027-03-24") };
    const next = { ...rent, amountCents: cents(300_000), startsOn: day("2027-03-25") };
    const before = costsOf(addDays(MONDAY, -7), 7, [old, next], []).shop;
    const during = costsOf(MONDAY, 7, [old, next], []).shop;
    const after = costsOf(addDays(MONDAY, 7), 7, [old, next], []).shop;
    expect(before).toBe(shopCostsFor([rent], 7));
    expect(during).toBeGreaterThan(before);
    expect(during).toBeLessThan(after);
  });
  it("money that came back makes the week better", () => {
    expect(costsOf(MONDAY, 7, [], [pay({ amountCents: cents(-2_000) })]).oneOffs).toBe(-2_000);
  });
  it("four weeks are the same as 28 days, whatever was paid when", () => {
    const list = [
      pay({}),
      pay({ kind: "equipment", amountCents: cents(97_531), paidOn: day("2027-03-31"), lastsYears: 3 }),
      pay({ paidOn: day("2027-04-18"), amountCents: cents(3_333) }),
    ];
    const whole = costsOf(MONDAY, 28, [rent, wages], list);
    const parts = [0, 7, 14, 21].map((d) => costsOf(addDays(MONDAY, d), 7, [rent, wages], list));
    const total = (pick: (c: (typeof parts)[number]) => number) => parts.reduce((s, p) => s + pick(p), 0);
    expect(total((p) => p.oneOffs)).toBe(whole.oneOffs);
    expect(Math.abs(total((p) => p.shop) - whole.shop)).toBeLessThanOrEqual(2); // rounding, never dollars
  });
  it("takes the average of a year for a bill that jumps", () => {
    const bills = [500_00, ...Array.from({ length: 11 }, () => 200_00), 320_00].map(cents);
    expect(usualBill(bills)).toBe(21_000); // the oldest one falls out
    expect(usualBill([])).toBeNull();
  });
});

describe("a place that sent one number", () => {
  const website = { sales: cents(100_000), beans: cents(30_000), packaging: cents(3_000), bags: 48 };
  const here = { sales: cents(50_000), beans: cents(18_000), packaging: cents(1_500), bags: 22 };
  it("gets the shares of the places we know", () => {
    expect(estimateFromTotal(cents(75_000), [website, here])).toEqual({
      beans: 24_000,
      packaging: 2_250,
      bags: 35,
    });
  });
  it("says so when there is nothing to go by", () => {
    expect(estimateFromTotal(cents(75_000), [])).toBeNull();
    expect(estimateFromTotal(cents(0), [website])).toEqual({ beans: 0, packaging: 0, bags: 0 });
  });
});
