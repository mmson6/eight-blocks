import { applyRate, type Cents, cents } from "../shared/money";

/** Who sends the sales tax of an order to the state. A setting on the market, kept on each order. */
export type TaxFiler = "roastery" | "eightblocks";

export interface OrderTaxInput {
  /** The coffee at list price, one roastery. */
  readonly coffee: Cents;
  /** What we pay in the customer's place: the first-order discount, points. */
  readonly paidByUs: Cents;
  /** Postage the customer pays, on its own line. 0 for a pickup. */
  readonly shipping: Cents;
  /** Could the customer have picked this order up instead, at the same price? */
  readonly pickupOffered: boolean;
  readonly filedBy: TaxFiler;
  /**
   * The rate for coffee beans. While the shop files: the one of the shop's town. Once we file: the
   * one of the town where the coffee goes, which for a pickup is the shop again.
   */
  readonly rateBps: number;
}

/** Nobody could have picked it up, so its postage is taxed with the coffee. */
export const taxesPostage = (order: Pick<OrderTaxInput, "pickupOffered">): boolean => !order.pickupOffered;

/**
 * The amount an order is taxed on, in Illinois. To be confirmed by the accountant before the first sale.
 *
 * Our discount (86 Ill. Adm. Code 130.2125): when somebody pays the shop back for a discount, the
 * tax stays on the full price. We pay the roastery the whole price, so while the roastery files,
 * the $3.00 and points do not lower the tax. Once the law makes us the one who files, nobody pays
 * us back, and the tax is on what the customer pays.
 *
 * Postage (86 Ill. Adm. Code 130.415): not taxed when it stands on its own line and the customer
 * could have picked the coffee up at the same price. A roastery that only ships is taxed on it.
 */
export function taxedAmount(order: OrderTaxInput): Cents {
  if (order.coffee < 0 || order.paidByUs < 0 || order.shipping < 0) {
    throw new RangeError("An order has no negative amounts");
  }
  if (order.paidByUs > order.coffee) throw new RangeError("We never pay more than the coffee costs");
  const coffee = order.filedBy === "roastery" ? order.coffee : order.coffee - order.paidByUs;
  return cents(coffee + (taxesPostage(order) ? order.shipping : 0));
}

/** Rounded once for each order, never line by line. */
export function orderTax(order: OrderTaxInput): Cents {
  return applyRate(taxedAmount(order), order.rateBps);
}
