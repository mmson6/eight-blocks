import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { type Cents, cents } from "../shared/money";
import { holds } from "../testing";
import {
  ACCOUNTS_OF_A_SHOP,
  byTheirBank,
  carrierPaid,
  disputeMoved,
  type Entry,
  entry,
  invoicePaid,
  invoiceTakenBack,
  labelBought,
  labelCorrected,
  newBag,
  newBagOnUs,
  onUsInstead,
  orderPaid,
  payoutSent,
  pointsCounted,
  postagePaid,
  priceDifference,
  refundCameBack,
  refundOtherWay,
  refundPaid,
  reversed,
  stripeFee,
  taxPayoutSent,
  wentToOurBank,
} from "./entries";

const lines = (e: Entry) => Object.fromEntries(e.lines.map((l) => [l.account, l.amount]));
/** What stands on each account after all of them. */
const after = (...entries: readonly Entry[]): Record<string, number> => {
  const sums: Record<string, number> = {};
  for (const l of entries.flatMap((e) => e.lines)) sums[l.account] = (sums[l.account] ?? 0) + l.amount;
  return Object.fromEntries(Object.entries(sums).filter(([, amount]) => amount !== 0));
};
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
    expect(lines(orderPaid({ ...dana, taxFiledBy: "eightblocks" }))).toMatchObject({
      sales_tax_payable: -33,
    });
  });

  describe("an invoice that a business pays here", () => {
    const studio = {
      coffee: c(6200),
      tax: c(93),
      fee: c(620),
      cardFee: c(212),
      taxFiledBy: "roastery",
    } as const;
    it("gives the roaster its part at once, less our commission and the fee of the card", () => {
      expect(lines(invoicePaid(studio))).toEqual({
        stripe_clearing: 6293,
        roastery_payable: -5368,
        sales_tax_for_shops: -93,
        commission_revenue: -620,
        processing_fees: -212,
      });
    });
    it("is the roaster's loss when a bank takes the money back, and we keep nothing of it", () => {
      const all = after(invoicePaid(studio), disputeMoved(c(-6293)), invoiceTakenBack(studio));
      expect(all).toEqual({});
      expect([invoicePaid(studio).kind, invoiceTakenBack(studio).kind]).toEqual(["invoice_paid", "dispute"]);
    });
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
      postageSpent: c(0),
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
      postageSpent: c(550),
    });
    expect(lines(back)).toEqual({ stripe_clearing: -2483, promo_expense: -300, refund_expense: 2783 });
  });

  // 184 points are $3.68. They were a debt of ours since the day they arrived, so using them costs nothing anymore.
  const withPoints = { ...dana, ours: c(668), pointsWorth: c(368) };
  it("points pay a part: the debt gets smaller, and only the $3.00 are a cost of today", () => {
    expect(lines(pointsCounted(c(368)))).toEqual({ promo_expense: 368, points_liability: -368 });
    expect(pointsCounted(c(368)).kind).toBe("points_counted");
    // 2200 - 668 + 33 = 1565 from the card. The shop gets the same as without points.
    expect(lines(orderPaid(withPoints))).toEqual({
      stripe_clearing: 1565,
      promo_expense: 300,
      points_liability: 368,
      roastery_payable: -1695,
      sales_tax_for_shops: -33,
      commission_revenue: -440,
      processing_fees: -65,
    });
    expect(after(pointsCounted(c(368)), orderPaid(withPoints)).points_liability).toBeUndefined();
  });
  it("money back for an order with points: she has them again, whoever pays for it", () => {
    const part = {
      coffee: c(2200),
      ours: c(668),
      pointsWorth: c(368),
      tax: c(33),
      shipping: c(0),
      amount: c(1565),
      taxFiledBy: "roastery",
      postageSpent: c(0),
    } as const;
    const undone = refundPaid({ ...part, undone: { commission: c(440), cardFee: c(65) } });
    expect(after(orderPaid(withPoints), undone)).toEqual({});
    expect(undone.kind).toBe("refund");
    const onUs = refundPaid({ ...part, undone: null });
    expect(lines(onUs)).toEqual({
      stripe_clearing: -1565,
      promo_expense: -300,
      points_liability: -368,
      refund_expense: 2233,
    });
    expect(onUs.kind).toBe("refund");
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
    expect(lines(refundPaid({ ...box, postageSpent: c(0) }))).toMatchObject({
      postage_payable: 550,
      roastery_payable: 3199,
    });
    expect(lines(refundPaid({ ...box, postageSpent: c(550) }))).toMatchObject({ roastery_payable: 3749 });
    expect(lines(refundPaid({ ...box, undone: null, postageSpent: c(0) }))).toMatchObject({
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

  it("a box that the mail has measured: more is on us, and less comes back to us", () => {
    const more = labelCorrected(c(140));
    expect([more.kind, lines(more)]).toEqual([
      "label_corrected",
      { our_bank: -140, postage_difference: 140 },
    ]);
    expect(lines(labelCorrected(c(-40)))).toEqual({ our_bank: 40, postage_difference: -40 });
  });

  it("the small ones", () => {
    expect(lines(postagePaid(c(550)))).toEqual({ stripe_clearing: 550, postage_payable: -550 });
    expect(lines(payoutSent(c(20411)))).toEqual({ roastery_payable: 20411, stripe_clearing: -20411 });
    expect(lines(taxPayoutSent(c(300)))).toEqual({ sales_tax_for_shops: 300, stripe_clearing: -300 });
    expect(lines(stripeFee(c(226)))).toEqual({ processing_fees: 226, stripe_clearing: -226 });
    expect(lines(refundCameBack(c(1933)))).toEqual({ stripe_clearing: 1933, owed_to_customers: -1933 });
    expect(lines(refundOtherWay(c(1933)))).toEqual({ owed_to_customers: 1933, our_bank: -1933 });
    expect(lines(carrierPaid(c(4263)))).toEqual({ our_bank: 4263, carrier_claims: -4263 });
  });

  const box = {
    coffee: c(4200),
    ours: c(300),
    tax: c(63),
    shipping: c(550),
    amount: c(4513),
    taxFiledBy: "roastery",
    postageSpent: c(550),
  } as const;
  const undone = { commission: c(840), cardFee: c(161) };

  it("each movement has its name, and the pages say it in words", () => {
    const one = c(100);
    const money = { ...box, undone };
    expect(
      [
        orderPaid(dana),
        refundPaid(money),
        refundCameBack(one),
        refundOtherWay(one),
        newBag(one, "its_price"),
        postagePaid(one),
        labelBought({ price: one, paidByCustomer: one, restIsOn: "platform" }),
        payoutSent(one),
        taxPayoutSent(one),
        disputeMoved(one),
        byTheirBank(refundPaid(money)),
        onUsInstead([]),
        newBagOnUs(one, c(0)),
        priceDifference(one),
        wentToOurBank(one),
        stripeFee(one),
        carrierPaid(one),
      ].map((e) => e.kind),
    ).toEqual([
      "order_paid",
      "refund",
      "refund_came_back",
      "refund_other_way",
      "new_bag",
      "postage_paid",
      "label",
      "payout",
      "tax_payout",
      "dispute",
      "dispute",
      "correction",
      "correction",
      "price_difference",
      "to_our_bank",
      "stripe_fee",
      "carrier_paid",
    ]);
    expect(ACCOUNTS_OF_A_SHOP).toEqual(["roastery_payable", "sales_tax_for_shops"]);
  });

  it("our own money goes to our bank, and what did not happen is turned round", () => {
    expect(lines(wentToOurBank(c(50_000)))).toEqual({ our_bank: 50_000, stripe_clearing: -50_000 });
    const sent = payoutSent(c(20411));
    const back = reversed(sent, "correction");
    expect(back.kind).toBe("correction");
    expect(after(sent, back)).toEqual({});
  });

  it("a bank takes the money, and gives it back when we win", () => {
    const took = disputeMoved(c(-3433));
    expect(lines(took)).toEqual({ stripe_clearing: -3433, dispute_costs: 3433 });
    expect(after(took, disputeMoved(c(3433)))).toEqual({});
  });

  it("a dispute that we lost and the shop caused costs the shop what a refund would have cost it", () => {
    // The bank took the payment and 15 dollars more. The fee of the bank stays with us.
    const books = after(disputeMoved(c(-4513 - 1500)), byTheirBank(refundPaid({ ...box, undone })));
    expect(books).toEqual({
      ...after(refundPaid({ ...box, undone })),
      stripe_clearing: -6013,
      dispute_costs: 1500,
    });
    expect(books.roastery_payable).toBe(4200 - 840 - 161 + 550);
  });

  it("the shop was right after all: everything comes back to it, as if we had paid from the start", () => {
    const refund = refundPaid({ ...box, undone });
    const label = labelBought({ price: c(610), paidByCustomer: c(0), restIsOn: "roastery" });
    const books = after(refund, label, onUsInstead([refund, label]));
    expect(books).toEqual(
      after(
        refundPaid({ ...box, undone: null }),
        labelBought({ price: c(610), paidByCustomer: c(0), restIsOn: "platform" }),
      ),
    );
    expect(books.roastery_payable).toBeUndefined();
    // The same when we file the tax.
    const ours = refundPaid({ ...box, undone, taxFiledBy: "eightblocks" });
    expect(after(ours, onUsInstead([ours]))).toEqual(after(refundPaid({ ...box, undone: null })));
    // Nothing was taken from it, so nothing comes back.
    expect(onUsInstead([refundPaid({ ...box, undone: null })]).lines).toEqual([]);
  });

  it("a new bag that the shop gave for free, and now we buy it", () => {
    expect(lines(newBagOnUs(c(2200), c(0)))).toEqual({ refund_expense: 2200, roastery_payable: -2200 });
    // It had our commission back already. In the end it has the price once.
    const books = after(newBag(c(440), "commission_back"), newBagOnUs(c(2200), c(440)));
    expect(books).toEqual(lines(newBag(c(2200), "its_price")));
  });

  it("refuses an entry that does not balance", () => {
    expect(() => entry("correction", { our_bank: 100, dispute_costs: -99 })).toThrow("off by 1");
  });

  it("balances for any order and any refund", async () => {
    const amount = (max: number) => fc.integer({ min: 0, max });
    await holds(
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
        for (const taxFiledBy of ["roastery", "eightblocks"] as const) {
          const all = [
            orderPaid({ ...o, ...fees, taxFiledBy }),
            refundPaid({
              ...o,
              amount: c(coffee - ours + tax + shipping),
              taxFiledBy,
              undone: undone ? fees : null,
              postageSpent: spent ? o.shipping : c(0),
            }),
          ];
          for (const e of all) expect(e.lines.reduce<number>((sum, l) => sum + l.amount, 0)).toBe(0);
        }
      },
    );
  });
});
