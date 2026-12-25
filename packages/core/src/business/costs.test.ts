import { describe, expect, it } from "vitest";
import { cents } from "../shared/money";
import { addDays, plainDate } from "../shared/plain-date";
import { costInTime, costsOf, type DatedCost, type Payment, usualBill } from "./costs";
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

describe("a bill that differs each time", () => {
  const power: DatedCost = { name: "Power", amountCents: cents(30_000), every: "month", ...always };
  const bill = (on: string, amount: number) => ({ on: day(on), cents: cents(amount) });

  it("counts as typed until the third bill, and then with their average, from that day on", () => {
    const two = [bill("2027-01-12", 20_000), bill("2027-02-12", 26_000)];
    expect(costInTime(power, two)).toEqual([power]);
    const three = costInTime(power, [...two, bill("2027-03-12", 32_000)]);
    expect(three.map((c) => [c.amountCents, c.startsOn, c.endsOn])).toEqual([
      [30_000, null, "2027-03-11"],
      [26_000, "2027-03-12", null],
    ]);
    // A dear month moves the weeks after it, and none before.
    const four = costInTime(power, [...two, bill("2027-03-12", 32_000), bill("2027-04-12", 50_000)]);
    const week = (list: readonly DatedCost[], on: string) => costsOf(day(on), 7, list, []).shop;
    expect(week(four, "2027-03-22")).toBe(week(three, "2027-03-22"));
    expect(week(four, "2027-04-12")).toBeGreaterThan(week(three, "2027-04-12"));
  });
  it("makes no new line for the same average, and none after the end", () => {
    const same = ["01", "02", "03", "04", "05"].map((m) => bill(`2027-${m}-12`, 30_000));
    expect(costInTime(power, same)).toEqual([power]);
    const ended = { ...power, endsOn: day("2027-03-31") };
    const list = costInTime(ended, [
      ...same.slice(0, 2),
      bill("2027-03-12", 45_000),
      bill("2027-04-12", 90_000),
    ]);
    expect(list.map((c) => [c.amountCents, c.endsOn])).toEqual([
      [30_000, "2027-03-11"],
      [35_000, "2027-03-31"],
    ]);
  });
  it("begins with the average when the bills are older than the first day", () => {
    const from = { ...power, startsOn: day("2027-04-01") };
    const list = costInTime(
      from,
      ["01", "02", "03"].map((m) => bill(`2027-${m}-12`, 24_000)),
    );
    expect(list.map((c) => [c.amountCents, c.startsOn])).toEqual([[24_000, "2027-04-01"]]);
  });
});
