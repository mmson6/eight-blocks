import type { UnitOfWork } from "../../ports/unit-of-work";
import { feesBackFor, refundFor } from "../../pricing/refund";
import type { Clock } from "../../shared/clock";
import { type Cents, cents } from "../../shared/money";
import { Refused } from "../../shared/refused";
import { SYSTEM } from "../../shared/who";
import { may } from "../orders/may";
import {
  endWithMoneyBack,
  giveMoneyBack,
  openLines,
  priceOfBags,
  type RefundReason,
  type SomeBags,
  whatIsLeft,
} from "../orders/money-back";
import { goOnWithout } from "../orders/moving";
import { askTheMail, moneyForCoffee } from "../problems/solve";
import type { OrderRecord, Tx } from "../tx";
import type { Us } from "./log";

// Money that one of us sends back by hand (Web 10.4). Most money goes back by itself, after a report or a choice. This is
// for what nobody foresaw. The page shows who pays which part before anybody presses the button.

export type HandRefundWhy = "shop_mistake" | "carrier" | "cancelled" | "taste" | "other";

interface Meaning {
  readonly reason: RefundReason;
  /** The shop gives back what it got. Otherwise it keeps its money, and we pay. */
  readonly undoesSale: boolean;
  readonly postageToo: boolean;
}
const MEANING: Readonly<Record<HandRefundWhy, Meaning>> = {
  shop_mistake: { reason: "problem", undoesSale: true, postageToo: true },
  carrier: { reason: "not_arrived", undoesSale: false, postageToo: true },
  cancelled: { reason: "cancelled", undoesSale: true, postageToo: true },
  // The roastery is never charged for taste, and the box did arrive.
  taste: { reason: "taste", undoesSale: false, postageToo: false },
  other: { reason: "goodwill", undoesSale: false, postageToo: true },
};

export interface HandRefund {
  readonly why: HandRefundWhy;
  /** null: everything that has not gone back yet. */
  readonly bags: readonly { readonly item: string; readonly bags: number }[] | null;
}

export interface HandRefundLook {
  readonly amount: Cents;
  readonly coffee: Cents;
  readonly tax: Cents;
  readonly shipping: Cents;
  /** Who pays. Together with tax and postage, and less the discount, they are the amount. */
  readonly fromPayout: Cents;
  readonly commissionBack: Cents;
  readonly cardFee: Cents;
  readonly ours: Cents;
  readonly discountBack: Cents;
  readonly isAll: boolean;
  readonly bags: readonly SomeBags[];
}

const bagsIn = (order: OrderRecord, bags: HandRefund["bags"]): SomeBags[] =>
  bags === null
    ? openLines(order.items)
    : bags.map((b) => {
        const item = order.items.find((i) => i.id === b.item);
        if (!item || b.bags < 1 || b.bags > item.quantity)
          throw new Refused("invalid_request", { field: "bags" });
        return { item, bags: b.bags };
      });

async function look(tx: Tx, order: OrderRecord, o: HandRefund): Promise<HandRefundLook> {
  // A new bag was free. The money is at the first order.
  if (order.newBag) throw new Refused("too_late", { why: "was_free" });
  // The bank took the money already, or is about to decide. Twice would be too much.
  if (await tx.ourDisputes.isWithBank(order.checkoutId))
    throw new Refused("too_late", { why: "with_the_bank" });
  const m = MEANING[o.why];
  const { before, here } = await whatIsLeft(tx, order);
  const bags = bagsIn(order, o.bags);
  const asked = o.bags === null ? here : priceOfBags(bags);
  const { coffee, postageToo, amount } = await moneyForCoffee(tx, order, asked, m.postageToo);
  if (coffee <= 0) throw new Refused("too_late", { why: "nothing_left" });
  const parts = refundFor(
    { coffee: order.coffee, paidByUs: order.ours, tax: order.tax, shipping: order.shipping },
    coffee,
    { postageToo, before },
  );
  const fees = m.undoesSale
    ? feesBackFor(
        { coffee: order.coffee, commission: order.commission, cardFee: order.cardFee },
        coffee,
        before,
      )
    : null;
  const none = cents(0);
  return {
    amount,
    coffee,
    tax: parts.tax,
    // Postage that was paid later, for a box that went out after all, is in the amount and not in the parts.
    shipping: cents(amount - parts.coffee + parts.ours - parts.tax),
    fromPayout: fees?.fromPayout ?? none,
    commissionBack: fees?.commission ?? none,
    cardFee: fees?.cardFee ?? none,
    ours: fees ? none : parts.coffee,
    discountBack: parts.ours,
    isAll: coffee === here,
    bags,
  };
}

export interface HandRefundDeps {
  readonly unit: UnitOfWork<Tx>;
  readonly clock: Clock;
}

/** What would go back, and who pays it. Changes nothing. */
export const makeLookAtHandRefund =
  ({ unit }: HandRefundDeps) =>
  (number: string, o: HandRefund): Promise<HandRefundLook> =>
    unit.run(SYSTEM, async (tx) => look(tx, await tx.orders.get({ number }), o));

export const makeRefundByHand =
  ({ unit, clock }: HandRefundDeps) =>
  (
    us: Us,
    number: string,
    o: HandRefund & {
      /** What the page showed. Another sum by now: somebody was faster. */
      readonly amount: number;
      readonly note: string | null;
    },
  ): Promise<void> =>
    unit.run(SYSTEM, async (tx) => {
      const now = clock.now();
      const order = await tx.orders.get({ number });
      const seen = await look(tx, order, o);
      if (seen.amount !== o.amount) throw new Refused("total_changed", { amountCents: seen.amount });
      const m = MEANING[o.why];
      const by = { kind: "system" } as const;
      // Taste gives back the bag and not the postage. Whoever has the coffee keeps it, and an order that is still under way is over.
      const isThere = order.status === "fulfilled" || order.status === "expired";
      if (seen.isAll && (m.postageToo || !isThere)) {
        const inTime = o.why === "cancelled" && order.changeUntil !== null && now < order.changeUntil;
        await endWithMoneyBack(tx, order, {
          action: inTime && order.status === "placed" ? "cancel" : "refund",
          actor: "us",
          by,
          reason: m.reason,
          undoesSale: m.undoesSale,
          postageToo: m.postageToo,
          now,
          note: o.why,
          signed: us.email,
        });
      } else {
        may(order, "refund_part", "us", now);
        await giveMoneyBack(tx, {
          order,
          coffee: seen.coffee,
          bags: seen.bags,
          postageToo: false,
          reason: m.reason,
          undoesSale: m.undoesSale,
          by: us.email,
          now,
        });
        await tx.orders.note(order.id, "refunded", now, by, o.why);
        // Its day can be another one without them.
        const gone = seen.bags.filter((b) => b.bags >= b.item.quantity).map((b) => b.item.id);
        if (m.undoesSale && gone.length > 0) await goOnWithout(tx, order, gone, by, now);
      }
      if (o.why === "carrier") await askTheMail(tx, order, "lost", now);
      await tx.outbox.add({
        kind: "email",
        email: "refund",
        about: {
          orderId: order.id,
          because: o.why,
          at: now.toISOString(),
          ...(seen.isAll ? {} : { items: seen.bags.map((b) => b.item.id).join(",") }),
        },
      });
      await tx.ourLog.write({
        by: us.email,
        what: "refunded",
        about: { kind: "order", id: order.number },
        after: { cents: seen.amount, why: o.why, all: seen.isAll },
        because: o.note,
        at: now,
      });
    });
