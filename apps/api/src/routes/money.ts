import type { PayoutOnPage } from "@eightblocks/adapters";
import type { App } from "@eightblocks/backend";
import {
  done,
  getPayouts,
  getPayoutYear,
  getStatement,
  type PayoutLine,
  sendPayoutAgain,
} from "@eightblocks/contracts";
import { plainDate } from "@eightblocks/core";
import * as w from "@eightblocks/words";
import type { Open } from "../open";
import { iso } from "../views";
import { atWork } from "./work";

// What a shop is paid (Web 9.1, 9.2). The door lets in owners, managers and accountants.

const lineOf = (p: PayoutOnPage): PayoutLine => ({
  id: p.id,
  from: p.from,
  until: p.until,
  orders: p.orders,
  coffeeCents: p.coffee,
  commissionCents: p.commission,
  cardFeesCents: p.cardFees,
  businessesCents: p.businesses,
  otherCents: p.other,
  cents: p.amount,
  status: p.status,
  arrivesOn: p.arrivesOn,
  failed: p.failed,
});

export function moneyRoutes(open: Open, app: App) {
  const { money } = app.pages;

  open(getPayouts, async (call) => {
    const p = await money.list(atWork(call).at, call.query.before ? plainDate(call.query.before) : null);
    return {
      bankLast4: p.bankLast4,
      bankReady: p.bankReady,
      next: { on: p.next.on, cents: p.next.amount, orders: p.next.orders, waiting: p.next.waiting },
      payouts: p.payouts.map(lineOf),
      more: p.more,
      tax: p.tax && {
        from: p.tax.from,
        until: p.tax.until,
        cents: p.tax.amount,
        sentOn: p.tax.arrivesOn,
        status: p.tax.status,
      },
      shopFilesTax: p.shopFilesTax,
      years: p.years,
    };
  });

  open(getStatement, async (call) => {
    const { at } = atWork(call);
    const s = await money.statement(at, call.params.id);
    return {
      kind: s.kind,
      bankLast4: s.bankLast4,
      payout: lineOf(s.payout),
      orders: s.orders.map((o) => ({
        number: o.number,
        on: o.on,
        // An accountant sees amounts and no customers (docs/OWNERS.md, part 6).
        customer: at.role === "accountant" ? null : w.shortName(o.customer),
        kind: o.kind,
        coffee: o.coffee,
        coffeeCents: o.price,
        commissionCents: o.commission,
        cardFeeCents: o.cardFee,
        cents: o.amount,
      })),
      others: s.others.map((o) => ({ on: o.on, number: o.number, what: o.what, cents: o.amount })),
      shippingCents: s.shipping,
      labelsCents: s.labels,
      taxCents: s.tax,
      taxKeptUntil: s.taxKeptUntil,
      discountsCents: s.discounts,
    };
  });

  open(getPayoutYear, async (call) => {
    const y = await money.year(atWork(call).at, call.params.year);
    return {
      year: call.params.year,
      shop: y.shop,
      madeAt: iso(y.madeAt),
      months: y.months.map((m) => ({
        month: m.month,
        orders: m.orders,
        coffeeCents: m.coffee,
        commissionCents: m.commission,
        cardFeesCents: m.cardFees,
        businessesCents: m.businesses,
        otherCents: m.other,
        toBankCents: m.toBank,
        taxCollectedCents: m.taxCollected,
        taxSentCents: m.taxSent,
        grossCents: m.gross,
      })),
    };
  });

  open(sendPayoutAgain, async (call) => {
    await app.sendPayoutAgain(atWork(call).member, call.params.id);
    return done;
  });
}
