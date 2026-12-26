import { newBag, refundPaid, reversed } from "../../books/entries";
import { feesBackFor, refundFor } from "../../pricing/refund";
import { localTime } from "../../shared/local-time";
import { type Cents, cents } from "../../shared/money";
import { addDays, type PlainDate } from "../../shared/plain-date";
import { pointsWithRefund } from "../points/book";
import type { By, OrderRecord, Tx } from "../tx";
import { may } from "./may";

/** Banks need 5 to 10 days. We tell the customer the last of them. */
export const BANK_DAYS = 10;

export type RefundReason =
  | "cancelled"
  | "cannot_make"
  | "moved"
  | "problem"
  | "taste"
  | "not_arrived"
  | "goodwill"
  | "batch_stopped"
  | "charged_twice"
  | "discount"
  | "became_pickup"
  /** Nobody said where a gift goes. */
  | "gift_unanswered";

export interface MoneyBack {
  readonly order: OrderRecord;
  /** At list price. Without it everything that has not gone back yet. */
  readonly coffee?: Cents;
  readonly postageToo: boolean;
  readonly reason: RefundReason;
  /** The sale is undone: cancelled in time, or the shop's mistake. Otherwise the shop keeps its money and we pay. */
  readonly undoesSale: boolean;
  /** "customer", "rule", or the address of one of us. For the change log. */
  readonly by: string;
  readonly now: Date;
  readonly reportId?: string;
  /** 2: more money after "Ask us to look again". */
  readonly look?: 1 | 2;
}

export interface GivenBack {
  readonly refundIds: readonly string[];
  readonly amount: Cents;
}

/** What the bags in this order cost at list price. */
export const bagsOf = (order: OrderRecord): Cents =>
  cents(order.items.reduce((n, i) => n + i.price * i.quantity, 0));

/**
 * Writes down that money goes back: the row in `refund`, the books, and the message to the worker that sends it to
 * Stripe. Nothing is asked of Stripe here. A new bag has no payment of its own, so its money comes from the first order.
 */
export async function giveMoneyBack(tx: Tx, o: MoneyBack): Promise<GivenBack> {
  const { now } = o;
  const paid = o.order.newBag ? await tx.orders.get({ id: o.order.newBag.forOrderId }) : o.order;
  const before = await tx.refunds.given(paid.id);
  const left = cents(paid.coffee - before.coffee);
  // Without an amount it is everything: all of a paid order, or the bags of a new one.
  const asked = o.coffee ?? (o.order.newBag ? bagsOf(o.order) : left);
  const coffee = cents(Math.min(asked, left));
  // A new bag that goes wrong too: whoever was at fault for the first one still is.
  const undoesSale = o.order.newBag ? o.order.newBag.on === "roastery" : o.undoesSale;
  const postageToo = o.postageToo && (!o.order.newBag || coffee === left);
  const today = localTime(now, paid.shop.timeZone).day;
  const statementBy = addDays(today, BANK_DAYS);
  // Somebody did not want the new bag after all. Its money still belongs to the report that brought it.
  const reportId = o.reportId ?? o.order.newBag?.reportId ?? null;
  const ids: string[] = [];
  let amount = 0;

  if (coffee > 0) {
    const whole = { coffee: paid.coffee, paidByUs: paid.ours, tax: paid.tax, shipping: paid.shipping };
    const parts = refundFor(whole, coffee, {
      postageToo,
      coffeeBefore: before.coffee,
      postageBefore: before.postage,
    });
    const fees = undoesSale
      ? feesBackFor(
          { coffee: paid.coffee, commission: paid.commission, cardFee: paid.cardFee },
          coffee,
          before.coffee,
        )
      : null;
    const pointsWorth = await pointsWithRefund(tx, paid, { coffee, before: before.coffee }, now);
    // Our discount and points never pay a coffee in full: a card has to pay at least fifty cents.
    if (parts.amount > 0) {
      const { id } = await tx.refunds.add({
        orderId: paid.id,
        parts,
        reason: o.reason,
        undoesSale,
        commissionBack: fees?.commission ?? cents(0),
        cardFeeBack: fees?.cardFee ?? cents(0),
        statementBy,
        by: o.by,
        at: now,
        reportId,
        postagePaymentId: null,
        look: o.look ?? 1,
      });
      ids.push(id);
      amount += parts.amount;
      await tx.books.write(
        refundPaid({
          ...parts,
          pointsWorth,
          taxFiledBy: paid.taxFiledBy,
          undone: fees && { commission: fees.commission, cardFee: fees.cardFee },
          postageIsSpent: await tx.boxes.hasLabel(paid.id),
        }),
        { roasteryId: paid.shop.id, checkoutId: paid.checkoutId, orderId: paid.id, ref: id, at: now },
      );
      await tx.outbox.add({ kind: "refund", about: { refundId: id } });
    }
  }

  if (postageToo) {
    const later = await givePostageBack(tx, paid, o);
    amount += later.amount;
    ids.push(...later.refundIds);
  }
  return { refundIds: ids, amount: cents(amount) };
}

/**
 * Postage that was paid later, for a box that went out after all, is a payment of its own. `only`: this payment and no other,
 * because it was for nothing.
 */
export async function givePostageBack(
  tx: Tx,
  paid: OrderRecord,
  o: Pick<MoneyBack, "reason" | "by" | "now" | "reportId" | "look"> & { readonly only?: string },
): Promise<GivenBack> {
  const ids: string[] = [];
  let amount = 0;
  for (const p of await tx.postage.paidFor(paid.id)) {
    if (p.left <= 0 || (o.only !== undefined && o.only !== p.id)) continue;
    const parts = { coffee: cents(0), ours: cents(0), tax: cents(0), shipping: p.left, amount: p.left };
    const { id } = await tx.refunds.add({
      orderId: paid.id,
      parts,
      reason: o.reason,
      undoesSale: false,
      commissionBack: cents(0),
      cardFeeBack: cents(0),
      statementBy: statementDay(o.now, paid.shop.timeZone),
      by: o.by,
      at: o.now,
      reportId: o.reportId ?? null,
      postagePaymentId: p.id,
      look: o.look ?? 1,
    });
    ids.push(id);
    amount += p.left;
    await tx.books.write(
      refundPaid({
        ...parts,
        taxFiledBy: paid.taxFiledBy,
        undone: null,
        postageIsSpent: await tx.boxes.hasLabel(paid.id),
      }),
      { roasteryId: paid.shop.id, checkoutId: paid.checkoutId, orderId: paid.id, ref: id, at: o.now },
    );
    await tx.outbox.add({ kind: "refund", about: { refundId: id } });
  }
  return { refundIds: ids, amount: cents(amount) };
}

/** The new bag is not made, so the shop does not get anything for it. */
async function unmake(tx: Tx, order: OrderRecord, now: Date): Promise<void> {
  const owed = await tx.orders.takeBackOwed(order.id);
  if (owed === 0 || !order.newBag) return;
  const made = newBag(owed, order.newBag.on === "roastery" ? "commission_back" : "its_price");
  await tx.books.write(reversed(made, "new_bag"), {
    roasteryId: order.shop.id,
    checkoutId: order.checkoutId,
    orderId: order.id,
    at: now,
  });
}

/** Our own mistake: an amount that has nothing to do with a bag. The shop keeps its money. */
export async function giveAmountBack(
  tx: Tx,
  o: {
    readonly order: OrderRecord;
    readonly amount: Cents;
    readonly reason: "discount" | "goodwill";
    readonly by: string;
    readonly reportId: string | null;
    readonly now: Date;
  },
): Promise<void> {
  const { order, amount, now } = o;
  const nothing = cents(0);
  const parts = { coffee: amount, ours: nothing, tax: nothing, shipping: nothing, amount };
  const { id } = await tx.refunds.add({
    orderId: order.id,
    parts,
    reason: o.reason,
    undoesSale: false,
    commissionBack: nothing,
    cardFeeBack: nothing,
    statementBy: statementDay(now, order.shop.timeZone),
    by: o.by,
    at: now,
    reportId: o.reportId,
    postagePaymentId: null,
    look: 1,
  });
  await tx.books.write(
    refundPaid({ ...parts, taxFiledBy: order.taxFiledBy, undone: null, postageIsSpent: false }),
    { roasteryId: order.shop.id, checkoutId: order.checkoutId, orderId: order.id, ref: id, at: now },
  );
  await tx.outbox.add({ kind: "refund", about: { refundId: id } });
}

/** The whole order is over and all its money goes back. */
export async function endWithMoneyBack(
  tx: Tx,
  order: OrderRecord,
  o: {
    readonly action: "cancel" | "refund";
    readonly actor: "customer" | "us";
    readonly by: By;
    readonly reason: RefundReason;
    readonly undoesSale: boolean;
    readonly now: Date;
    readonly note?: string;
    readonly reportId?: string;
    /** Who wrote the row in `refund`. */
    readonly signed?: string;
    readonly look?: 1 | 2;
  },
): Promise<GivenBack> {
  const to = may(order, o.action, o.actor, o.now);
  const back = await giveMoneyBack(tx, {
    order,
    postageToo: true,
    reason: o.reason,
    undoesSale: o.undoesSale,
    by: o.signed ?? (o.by.kind === "system" ? "rule" : o.by.kind),
    now: o.now,
    ...(o.reportId ? { reportId: o.reportId } : {}),
    ...(o.look ? { look: o.look } : {}),
  });
  if (order.newBag && order.releasedAt === null) await unmake(tx, order, o.now);
  await tx.orders.step(order, {
    to,
    event: o.action === "cancel" ? "cancelled" : "refunded",
    at: o.now,
    by: o.by,
    ...(o.note ? { note: o.note } : {}),
  });
  await tx.choices.close(order.id, "refund", o.now);
  if (o.action === "cancel") {
    // The $3.00 can be used again, because it was never a first order.
    await tx.checkouts.giveBackDiscountOf(order.id, o.now);
    await tx.orders.putBackOnShelf(order);
  }
  return back;
}

/** "By Sun, Apr 25" on the customer's statement. */
export const statementDay = (now: Date, timeZone: string): PlainDate =>
  addDays(localTime(now, timeZone).day, BANK_DAYS);
