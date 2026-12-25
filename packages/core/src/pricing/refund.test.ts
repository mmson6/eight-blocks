import { describe, expect, it } from "vitest";
import { cents } from "../shared/money";
import { feesBackFor, type PaidOrder, postageBackFor, refundFor } from "./refund";

const order = (coffee: number, paidByUs: number, tax: number, shipping = 0): PaidOrder => ({
  coffee: cents(coffee),
  paidByUs: cents(paidByUs),
  tax: cents(tax),
  shipping: cents(shipping),
});

describe("what a refund is made of", () => {
  it("gives back what was paid, and our $3.00 to us", () => {
    expect(refundFor(order(2200, 300, 33), cents(2200), { postageToo: false })).toEqual({
      coffee: 2200,
      ours: 300,
      tax: 33,
      shipping: 0,
      amount: 1933,
    });
  });

  it("one of two bags, without the postage, because the other bag was good", () => {
    const pink = order(4200, 0, 63, 550);
    const first = refundFor(pink, cents(2100), { postageToo: false });
    const second = refundFor(pink, cents(2100), { postageToo: true, coffeeBefore: cents(2100) });
    expect(first.amount).toBe(2132);
    // Both together are everything that was paid, to the cent.
    expect(first.amount + second.amount).toBe(4200 + 63 + 550);
  });

  it("nothing in the box was good: the postage comes back too", () => {
    expect(refundFor(order(1800, 300, 27, 550), cents(1800), { postageToo: true }).amount).toBe(2077);
  });

  it("gives the postage back once, also when two refunds ask for it", () => {
    const pink = order(4200, 0, 63, 550);
    const first = refundFor(pink, cents(2100), { postageToo: true });
    const second = refundFor(pink, cents(2100), {
      postageToo: true,
      coffeeBefore: cents(2100),
      postageBefore: first.shipping,
    });
    expect(second.shipping).toBe(0);
    expect(first.amount + second.amount).toBe(4200 + 63 + 550);
    expect(() => refundFor(pink, cents(2100), { postageToo: true, postageBefore: cents(551) })).toThrow(
      RangeError,
    );
  });

  it("a parcel that became a pickup gets its postage back, and the coffee stays sold", () => {
    const pink = order(4200, 0, 63, 550);
    expect(postageBackFor(pink)).toEqual({ coffee: 0, ours: 0, tax: 0, shipping: 550, amount: 550 });
    expect(postageBackFor(pink, cents(550)).amount).toBe(0);
  });

  it("splits our discount between the bags by their price", () => {
    const two = order(4200, 300, 63);
    const guji = refundFor(two, cents(2200), { postageToo: false });
    const brazil = refundFor(two, cents(2000), { postageToo: false, coffeeBefore: cents(2200) });
    expect(guji.ours + brazil.ours).toBe(300);
    expect(guji.tax + brazil.tax).toBe(63);
    expect(guji.amount + brazil.amount).toBe(4200 - 300 + 63);
  });

  it("adds up for every way to split an order", () => {
    for (const [whole, ours, tax] of [
      [4700, 300, 71],
      [6100, 668, 92],
      [1700, 300, 26],
    ] as const) {
      const paid = order(whole, ours, tax);
      for (let first = 100; first < whole; first += 100) {
        const a = refundFor(paid, cents(first), { postageToo: false });
        const b = refundFor(paid, cents(whole - first), { postageToo: false, coffeeBefore: cents(first) });
        expect(a.amount + b.amount).toBe(whole - ours + tax);
        expect(Math.min(a.amount, b.amount)).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it("costs the shop what it got for the bag, not the price on the shelf", () => {
    const dana = { coffee: cents(2200), commission: cents(440), cardFee: cents(65) };
    expect(feesBackFor(dana, cents(2200))).toEqual({ commission: 440, cardFee: 65, fromPayout: 1695 });
    const two = { coffee: cents(4200), commission: cents(420), cardFee: cents(141) };
    const first = feesBackFor(two, cents(2100));
    const second = feesBackFor(two, cents(2100), cents(2100));
    expect(first.fromPayout + second.fromPayout).toBe(4200 - 420 - 141);
    expect(() => feesBackFor(two, cents(2100), cents(2200))).toThrow(RangeError);
  });

  it("never gives back the same bag twice", () => {
    const pink = order(4200, 0, 63);
    expect(() => refundFor(pink, cents(4300), { postageToo: false })).toThrow(RangeError);
    expect(() => refundFor(pink, cents(2100), { postageToo: false, coffeeBefore: cents(2200) })).toThrow(
      RangeError,
    );
    expect(() => refundFor(pink, cents(0), { postageToo: false })).toThrow("not refunded yet");
    expect(() => refundFor(pink, cents(100), { postageToo: false, coffeeBefore: cents(-1) })).toThrow(
      "not refunded yet",
    );
    expect(() => postageBackFor(order(4200, 0, 63, 550), cents(-1))).toThrow("More postage went back");
    expect(() => postageBackFor(order(4200, 0, 63, 550), cents(551))).toThrow("More postage went back");
  });
});
