import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { cents } from "../shared/money";
import {
  type FeesBack,
  feesBackFor,
  type GivenBefore,
  NOTHING_BEFORE,
  type PaidOrder,
  postageBackFor,
  type RefundParts,
  refundFor,
} from "./refund";

const order = (coffee: number, paidByUs: number, tax: number, shipping = 0): PaidOrder => ({
  coffee: cents(coffee),
  paidByUs: cents(paidByUs),
  tax: cents(tax),
  shipping: cents(shipping),
});

/** The rows of `refund` so far. */
const after = (before: GivenBefore, r: RefundParts, fees?: FeesBack): GivenBefore => ({
  coffee: cents(before.coffee + r.coffee),
  ours: cents(before.ours + r.ours),
  tax: cents(before.tax + r.tax),
  postage: cents(before.postage + r.shipping),
  undone: fees
    ? {
        coffee: cents(before.undone.coffee + r.coffee),
        commission: cents(before.undone.commission + fees.commission),
        cardFee: cents(before.undone.cardFee + fees.cardFee),
      }
    : before.undone,
});
const given = (...refunds: readonly RefundParts[]): GivenBefore =>
  refunds.reduce((sum, r) => after(sum, r), NOTHING_BEFORE);
const only = (coffee: number): GivenBefore => ({ ...NOTHING_BEFORE, coffee: cents(coffee) });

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
    const second = refundFor(pink, cents(2100), { postageToo: true, before: given(first) });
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
      before: given(first),
    });
    expect(second.shipping).toBe(0);
    expect(first.amount + second.amount).toBe(4200 + 63 + 550);
    const tooMuch = { ...NOTHING_BEFORE, postage: cents(551) };
    expect(() => refundFor(pink, cents(2100), { postageToo: true, before: tooMuch })).toThrow(RangeError);
  });

  it("a parcel that became a pickup gets its postage back, and the coffee stays sold", () => {
    const pink = order(4200, 0, 63, 550);
    expect(postageBackFor(pink)).toEqual({ coffee: 0, ours: 0, tax: 0, shipping: 550, amount: 550 });
    expect(postageBackFor(pink, { postage: cents(550) }).amount).toBe(0);
  });

  it("splits our discount between the bags by their price", () => {
    const two = order(4200, 300, 63);
    const guji = refundFor(two, cents(2200), { postageToo: false });
    const brazil = refundFor(two, cents(2000), { postageToo: false, before: given(guji) });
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
        const b = refundFor(paid, cents(whole - first), { postageToo: false, before: given(a) });
        expect(a.amount + b.amount).toBe(whole - ours + tax);
        expect(Math.min(a.amount, b.amount)).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it("adds up when the price has changed in between, or our own three dollars went back without a bag", () => {
    // One coffee was swapped for a cheaper one, and $3.00 went back. Then the other for one that costs $3.00 more, which we pay.
    const first = refundFor(order(6300, 300, 95), cents(300), { postageToo: false });
    const dearer = order(6600, 600, 95);
    const rest = refundFor(dearer, cents(6300), { postageToo: false, before: given(first) });
    expect(first.ours + rest.ours).toBe(600);
    expect(first.amount + rest.amount).toBe(6600 - 600 + 95);
    // The first-order discount was missing at the checkout, so $3.00 went back later. That was no coffee and had no tax in it.
    const late: RefundParts = {
      coffee: cents(300),
      ours: cents(0),
      tax: cents(0),
      shipping: cents(0),
      amount: cents(300),
    };
    const all = refundFor(order(2200, 0, 33), cents(1900), { postageToo: false, before: given(late) });
    expect(late.amount + all.amount).toBe(2233);
  });

  it("adds up for any bags in any order, whatever the price does in between", () => {
    const amount = fc.integer({ min: 1, max: 3000 });
    void fc.assert(
      fc.property(
        fc.array(fc.record({ part: amount, dearer: fc.integer({ min: 0, max: 500 }) }), {
          minLength: 1,
          maxLength: 6,
        }),
        fc.double({ min: 0, max: 0.9, noNaN: true }),
        fc.integer({ min: 0, max: 200 }),
        (steps, discount, tax) => {
          let coffee = steps.reduce((sum, s) => sum + s.part, 0);
          let paidByUs = Math.floor(coffee * discount);
          const theyPaid = coffee - paidByUs + tax;
          let before = NOTHING_BEFORE;
          let back = 0;
          for (const s of steps) {
            coffee += s.dearer;
            paidByUs += s.dearer;
            const isLast = s === steps.at(-1);
            const part = isLast ? coffee - before.coffee : s.part;
            const r = refundFor(order(coffee, paidByUs, tax), cents(part), { postageToo: false, before });
            before = after(before, r);
            back += r.amount;
          }
          expect(back).toBe(theyPaid);
          expect(before).toMatchObject({ coffee, ours: paidByUs, tax });
        },
      ),
    );
  });

  it("costs the shop what it got for the bag, not the price on the shelf", () => {
    const dana = { coffee: cents(2200), commission: cents(440), cardFee: cents(65) };
    expect(feesBackFor(dana, cents(2200))).toEqual({ commission: 440, cardFee: 65, fromPayout: 1695 });
    const two = { coffee: cents(4200), commission: cents(420), cardFee: cents(141) };
    const first = feesBackFor(two, cents(2100));
    const one = refundFor(order(4200, 0, 63), cents(2100), { postageToo: false });
    const second = feesBackFor(two, cents(2100), after(NOTHING_BEFORE, one, first));
    expect(first.fromPayout + second.fromPayout).toBe(4200 - 420 - 141);
    // The first bag was not to their taste, and we paid it. The shop keeps that sale, and gets its fees for the other one only.
    expect(feesBackFor(two, cents(2100), given(one))).toEqual(first);
    const undone = { ...NOTHING_BEFORE.undone, coffee: cents(2200) };
    expect(() => feesBackFor(two, cents(2100), { undone })).toThrow(RangeError);
  });

  it("never gives back the same bag twice", () => {
    const pink = order(4200, 0, 63);
    expect(() => refundFor(pink, cents(4300), { postageToo: false })).toThrow(RangeError);
    expect(() => refundFor(pink, cents(2100), { postageToo: false, before: only(2200) })).toThrow(RangeError);
    expect(() => refundFor(pink, cents(0), { postageToo: false })).toThrow("not refunded yet");
    expect(() => refundFor(pink, cents(100), { postageToo: false, before: only(-1) })).toThrow(
      "not refunded yet",
    );
    expect(() => postageBackFor(order(4200, 0, 63, 550), { postage: cents(-1) })).toThrow(
      "More postage went back",
    );
    expect(() => postageBackFor(order(4200, 0, 63, 550), { postage: cents(551) })).toThrow(
      "More postage went back",
    );
  });
});
