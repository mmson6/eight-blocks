import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { type Cents, cents } from "../shared/money";
import { holds } from "../testing";
import { cardFees } from "./card-fee";
import { type DiscountRule, firstOrderDiscount } from "./first-order";

const three: DiscountRule = {
  id: "rule",
  code: "FIRST_AT_ROASTERY_3",
  amount: cents(300),
  percentBps: null,
  onlyOurCustomers: true,
  atMostOurFee: true,
};
const dana = {
  coffee: cents(2200),
  fee: cents(440),
  acquisition: "platform",
  orderSeq: "first",
  hadItBefore: false,
} as const;

describe("$3.00 off the first order at each roaster", () => {
  it("comes off once, and only for customers we brought", () => {
    expect(firstOrderDiscount(three, dana)).toBe(300);
    expect(firstOrderDiscount(three, { ...dana, orderSeq: "repeat" })).toBe(0);
    expect(firstOrderDiscount(three, { ...dana, hadItBefore: true })).toBe(0);
    expect(firstOrderDiscount(three, { ...dana, acquisition: "roastery" })).toBe(0);
    expect(firstOrderDiscount(null, dana)).toBe(0);
  });

  it("is never more than what we earn on the order", () => {
    expect(firstOrderDiscount(three, { ...dana, fee: cents(180) })).toBe(180);
    expect(firstOrderDiscount(three, { ...dana, fee: cents(0) })).toBe(0);
    expect(firstOrderDiscount({ ...three, atMostOurFee: false }, { ...dana, fee: cents(0) })).toBe(300);
    expect(firstOrderDiscount({ ...three, atMostOurFee: false }, { ...dana, coffee: cents(250) })).toBe(250);
  });

  it("can be a share of the coffee, and can be for everybody", () => {
    const tenth: DiscountRule = { ...three, amount: null, percentBps: 1000, onlyOurCustomers: false };
    expect(firstOrderDiscount(tenth, dana)).toBe(220);
    expect(firstOrderDiscount({ ...tenth, atMostOurFee: false }, { ...dana, acquisition: "roastery" })).toBe(
      220,
    );
  });
});

describe("the card fee of one payment", () => {
  const rate = { rateBps: 290, fixed: cents(30) };

  it("splits Dana's $67.46 between two roasters", () => {
    expect(cardFees(rate, [cents(1933), cents(4813)])).toEqual([65, 161]);
  });

  it("takes nothing from a payment of nothing", () => {
    expect(cardFees(rate, [cents(0), cents(0)])).toEqual([0, 0]);
    expect(cardFees(rate, [])).toEqual([]);
    expect(() => cardFees(rate, [cents(-1)])).toThrow(RangeError);
  });

  it("always adds up to the fee of the whole payment", async () => {
    await holds(
      [fc.array(fc.integer({ min: 0, max: 200_000 }), { minLength: 1, maxLength: 8 })],
      (totals) => {
        const parts = cardFees(rate, totals as Cents[]);
        const all = totals.reduce((a, b) => a + b, 0);
        const whole = all === 0 ? 0 : Math.floor((all * 290 + 300_000) / 10_000 + 0.5);
        expect(parts.reduce<number>((a, b) => a + b, 0)).toBe(whole);
        expect(Math.min(...parts)).toBeGreaterThanOrEqual(0);
      },
    );
  });
});
