import { describe, expect, it } from "vitest";
import { type Cents, cents } from "../shared/money";
import { plainDate } from "../shared/plain-date";
import type { CashPlan } from "./cash";
import type { GreenPlan } from "./green";
import {
  aheadTitle,
  bagsForShopTitle,
  bagTitle,
  cashTitle,
  expectTitle,
  goalTitle,
  greenTitle,
  monthTitle,
  peopleTitle,
  putAsideTitle,
  salesTitle,
  seasonTitle,
  taxTitle,
  weekTitle,
} from "./titles";

const d = plainDate;
const usd = (dollars: number): Cents => cents(dollars * 100);
const THURSDAY = d("2027-04-15");

describe("the title is the answer", () => {
  it("a good week, an even one, one that cost money, and one with a gap", () => {
    expect(weekTitle(usd(1007))).toBe("You kept $1,007 last week");
    expect(weekTitle(usd(-4))).toBe("Last week came out even");
    expect(weekTitle(usd(-212))).toBe("Last week cost you $212"); // Web 15.12
    expect(weekTitle(usd(480), { complete: false })).toBe("You kept at least $480 last week");
    expect(weekTitle(usd(-90), { complete: false })).toBe("Last week is not complete yet");
  });
  it("a month", () => {
    expect(monthTitle("March", usd(3731))).toBe("March left you $3,731");
    expect(monthTitle("July", usd(-310))).toBe("July cost you $310");
  });
  it("sales against last year, also when there is no last year", () => {
    expect(salesTitle(usd(120), usd(100))).toBe("Sales are up 20% on a year ago");
    expect(salesTitle(usd(92), usd(100))).toBe("Sales are down 8% on a year ago");
    expect(salesTitle(usd(101), usd(100))).toBe("Sales are where they were a year ago");
    expect(salesTitle(usd(101), null)).toBe("What you sold, week by week");
  });
  it("the goal, before and after", () => {
    expect(goalTitle(usd(932), usd(1200))).toBe("$268 a week to go");
    expect(goalTitle(usd(1215), usd(1200))).toBe("You are there: $1,215 a week");
  });
  it("the bank: enough, tight, short", () => {
    const plan = (lowest: number, under: boolean): CashPlan => ({
      days: [],
      lowest: { on: d("2027-05-01"), balance: usd(lowest) },
      underFloorOn: under ? d("2027-05-01") : null,
      end: usd(0),
    });
    expect(cashTitle(plan(4000, false))).toBe("Enough on every day");
    expect(cashTitle(plan(1830, true))).toBe("Enough, but May 1 is tight");
    expect(cashTitle(plan(-640, true))).toBe("On May 1 you are $640 short");
  });
  it("green coffee: this week, today, too late, not yet", () => {
    const coffee = (name: string, orderBy: string | null, state: GreenPlan["state"] = "soon") => ({
      name,
      plan: {
        runsOutOn: null,
        orderBy: orderBy ? d(orderBy) : null,
        state,
        suggestLb: 0,
        suggestCents: usd(0),
      },
    });
    const guji = coffee("Guji", "2027-04-19");
    const brazil = coffee("Brazil", "2027-04-30", "fine");
    expect(greenTitle([brazil, guji], THURSDAY)).toBe("Order Guji by Monday");
    expect(greenTitle([guji], d("2027-04-19"))).toBe("Order Guji today");
    expect(greenTitle([brazil], THURSDAY)).toBe("Nothing to order before Apr 30");
    expect(greenTitle([brazil, coffee("Decaf", "2027-04-01", "late")], THURSDAY)).toBe(
      "Decaf runs out before a new bag can be here",
    );
    expect(greenTitle([coffee("House", null, "fine")], THURSDAY)).toBe("Nothing to order");
  });
  it("sales tax: before, on the day, after, filed, and nothing to pay", () => {
    const due = d("2027-04-20");
    expect(taxTitle(usd(457), due, THURSDAY, false)).toBe("$457, due on Tuesday");
    expect(taxTitle(usd(457), due, d("2027-04-01"), false)).toBe("$457, due on Apr 20");
    expect(taxTitle(usd(457), due, due, false)).toBe("$457, due today");
    expect(taxTitle(usd(457), due, d("2027-04-22"), false)).toBe("$457 was due on Apr 20. File it today");
    expect(taxTitle(usd(0), due, THURSDAY, false)).toBe("Nothing to pay, but the form is due on Tuesday");
    expect(taxTitle(usd(0), due, d("2027-04-22"), false)).toBe("The form was due on Apr 20. File it today");
    expect(taxTitle(usd(457), due, THURSDAY, true)).toBe("$457, filed");
  });
  it("income tax and the bags that pay for the shop", () => {
    expect(putAsideTitle(usd(252))).toBe("Put $252 aside this week");
    expect(putAsideTitle(usd(252), true)).toBe("$252 is put aside for this week");
    expect(putAsideTitle(usd(0))).toBe("Nothing to put aside this week");
    expect(bagsForShopTitle(49, 114)).toBe("49 bags a week pay for the shop");
    expect(bagsForShopTitle(49, 40.4)).toBe("The shop needs 49 bags a week, and you sell about 40");
  });
  it("who comes back: the group that does it most, as people say a share", () => {
    const curve = (by: "card" | "website" | "hereabouts", ...points: (number | null)[]) => ({ by, points });
    expect(peopleTitle([])).toBe("Who comes back");
    expect(peopleTitle([curve("card", null)])).toBe("Who comes back");
    // The last month that is known counts, not the first.
    expect(peopleTitle([curve("card", 100, 80, 61, null), curve("website", 100, 70, 42)])).toBe(
      "Three of five who scan your card come back",
    );
    expect(peopleTitle([curve("website", 100, 34)])).toBe("One of three who find your website come back");
    expect(peopleTitle([curve("hereabouts", 48)])).toBe("Half of those who come from Hereabouts come back");
    expect(peopleTitle([curve("card", 100)])).toBe("All of those who scan your card come back");
    expect(peopleTitle([curve("card", 6)])).toBe("One of twenty who scan your card come back");
    expect(peopleTitle([curve("card", 1)])).toBe("Hardly any of those who scan your card come back");
  });
  it("what a bag leaves, from the least to the most", () => {
    expect(bagTitle([])).toBe("What each bag leaves");
    expect(bagTitle([cents(1180), cents(1420), cents(960)])).toBe("Each bag leaves you $9 to $15");
    expect(bagTitle([usd(12)])).toBe("Each bag leaves you $12");
    expect(bagTitle([cents(-150), usd(3)])).toBe("Each bag leaves you −$2 to $3");
  });
  it("the weeks ahead: what cannot wait, and how the bank looks", () => {
    const by = (count: number, on: string) => ({ count, on: d(on) });
    expect(expectTitle(148)).toBe("Expect about 148 bags next week");
    expect(aheadTitle(null, 0, THURSDAY)).toBe("Nothing that cannot wait");
    expect(aheadTitle(null, 1, THURSDAY)).toBe("One tight day ahead");
    expect(aheadTitle(null, 3, THURSDAY)).toBe("3 tight weeks ahead");
    expect(aheadTitle(by(1, "2027-04-20"), 0, THURSDAY)).toBe("One thing by Tuesday");
    expect(aheadTitle(by(2, "2027-04-20"), 1, THURSDAY)).toBe("Two things by Tuesday, one tight day");
    // A week from today has today's name, so the date says it.
    expect(aheadTitle(by(6, "2027-04-22"), 0, THURSDAY)).toBe("6 things by Apr 22");
  });
  it("a season: the best month next to an average one", () => {
    const year = (december: number) => [
      ...Array.from({ length: 11 }, (_, i) => ({
        month: `2026-${String(i + 1).padStart(2, "0")}`,
        bags: 100,
      })),
      { month: "2026-12", bags: december },
    ];
    const title = (december: number) => seasonTitle(year(december), 100);
    expect([200, 160, 135, 128, 120, 110, 102].map(title)).toEqual([
      "December sells about twice as much",
      "December sells over half as much again",
      "December sells over a third more",
      "December sells a quarter more",
      "December sells a fifth more",
      "December sells 10% more",
      "Every month sells about the same",
    ]);
    expect(seasonTitle(year(100), 0)).toBe("Every month sells about the same");
  });
});
