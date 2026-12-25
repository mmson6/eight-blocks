import { describe, expect, it } from "vitest";
import { cents } from "../shared/money";
import { keptOf, monthHere } from "./keep";

// The numbers that stand on Web 6.1 and 6.2: a $22 bag, 80 orders a month, half of them by their own customers.
const rates = { own: 0, first: 2500, repeat: 1000 };
const card = { rateBps: 290, fixed: cents(30) };

describe("what a shop keeps", () => {
  it("of a $22 bag", () => {
    expect(keptOf(cents(2200), rates.own, card)).toEqual({ commission: 0, cardFee: 94, kept: 2106 });
    expect(keptOf(cents(2200), rates.repeat, card).kept).toBe(1886);
    expect(keptOf(cents(2200), rates.first, card).kept).toBe(1556);
  });

  it("in a month", () => {
    const m = monthHere({ price: cents(2200), orders: 80, ownBps: 5000 }, rates, card);
    expect(m.orders).toEqual({ own: 40, repeat: 28, first: 12 });
    expect(m).toMatchObject({
      sales: 176000,
      commission: 12760,
      commissionBps: 725,
      cardFees: 7520,
      toBank: 155720,
    });
    expect(m.sales - m.commission - m.cardFees).toBe(m.toBank);
  });

  it("takes no half orders, and no share above all of them", () => {
    const month =
      (orders: number, ownBps = 5000) =>
      () =>
        monthHere({ price: cents(2200), orders, ownBps }, rates, card);
    expect(month(-1)).toThrow("counted in whole numbers");
    expect(month(1.5)).toThrow("counted in whole numbers");
    expect(month(80, 10_001)).toThrow("basis points");
  });

  it("counts every order once, whatever the shares are", () => {
    for (const orders of [0, 1, 7, 33, 400]) {
      for (const ownBps of [0, 500, 3300, 10_000]) {
        const m = monthHere({ price: cents(1900), orders, ownBps }, rates, card);
        expect(m.orders.own + m.orders.first + m.orders.repeat).toBe(orders);
        expect(Math.min(m.orders.own, m.orders.first, m.orders.repeat)).toBeGreaterThanOrEqual(0);
        expect(m.sales - m.commission - m.cardFees).toBe(m.toBank);
      }
    }
    expect(monthHere({ price: cents(1900), orders: 0, ownBps: 0 }, rates, card).commissionBps).toBe(0);
    expect(() => monthHere({ price: cents(1900), orders: 1.5, ownBps: 0 }, rates, card)).toThrow(RangeError);
  });
});
