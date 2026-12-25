import { describe, expect, it } from "vitest";
import { type BookedLine, moneyMove } from "./ledger";

const line = (account: string, cents: number, shop: string | null = null): BookedLine => ({
  account,
  cents,
  shop,
});
const DOOR = "Blue Door Roasters";

describe("the books in words", () => {
  it("say what came in, and whose it is now", () => {
    const paid = [
      line("stripe_clearing", 1933),
      line("promo_expense", 300),
      line("roastery_payable", -1666, DOOR),
      line("sales_tax_for_shops", -33, DOOR),
      line("commission_revenue", -440),
      line("processing_fees", -94),
    ];
    expect(moneyMove({ kind: "order_paid", lines: paid })).toEqual({
      what: "Customer paid",
      inCents: 1933,
      outCents: 0,
      where: "Stripe balance",
      parts: "Blue Door Roasters $16.66, ours $1.40, card fee $0.94, sales tax $0.33",
    });
    const back = paid.map((l) => ({ ...l, cents: -l.cents }));
    expect(moneyMove({ kind: "refund", lines: back })).toEqual({
      what: "Refund",
      inCents: 0,
      outCents: 1933,
      where: "Stripe balance",
      parts: "Blue Door Roasters $16.66, our cost $1.40, card fee $0.94, sales tax $0.33",
    });
  });

  it("say who paid for what went out", () => {
    const refund = [line("stripe_clearing", -2377), line("refund_expense", 2377)];
    expect(moneyMove({ kind: "refund", lines: refund })).toMatchObject({
      outCents: 2377,
      parts: "our cost $23.77",
    });
    const label = [line("our_bank", -900), line("postage_payable", 850), line("postage_difference", 50)];
    expect(moneyMove({ kind: "label", lines: label })).toMatchObject({
      outCents: 900,
      where: "Our bank",
      parts: "the postage $8.50, our cost $0.50",
    });
  });

  it("move money between our own pockets, and into nobody\u2019s", () => {
    const home = [line("our_bank", 500), line("stripe_clearing", -500)];
    expect(moneyMove({ kind: "to_our_bank", lines: home })).toEqual({
      what: "To our own bank",
      inCents: 500,
      outCents: 500,
      where: "Stripe balance to Our bank",
      parts: "",
    });
    const bag = [line("refund_expense", 1666), line("roastery_payable", -1666, DOOR)];
    expect(moneyMove({ kind: "new_bag", lines: bag })).toEqual({
      what: "New bag",
      inCents: 0,
      outCents: 0,
      where: "Only in our books",
      parts: "Blue Door Roasters gets $16.66, our cost $16.66",
    });
  });
});
