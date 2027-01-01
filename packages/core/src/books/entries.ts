import { type Cents, cents } from "../shared/money";

// Every movement of money is one entry whose lines sum to zero (docs/ARCHITECTURE.md, "The books"). A line is
// positive for a debit and negative for a credit. The database refuses an entry that does not balance.

export type Account =
  | "stripe_clearing"
  | "our_bank"
  | "roastery_payable"
  | "sales_tax_for_shops"
  | "sales_tax_payable"
  | "postage_payable"
  | "postage_difference"
  | "owed_to_customers"
  | "points_liability"
  | "commission_revenue"
  | "carrier_claims"
  | "processing_fees"
  | "promo_expense"
  | "refund_expense"
  | "dispute_costs";

/** These two have a page of their own for each shop. */
export const ACCOUNTS_OF_A_SHOP: readonly Account[] = ["roastery_payable", "sales_tax_for_shops"];

export interface Line {
  readonly account: Account;
  readonly amount: Cents;
}

export interface Entry {
  readonly kind: EntryKind;
  readonly lines: readonly Line[];
}

export type EntryKind =
  | "order_paid"
  | "refund"
  | "refund_came_back"
  | "refund_other_way"
  | "new_bag"
  | "postage_paid"
  | "postage_back"
  | "label"
  | "label_cancelled"
  | "label_corrected"
  | "stripe_fee"
  | "payout"
  | "tax_payout"
  | "carrier_paid"
  | "dispute"
  | "to_our_bank"
  | "invoice_paid"
  | "points_counted"
  | "price_difference"
  | "correction";

/** Builds an entry, leaves out lines of nothing, and refuses one that does not balance. */
export function entry(kind: EntryKind, lines: Partial<Record<Account, number>>): Entry {
  const kept = (Object.entries(lines) as [Account, number][]).filter(([, amount]) => amount !== 0);
  const sum = kept.reduce((total, [, amount]) => total + amount, 0);
  if (sum !== 0) throw new RangeError(`The books do not balance: "${kind}" is off by ${sum}`);
  return { kind, lines: kept.map(([account, amount]) => ({ account, amount: cents(amount) })) };
}

/** The same lines the other way round: it did not happen after all. */
export const reversed = (e: Entry, kind: EntryKind): Entry => ({
  kind,
  lines: e.lines.map((l) => ({ ...l, amount: cents(-l.amount) })),
});

/** Who sends the sales tax to the state decides on which account it waits. */
const taxAccount = (filedBy: "roastery" | "eightblocks"): Account =>
  filedBy === "roastery" ? "sales_tax_for_shops" : "sales_tax_payable";

export interface PaidMoney {
  readonly coffee: Cents;
  /** Our discount and the points: we pay them to the shop. */
  readonly ours: Cents;
  /** The points in it. What people had was a debt of ours, and this much of it is paid. */
  readonly pointsWorth?: Cents;
  readonly shipping: Cents;
  readonly tax: Cents;
  readonly commission: Cents;
  readonly cardFee: Cents;
  readonly taxFiledBy: "roastery" | "eightblocks";
}

/** What the customer pays. */
export const totalOf = (o: Pick<PaidMoney, "coffee" | "ours" | "shipping" | "tax">): Cents =>
  cents(o.coffee - o.ours + o.shipping + o.tax);

/** What the shop gets for the coffee. */
export const shopGets = (o: Pick<PaidMoney, "coffee" | "commission" | "cardFee">): Cents =>
  cents(o.coffee - o.commission - o.cardFee);

export function orderPaid(o: PaidMoney): Entry {
  const points = o.pointsWorth ?? 0;
  return entry("order_paid", {
    stripe_clearing: totalOf(o),
    promo_expense: o.ours - points,
    points_liability: points,
    roastery_payable: -shopGets(o),
    [taxAccount(o.taxFiledBy)]: -o.tax,
    commission_revenue: -o.commission,
    processing_fees: -o.cardFee,
    postage_payable: -o.shipping,
  });
}

export interface RefundMoney {
  readonly coffee: Cents;
  readonly ours: Cents;
  /** The points in it: the customer has them again. */
  readonly pointsWorth?: Cents;
  readonly tax: Cents;
  readonly shipping: Cents;
  readonly amount: Cents;
  readonly taxFiledBy: "roastery" | "eightblocks";
  /**
   * The sale is undone (cancelled in time, or the shop's mistake): the shop gives back what it got. Null: the
   * shop did nothing wrong and keeps its money, and we pay.
   */
  readonly undone: { readonly commission: Cents; readonly cardFee: Cents } | null;
  /** So much of the postage has bought a label, and is gone. Whoever was at fault carries it. */
  readonly postageSpent: Cents;
}

export function refundPaid(r: RefundMoney): Entry {
  const points = r.pointsWorth ?? 0;
  if (r.undone === null) {
    return entry("refund", {
      stripe_clearing: -r.amount,
      promo_expense: points - r.ours,
      points_liability: -points,
      refund_expense: r.coffee + r.tax + r.postageSpent,
      postage_payable: r.shipping - r.postageSpent,
    });
  }
  const fromShop = r.coffee - r.undone.commission - r.undone.cardFee;
  return entry("refund", {
    stripe_clearing: -r.amount,
    promo_expense: points - r.ours,
    points_liability: -points,
    roastery_payable: fromShop + r.postageSpent,
    [taxAccount(r.taxFiledBy)]: r.tax,
    commission_revenue: r.undone.commission,
    processing_fees: r.undone.cardFee,
    postage_payable: r.shipping - r.postageSpent,
  });
}

/** A refund whose card is closed: the money is at Stripe again, and it still belongs to the customer. */
export const refundCameBack = (amount: Cents): Entry =>
  entry("refund_came_back", { stripe_clearing: amount, owed_to_customers: -amount });

/** And one of us has paid it from our own bank, by check for example. */
export const refundOtherWay = (amount: Cents): Entry =>
  entry("refund_other_way", { owed_to_customers: amount, our_bank: -amount });

/** `newBagMoney` says what the shop gets and why. */
export const newBag = (shopGetsCents: Cents, because: "its_price" | "commission_back"): Entry =>
  entry("new_bag", {
    [because === "its_price" ? "refund_expense" : "commission_revenue"]: shopGetsCents,
    roastery_payable: -shopGetsCents,
  });

/** Postage that is paid later is a payment of its own. We carry its card fee. */
export const postagePaid = (amount: Cents): Entry =>
  entry("postage_paid", { stripe_clearing: amount, postage_payable: -amount });

/**
 * A label is bought from our balance at the label service. The customer has paid `paidByCustomer` for it. What it
 * costs more is the shop's (its free shipping, its mistake) or ours.
 */
export function labelBought(o: {
  readonly price: Cents;
  readonly paidByCustomer: Cents;
  readonly restIsOn: "roastery" | "platform";
}): Entry {
  const covered = Math.min(o.price, o.paidByCustomer);
  const rest = o.price - covered;
  return entry("label", {
    our_bank: -o.price,
    postage_payable: o.paidByCustomer,
    // The customer never pays more than the label costs, but a box can turn out lighter.
    postage_difference: covered - o.paidByCustomer + (o.restIsOn === "platform" ? rest : 0),
    roastery_payable: o.restIsOn === "roastery" ? rest : 0,
  });
}

/**
 * A label is given back, and the customer had their postage back before. What it has cost comes back to whoever carried that: the shop, if the sale
 * was undone.
 */
export const postageWasCarried = (amount: Cents, by: "roastery" | "platform"): Entry =>
  entry("label_cancelled", {
    postage_payable: amount,
    [by === "roastery" ? "roastery_payable" : "refund_expense"]: -amount,
  });

/** The mail found another weight or size than the label said, and we carry the difference. Below zero: it was less. */
export const labelCorrected = (more: Cents): Entry =>
  entry("label_corrected", { our_bank: -more, postage_difference: more });

/** Money leaves for the shop's bank. */
export const payoutSent = (amount: Cents): Entry =>
  entry("payout", { roastery_payable: amount, stripe_clearing: -amount });

export const taxPayoutSent = (amount: Cents): Entry =>
  entry("tax_payout", { sales_tax_for_shops: amount, stripe_clearing: -amount });

/** What the payment company took because of a dispute, or gave back when we won. Below zero: it took it. */
export const disputeMoved = (moved: Cents): Entry =>
  entry("dispute", { stripe_clearing: moved, dispute_costs: -moved });

/**
 * We lost, and the shop was at fault: the sale is undone as if we had paid the money back. What the bank took is
 * booked already, so here it only finds out whose cost it is.
 */
export function disputeOnShop(
  money: Omit<RefundMoney, "undone"> & { readonly undone: NonNullable<RefundMoney["undone"]> },
): Entry {
  const { lines } = refundPaid(money);
  return {
    kind: "dispute",
    lines: lines.map((l) =>
      l.account === "stripe_clearing" ? { ...l, account: "dispute_costs" as const } : l,
    ),
  };
}

/** What a refund took from a shop, and what we had given up for it. */
const TAKEN_FROM_THE_SHOP: readonly Account[] = [
  "roastery_payable",
  "sales_tax_for_shops",
  "sales_tax_payable",
  "commission_revenue",
  "processing_fees",
];

/**
 * One of us read both sides, and the shop was right (docs/PROBLEMS.md, part 5). What the refunds and labels of this
 * problem took from it comes back, our commission stays with us, and we carry the rest. The customer notices nothing.
 */
export function onUsInstead(taken: readonly Entry[]): Entry {
  const sums: Partial<Record<Account, number>> = {};
  const add = (account: Account, amount: number) => {
    sums[account] = (sums[account] ?? 0) + amount;
  };
  for (const { kind, lines } of taken) {
    for (const l of lines) {
      if (!TAKEN_FROM_THE_SHOP.includes(l.account)) continue;
      add(l.account, -l.amount);
      add(kind.startsWith("label") ? "postage_difference" : "refund_expense", l.amount);
    }
  }
  return entry("correction", sums);
}

/**
 * The coffee could not be made, and the customer took a similar one that costs more. The shop gets its price, and we pay the
 * difference like a discount. It belongs to the price of the order.
 */
export const priceDifference = (amount: Cents): Entry =>
  entry("price_difference", { promo_expense: amount, roastery_payable: -amount });

/** A new bag that the shop had given for free. Now we buy it from the shop, at its full price. */
export const newBagOnUs = (price: Cents, commissionBack: Cents): Entry =>
  entry("correction", {
    refund_expense: price,
    commission_revenue: -commissionBack,
    roastery_payable: commissionBack - price,
  });

/**
 * What all points out there are worth, once a night: points that arrived or ended since, or another rate. A point somebody has
 * is a debt of ours, and it is a cost on the day it arrives, not on the day it is used.
 */
export const pointsCounted = (more: Cents): Entry =>
  entry("points_counted", { promo_expense: more, points_liability: -more });

/** One roaster's part of a bill that a business paid here (docs/WHOLESALE.md). */
export interface InvoicePart {
  readonly coffee: Cents;
  readonly tax: Cents;
  /** Our commission. */
  readonly fee: Cents;
  readonly cardFee: Cents;
  readonly taxFiledBy: "roastery" | "eightblocks";
}
export const invoicePaid = (p: InvoicePart): Entry =>
  entry("invoice_paid", {
    stripe_clearing: p.coffee + p.tax,
    roastery_payable: -(p.coffee - p.fee - p.cardFee),
    [taxAccount(p.taxFiledBy)]: -p.tax,
    commission_revenue: -p.fee,
    processing_fees: -p.cardFee,
  });
/**
 * The bank of a business took the money back, and it is owed again. The roaster gives back what it got for it: it carries the risk
 * that a bill is not paid. What the bank took is booked already (`disputeMoved`), so here it only finds out whose cost it is.
 */
export const invoiceTakenBack = (p: InvoicePart): Entry => ({
  kind: "dispute",
  lines: reversed(invoicePaid(p), "dispute").lines.map((l) =>
    l.account === "stripe_clearing" ? { ...l, account: "dispute_costs" as const } : l,
  ),
});

/** Our own money, from the payment company to our bank. */
export const wentToOurBank = (amount: Cents): Entry =>
  entry("to_our_bank", { our_bank: amount, stripe_clearing: -amount });

/** What Stripe took on one day. */
export const stripeFee = (amount: Cents): Entry =>
  entry("stripe_fee", { processing_fees: amount, stripe_clearing: -amount });

/** The carrier paid for a box it lost. */
export const carrierPaid = (amount: Cents): Entry =>
  entry("carrier_paid", { our_bank: amount, carrier_claims: -amount });
