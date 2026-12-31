import { z } from "zod";
import { Cents, Day, Done, Moment } from "./common";
import { endpoint } from "./endpoint";

// The money of a shop, week by week (Web 9.1, 9.2). Owner, manager and accountant. The accountant reads no names.

const shop = z.object({ shop: z.string().max(80) });

/** Their own customer, a first order we brought, or somebody we brought before. */
export const BroughtBy = z.enum(["yours", "first", "again"]);
export const PayoutStatus = z.enum(["planned", "sent", "paid", "failed"]);

export const PayoutLine = z.object({
  id: z.string(),
  from: Day,
  until: Day,
  orders: z.number(),
  coffeeCents: Cents,
  commissionCents: Cents,
  cardFeesCents: Cents,
  /** What cafés and offices paid here on their invoices, less our part. */
  businessesCents: Cents,
  /** Labels, new bags, refunds: whatever is not the price of an order and its fees. */
  otherCents: Cents,
  cents: Cents,
  status: PayoutStatus,
  arrivesOn: Day,
  /** What the bank said when it sent the money back. */
  failed: z.string().nullable(),
});
export type PayoutLine = z.infer<typeof PayoutLine>;

export const getPayouts = endpoint({
  id: "getPayouts",
  method: "GET",
  path: "/v1/roaster/:shop/payouts",
  door: "numbers",
  what: "Every week that was paid, what is on its way, and what comes next.",
  params: shop,
  query: z.object({ before: Day.optional() }),
  answer: z.object({
    bankLast4: z.string().nullable(),
    bankReady: z.boolean(),
    /** What was earned and is not paid yet, and the Friday it comes. */
    next: z.object({
      on: Day,
      cents: Cents,
      orders: z.number(),
      /** They count once somebody has them. */
      waiting: z.number(),
    }),
    payouts: z.array(PayoutLine),
    more: z.boolean(),
    /** The newest one with the sales tax we had set aside. */
    tax: z.object({ from: Day, until: Day, cents: Cents, sentOn: Day, status: PayoutStatus }).nullable(),
    /** While the shop puts its orders here on its own tax form. */
    shopFilesTax: z.boolean(),
    years: z.array(z.number()),
  }),
});

export const getStatement = endpoint({
  id: "getStatement",
  method: "GET",
  path: "/v1/roaster/:shop/payouts/:id",
  door: "numbers",
  what: "One payout, order by order. The total is the deposit at the bank, to the cent.",
  params: shop.extend({ id: z.uuid() }),
  answer: z.object({
    kind: z.enum(["sales", "sales_tax"]),
    bankLast4: z.string().nullable(),
    payout: PayoutLine,
    orders: z.array(
      z.object({
        number: z.string(),
        on: Day,
        /** Null for an accountant. */
        customer: z.string().nullable(),
        kind: BroughtBy,
        coffee: z.string(),
        coffeeCents: Cents,
        commissionCents: Cents,
        cardFeeCents: Cents,
        cents: Cents,
      }),
    ),
    /** Whatever came on top or was taken off, each with its order. */
    others: z.array(
      z.object({
        on: Day,
        number: z.string().nullable(),
        what: z.enum(["refund", "new_bag", "label", "label_back", "postage", "invoice", "correction"]),
        cents: Cents,
      }),
    ),
    shippingCents: Cents,
    labelsCents: Cents,
    taxCents: Cents,
    /** Until when we keep the sales tax for them. Null: we file it. */
    taxKeptUntil: Day.nullable(),
    discountsCents: Cents,
  }),
});

export const getPayoutYear = endpoint({
  id: "getPayoutYear",
  method: "GET",
  path: "/v1/roaster/:shop/payout-years/:year",
  door: "numbers",
  what: "Month by month, for the accountant, with the sales tax and the amount on the 1099-K.",
  params: shop.extend({ year: z.coerce.number().int().min(2026).max(2100) }),
  answer: z.object({
    year: z.number(),
    shop: z.object({ name: z.string(), legalName: z.string().nullable() }),
    months: z.array(
      z.object({
        month: z.string(),
        orders: z.number(),
        coffeeCents: Cents,
        commissionCents: Cents,
        cardFeesCents: Cents,
        businessesCents: Cents,
        otherCents: Cents,
        toBankCents: Cents,
        taxCollectedCents: Cents,
        taxSentCents: Cents,
        /** Everything customers paid for this shop, before anything came off: what a 1099-K counts. */
        grossCents: Cents,
      }),
    ),
    madeAt: Moment,
  }),
});

export const sendPayoutAgain = endpoint({
  id: "sendPayoutAgain",
  method: "POST",
  path: "/v1/roaster/:shop/payouts/:id/again",
  door: "owner",
  what: "The bank had sent it back. It goes out once more.",
  params: shop.extend({ id: z.uuid() }),
  answer: Done,
});
