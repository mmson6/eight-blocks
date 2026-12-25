import { describe, expect, it } from "vitest";
import { type Cents, cents } from "../shared/money";
import { plainDate } from "../shared/plain-date";
import type { CashPlan } from "./cash";
import type { GreenPlan } from "./green";
import {
  bagsForShopTitle,
  cashTitle,
  goalTitle,
  greenTitle,
  monthTitle,
  putAsideTitle,
  salesTitle,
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
});
