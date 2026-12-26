import { sentence, usd } from "./base";

// The books in words that somebody without an accountant reads (Web 10.15). An entry of the books is a list of accounts with
// amounts that sum to zero: positive for a debit, negative for a credit. Here it says where money came in, and whose it is.

export interface BookedLine {
  readonly account: string;
  readonly shop: string | null;
  readonly cents: number;
}
export interface BookedEntry {
  readonly kind: string;
  readonly lines: readonly BookedLine[];
}
/** One movement: how much, where, and whose money it is. */
export interface MoneyMove {
  readonly what: string;
  readonly inCents: number;
  readonly outCents: number;
  readonly where: string;
  /** "Blue Door Roasters $16.95, sales tax $0.33, card fee $0.65, ours $1.40" */
  readonly parts: string;
}

export const ENTRIES: Readonly<Record<string, string>> = {
  order_paid: "Customer paid",
  invoice_paid: "A business paid its invoice",
  postage_paid: "Customer paid postage",
  refund: "Refund",
  refund_came_back: "A refund found no card",
  refund_other_way: "And we paid it another way",
  new_bag: "New bag",
  postage_back: "Postage given back",
  label: "Label bought",
  label_cancelled: "Label given back",
  label_corrected: "USPS measured a box",
  stripe_fee: "Stripe’s fees of the day",
  payout: "Payout",
  tax_payout: "Sales tax to the shop",
  carrier_paid: "The mail paid for a box",
  dispute: "Dispute at a bank",
  to_our_bank: "To our own bank",
  points_counted: "What all points are worth",
  price_difference: "A similar coffee that costs more",
  correction: "Put right",
};

/** Whose it is when money comes in, and who pays when it goes out. */
const PARTS: Readonly<Record<string, readonly [gets: string, pays: string]>> = {
  sales_tax_for_shops: ["sales tax", "sales tax"],
  sales_tax_payable: ["sales tax", "sales tax"],
  postage_payable: ["shipping label", "the postage"],
  owed_to_customers: ["waits for the customer", "what waited for the customer"],
  points_liability: ["points", "points"],
  processing_fees: ["card fee", "card fee"],
};
/** Everything else is our own gain or cost. Discounts and commission are one number. */
const OURS = [
  "commission_revenue",
  "promo_expense",
  "refund_expense",
  "postage_difference",
  "dispute_costs",
  "carrier_claims",
];
const CASH: Readonly<Record<string, string>> = { stripe_clearing: "Stripe balance", our_bank: "Our bank" };

/** One entry as a movement of money, with everybody who has a part in it. */
export function moneyMove({ kind, lines }: BookedEntry): MoneyMove {
  const title = ENTRIES[kind] ?? sentence(kind.replaceAll("_", " "));
  const cash = lines.filter((l) => l.account in CASH);
  const moved = cash.reduce((sum, l) => sum + l.cents, 0);
  const ours = lines.filter((l) => OURS.includes(l.account)).reduce((sum, l) => sum + l.cents, 0);
  const others = lines.filter((l) => !(l.account in CASH) && !OURS.includes(l.account) && l.cents !== 0);
  const all = [
    ...others.map((l) => ({ cents: l.cents, name: l.shop, words: PARTS[l.account] })),
    ...(ours === 0 ? [] : [{ cents: ours, name: null, words: ["ours", "our cost"] as const }]),
  ].sort((a, b) => Math.abs(b.cents) - Math.abs(a.cents));

  // Below zero is a credit: this money is theirs now. Above zero they gave it.
  const parts = all.map(({ cents, name, words }) => {
    const amount = usd(Math.abs(cents));
    const who = words ? words[cents < 0 ? 0 : 1] : (name ?? "a shop");
    if (moved !== 0 || !name || words) return `${who} ${amount}`;
    return cents < 0 ? `${who} gets ${amount}` : `${who} gives ${amount}`;
  });
  const [from, to] = [cash.find((l) => l.cents < 0), cash.find((l) => l.cents > 0)];
  return {
    what: title,
    inCents: to?.cents ?? 0,
    outCents: Math.abs(from?.cents ?? 0),
    where:
      cash.length === 0
        ? "Only in our books"
        : [from, to].flatMap((l) => (l ? (CASH[l.account] ?? []) : [])).join(" to "),
    parts: parts.join(", "),
  };
}

/** The name of an account for the accountant's file. */
export const ACCOUNTS: Readonly<Record<string, string>> = {
  stripe_clearing: "Balance at Stripe",
  our_bank: "Our bank account",
  roastery_payable: "Owed to roasteries",
  sales_tax_for_shops: "Sales tax set aside for shops",
  sales_tax_payable: "Sales tax that we file",
  postage_payable: "Postage, until the label is bought",
  postage_difference: "Labels: more or less than was paid",
  owed_to_customers: "Refunds that found no card",
  points_liability: "Unused points",
  commission_revenue: "Commission",
  carrier_claims: "Paid by the carrier for lost boxes",
  processing_fees: "Card fees",
  promo_expense: "Discounts we pay",
  refund_expense: "Refunds we carry",
  dispute_costs: "Disputes at banks",
};
