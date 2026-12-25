import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { type Cents, cents } from "../shared/money";
import { holds } from "../testing";
import {
  carrierPaid,
  type Entry,
  entry,
  labelBought,
  newBag,
  orderPaid,
  payoutSent,
  postagePaid,
  refundCameBack,
  refundPaid,
  stripeFee,
  taxPayoutSent,
} from "./entries";

const lines = (e: Entry) => Object.fromEntries(e.lines.map((l) => [l.account, l.amount]));
const c = cents;
const dana = {
  coffee: c(2200),
  ours: c(300),
  shipping: c(0),
  tax: c(33),
  commission: c(440),
  cardFee: c(65),
  taxFiledBy: "roastery",
} as const;

describe("the books, with the examples of ARCHITECTURE.md", () => {
  it("Dana's bag of Guji is paid", () => {
    expect(lines(orderPaid(dana))).toEqual({
      stripe_clearing: 1933,
      promo_expense: 300,
      roastery_payable: -1695,
      sales_tax_for_shops: -33,
      commission_revenue: -440,
      processing_fees: -65,
    });
  });

  it("the tax waits on our own account once we file it", () => {
    expect(lines(orderPaid({ ...dana, taxFiledBy: "hereabouts" }))).toMatchObject({ sales_tax_payable: -33 });
  });

  it("it was ground wrong, and she takes the money: everything goes back", () => {
    const back = refundPaid({
      coffee: c(2200),
      ours: c(300),
      tax: c(33),
      shipping: c(0),
      amount: c(1933),
      taxFiledBy: "roastery",
      undone: { commission: c(440), cardFee: c(65) },
      postageIsSpent: false,
    });
    expect(lines(back)).toEqual({
      stripe_clearing: -1933,
      promo_expense: -300,
      roastery_payable: 1695,
      sales_tax_for_shops: 33,
      commission_revenue: 440,
      processing_fees: 65,
    });
  });

  it("the shop did nothing wrong: we pay, tax included, and it keeps its sale", () => {
    const back = refundPaid({
      coffee: c(2200),
      ours: c(300),
      tax: c(33),
      shipping: c(550),
      amount: c(2483),
      taxFiledBy: "roastery",
      undone: null,
      postageIsSpent: true,
    });
    expect(lines(back)).toEqual({ stripe_clearing: -2483, promo_expense: -300, refund_expense: 2783 });
  });

  it("the postage goes back from where it waits, or whoever was at fault pays it", () => {
    const box = {
      coffee: c(4200),
      ours: c(0),
      tax: c(63),
      shipping: c(550),
      amount: c(4813),
      taxFiledBy: "roastery",
      undone: { commission: c(840), cardFee: c(161) },
    } as const;
    expect(lines(refundPaid({ ...box, postageIsSpent: false }))).toMatchObject({
      postage_payable: 550,
      roastery_payable: 3199,
    });
    expect(lines(refundPaid({ ...box, postageIsSpent: true }))).toMatchObject({ roastery_payable: 3749 });
    expect(lines(refundPaid({ ...box, undone: null, postageIsSpent: false }))).toMatchObject({
      postage_payable: 550,
      refund_expense: 4263,
    });
  });

  it("a new bag", () => {
    expect(lines(newBag(c(440), "commission_back"))).toEqual({
      commission_revenue: 440,
      roastery_payable: -440,
    });
    expect(lines(newBag(c(2200), "its_price"))).toEqual({ refund_expense: 2200, roastery_payable: -2200 });
  });

  it("a label: paid by the customer, dearer, cheaper, free for the customer", () => {
    const label = (price: number, paid: number, restIsOn: "roastery" | "platform") =>
      lines(labelBought({ price: c(price), paidByCustomer: c(paid), restIsOn }));
    expect(label(550, 550, "platform")).toEqual({ our_bank: -550, postage_payable: 550 });
    expect(label(610, 550, "platform")).toEqual({
      our_bank: -610,
      postage_payable: 550,
      postage_difference: 60,
    });
    expect(label(500, 550, "platform")).toEqual({
      our_bank: -500,
      postage_payable: 550,
      postage_difference: -50,
    });
    expect(label(550, 0, "roastery")).toEqual({ our_bank: -550, roastery_payable: 550 });
  });

  it("the small ones", () => {
    expect(lines(postagePaid(c(550)))).toEqual({ stripe_clearing: 550, postage_payable: -550 });
    expect(lines(payoutSent(c(20411)))).toEqual({ roastery_payable: 20411, stripe_clearing: -20411 });
    expect(lines(taxPayoutSent(c(300)))).toEqual({ sales_tax_for_shops: 300, stripe_clearing: -300 });
    expect(lines(stripeFee(c(226)))).toEqual({ processing_fees: 226, stripe_clearing: -226 });
    expect(lines(refundCameBack(c(1933)))).toEqual({ stripe_clearing: 1933, owed_to_customers: -1933 });
    expect(lines(carrierPaid(c(4263)))).toEqual({ our_bank: 4263, carrier_claims: -4263 });
  });

  it("refuses an entry that does not balance", () => {
    expect(() => entry("correction", { our_bank: 100, dispute_costs: -99 })).toThrow("off by 1");
  });

  it("balances for any order and any refund", () => {
    const amount = (max: number) => fc.integer({ min: 0, max });
    holds(
      [
        amount(50_000),
        amount(2_000),
        amount(5_000),
        amount(3_000),
        amount(5_000),
        amount(1_000),
        fc.boolean(),
        fc.boolean(),
      ],
      (coffee, ours, tax, shipping, commission, cardFee, undone, spent) => {
        const o = { coffee, ours, tax, shipping } as Record<"coffee" | "ours" | "tax" | "shipping", Cents>;
        const fees = { commission: c(commission), cardFee: c(cardFee) };
        for (const taxFiledBy of ["roastery", "hereabouts"] as const) {
          const all = [
            orderPaid({ ...o, ...fees, taxFiledBy }),
            refundPaid({
              ...o,
              amount: c(coffee - ours + tax + shipping),
              taxFiledBy,
              undone: undone ? fees : null,
              postageIsSpent: spent,
            }),
          ];
          for (const e of all) expect(e.lines.reduce<number>((sum, l) => sum + l.amount, 0)).toBe(0);
        }
      },
    );
  });
});
