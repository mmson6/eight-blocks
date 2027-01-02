import { byTheirBank, type Entry, newBag, refundPaid, reversed } from "../../books/entries";
import type { OrderStatus } from "../../orders/transitions";
import { feesBackFor, refundFor } from "../../pricing/refund";
import { BANK_DAYS } from "../../shared/limits";
import { localTime } from "../../shared/local-time";
import { type Cents, cents } from "../../shared/money";
import { addDays, type PlainDate } from "../../shared/plain-date";
import { Refused } from "../../shared/refused";
import { pointsWithRefund } from "../points/book";
import type { By, GivenSoFar, OrderItem, OrderRecord, Tx } from "../tx";
import { settleStops } from "./held";
import { noBoxGoes } from "./label-back";
import { may } from "./may";
import { isAwaited } from "./one-trip";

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
  | "gift_unanswered"
  /** They went to their bank, and we lost. */
  | "dispute";

/** Some bags of one line in an order. */
export interface SomeBags {
  readonly item: OrderItem;
  readonly bags: number;
}

export interface MoneyBack {
  readonly order: OrderRecord;
  /** At list price. Without it everything that has not gone back yet. */
  readonly coffee?: Cents;
  /** Which bags it is for. Not said when it is only a difference in price. Without `coffee`: all that are open. */
  readonly bags?: readonly SomeBags[];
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
  /** Their bank gave it to them, and took it from us. So we send nothing, and only write down whose cost it is. */
  readonly byTheirBank?: boolean;
}

/** The shop has not given it away yet. */
const IN_THE_SHOP: readonly OrderStatus[] = ["placed", "scheduled", "roasted", "ready", "expired"];

export interface GivenBack {
  readonly refundIds: readonly string[];
  readonly amount: Cents;
}

/** What the bags of this order cost at list price, also those that it goes on without. */
export const bagsOf = (order: OrderRecord): Cents =>
  cents(
    order.items.reduce((n, i) => n + i.price * i.quantity, 0) +
      order.without.reduce((n, i) => n + i.price * i.bags, 0),
  );

/** Bags of this line for which its customer has got nothing yet, neither money nor another bag. */
export const openBags = (i: Pick<OrderItem, "quantity" | "replaced" | "moneyBack">): number =>
  Math.max(0, i.quantity - i.replaced - i.moneyBack);

/** The lines that still have such bags. */
export const openLines = (items: readonly OrderItem[]): SomeBags[] =>
  items.flatMap((item) => (openBags(item) > 0 ? [{ item, bags: openBags(item) }] : []));

export const priceOfBags = (some: readonly SomeBags[]): Cents =>
  cents(some.reduce((n, { item, bags }) => n + item.price * bags, 0));

export interface Left {
  /** The order that holds the money: a new bag was free, and points at the first one. */
  readonly paid: OrderRecord;
  readonly before: GivenSoFar;
  /** At list price, of the bags in this very order. A coffee that comes again in a new bag is not among them. */
  readonly here: Cents;
  /** Of everything that was paid together. */
  readonly inAll: Cents;
}

/** How much of the coffee can still go back. */
export async function whatIsLeft(tx: Tx, order: OrderRecord): Promise<Left> {
  const paid = order.newBag ? await tx.orders.get({ id: order.newBag.forOrderId }) : order;
  const before = await tx.refunds.given(paid.id);
  const inAll = Math.max(0, paid.coffee - before.coffee);
  const given = order.newBag ? await tx.refunds.givenForNewBag(order.id) : before.forItself;
  const replaced = order.items.reduce((n, i) => n + i.price * i.replaced, 0);
  const all = order.newBag ? bagsOf(order) : paid.coffee;
  return {
    paid,
    before,
    here: cents(Math.min(Math.max(0, all - replaced - given), inAll)),
    inAll: cents(inAll),
  };
}

/** How much of this postage has bought a label. Asked before it is written down that it goes back. */
export async function spentOf(tx: Tx, orderId: string, postage: Cents): Promise<Cents> {
  const left = (await tx.boxes.postageLeft([orderId])).get(orderId) ?? 0;
  return cents(Math.max(0, postage - left));
}

/** The customer's bank has the payment of this order, or is about to decide. From here it would be paid twice. */
export const isWithTheBank = (tx: Tx, order: Pick<OrderRecord, "checkoutId">): Promise<boolean> =>
  tx.ourDisputes.isWithBank(order.checkoutId);
export async function notWithTheBank(tx: Tx, order: Pick<OrderRecord, "checkoutId">): Promise<void> {
  if (await isWithTheBank(tx, order)) throw new Refused("with_the_bank");
}

/**
 * Does the shop give back what it got? Yes, if it was at fault. And whoever was at fault, if the order is over before anybody has begun to make it:
 * what nobody makes is not paid for. A bag from the shelf was made before it was sold.
 */
export const isSaleUndone = (
  order: Pick<OrderRecord, "status" | "items">,
  o: { readonly undoesSale: boolean /** Nothing is left of the order. */; readonly isAll: boolean },
): boolean =>
  o.undoesSale ||
  (o.isAll &&
    (order.status === "placed" || order.status === "scheduled") &&
    order.items.length > 0 &&
    order.items.every(isAwaited));

/**
 * Writes down that money goes back: the row in `refund`, the books, and the message to the worker that sends it to
 * Stripe. Nothing is asked of Stripe here. A new bag has no payment of its own, so its money comes from the first order.
 */
export async function giveMoneyBack(tx: Tx, o: MoneyBack): Promise<GivenBack> {
  const { now } = o;
  // Nobody has paid a test order.
  if (o.order.isTest) return { refundIds: [], amount: cents(0) };
  if (!o.byTheirBank) await notWithTheBank(tx, o.order);
  const { paid, before, here, inAll } = await whatIsLeft(tx, o.order);
  const coffee = cents(Math.min(o.coffee ?? here, here));
  const { newBag } = o.order;
  const isReleased = o.order.releasedAt !== null;
  // A new bag that never left: whoever was at fault for the first one still is. One that left and went wrong too has a fault of its own, and the
  // first sale is undone only if both were the shop's.
  const undoesSale = newBag
    ? newBag.on === "roastery" && (!isReleased || o.undoesSale)
    : isSaleUndone(o.order, { undoesSale: o.undoesSale, isAll: coffee === here });
  // Once nothing of it was good. Somebody who still gets a bag of it by mail has paid the postage for that one.
  const postageToo = o.postageToo && coffee === inAll;
  const today = localTime(now, paid.shop.timeZone).day;
  const statementBy = addDays(today, BANK_DAYS);
  // Somebody did not want the new bag after all. Its money still belongs to the report that brought it, though nobody decided anew.
  const reportId = o.reportId ?? o.order.newBag?.reportId ?? null;
  const look = o.reportId || !reportId ? (o.look ?? 1) : 0;
  // What is not made is not paid for, and neither is a new bag that the shop got wrong.
  if (newBag && !isReleased) {
    const of = cents(bagsOf(o.order) - (await tx.refunds.givenForNewBag(o.order.id)));
    await unmake(tx, o.order, now, { part: coffee, of });
  }
  const some = o.coffee === undefined ? openLines(o.order.items) : (o.bags ?? []);
  // A part of an order that the shop still has: it goes on without these bags, so nobody makes them, or looks for them. Only a bag of a stopped roast
  // stays in the lists until they come (`withoutTheStopped`). It stands on the shelf beside the good one, and somebody has to know that it must not leave.
  const goesOn = o.coffee !== undefined && o.undoesSale && IN_THE_SHOP.includes(o.order.status);
  if (goesOn && o.reason !== "batch_stopped") {
    await tx.orders.leaveOut(o.order.id, some);
    await settleStops(tx, o.order.id, now);
  } else await tx.orders.settledWithMoney(some);
  const ids: string[] = [];
  let amount = 0;

  if (coffee > 0) {
    const whole = { coffee: paid.coffee, paidByUs: paid.ours, tax: paid.tax, shipping: paid.shipping };
    const parts = refundFor(whole, coffee, { postageToo, before });
    const fees = undoesSale
      ? feesBackFor(
          { coffee: paid.coffee, commission: paid.commission, cardFee: paid.cardFee },
          coffee,
          before,
        )
      : null;
    const pointsWorth = await pointsWithRefund(tx, paid, { coffee, before: before.coffee }, now);
    // Our discount and points never pay a coffee in full: a card has to pay at least fifty cents.
    if (parts.amount > 0) {
      const postageSpent = await spentOf(tx, paid.id, parts.shipping);
      const { id } = await tx.refunds.add({
        orderId: paid.id,
        parts,
        reason: o.reason,
        undoesSale,
        commissionBack: fees?.commission ?? cents(0),
        cardFeeBack: fees?.cardFee ?? cents(0),
        postageOnShop: undoesSale ? postageSpent : cents(0),
        statementBy,
        by: o.by,
        at: now,
        reportId,
        postagePaymentId: null,
        look,
        newBagId: o.order.newBag ? o.order.id : null,
        byTheirBank: o.byTheirBank,
      });
      ids.push(id);
      amount += parts.amount;
      const undone = fees && { commission: fees.commission, cardFee: fees.cardFee };
      const entry = refundPaid({ ...parts, pointsWorth, taxFiledBy: paid.taxFiledBy, undone, postageSpent });
      await sendBack(tx, paid, id, entry, o);
      if (newBag && isReleased && o.undoesSale) await takeBackNewBag(tx, o.order, coffee, id, now);
    }
  }

  const back = { ...o, undoesSale };
  // Postage that was paid later is a payment of its own, and that bank has not given it back.
  const later =
    postageToo && !o.byTheirBank
      ? [await givePostageBack(tx, paid, { ...back, newBagId: newBag ? o.order.id : null })]
      : [];
  // Somebody paid to have this very bag in the mail, and nothing of it comes.
  if (newBag && o.postageToo && !o.byTheirBank && coffee === here)
    later.push(await givePostageBack(tx, o.order, back));
  for (const l of later) {
    amount += l.amount;
    ids.push(...l.refundIds);
  }
  return { refundIds: ids, amount: cents(amount) };
}

/** What their bank gave them is no message to Stripe, and in the books it comes out of what the bank took. */
async function sendBack(
  tx: Tx,
  paid: OrderRecord,
  refundId: string,
  entry: Entry,
  o: Pick<MoneyBack, "byTheirBank" | "now">,
): Promise<void> {
  const about = { roasteryId: paid.shop.id, checkoutId: paid.checkoutId, orderId: paid.id, ref: refundId };
  await tx.books.write(o.byTheirBank ? byTheirBank(entry) : entry, { ...about, at: o.now });
  if (!o.byTheirBank) await tx.outbox.add({ kind: "refund", about: { refundId } });
}

/**
 * Postage that was paid later, for a box that went out after all, is a payment of its own. `only`: this payment and no other,
 * because it was for nothing.
 */
export async function givePostageBack(
  tx: Tx,
  paid: OrderRecord,
  o: Pick<MoneyBack, "reason" | "by" | "now" | "reportId" | "look" | "byTheirBank"> & {
    readonly only?: string;
    /** The new bag whose money it goes back with. */
    readonly newBagId?: string | null;
    /** The shop was at fault. So it carries what a label has cost already. */
    readonly undoesSale?: boolean;
  },
): Promise<GivenBack> {
  const undoesSale = o.undoesSale ?? false;
  const ids: string[] = [];
  let amount = 0;
  for (const p of await tx.postage.paidFor(paid.id)) {
    if (p.left <= 0 || (o.only !== undefined && o.only !== p.id)) continue;
    if (!o.byTheirBank && (await tx.ourDisputes.isWithBank(paid.checkoutId, p.id))) continue;
    const parts = { coffee: cents(0), ours: cents(0), tax: cents(0), shipping: p.left, amount: p.left };
    const postageSpent = await spentOf(tx, paid.id, p.left);
    const { id } = await tx.refunds.add({
      orderId: paid.id,
      parts,
      reason: o.reason,
      undoesSale,
      commissionBack: cents(0),
      cardFeeBack: cents(0),
      postageOnShop: undoesSale ? postageSpent : cents(0),
      statementBy: statementDay(o.now, paid.shop.timeZone),
      by: o.by,
      at: o.now,
      reportId: o.reportId ?? null,
      postagePaymentId: p.id,
      look: o.look ?? 1,
      newBagId: o.newBagId ?? null,
      byTheirBank: o.byTheirBank,
    });
    ids.push(id);
    amount += p.left;
    const undone = undoesSale ? { commission: cents(0), cardFee: cents(0) } : null;
    await sendBack(
      tx,
      paid,
      id,
      refundPaid({ ...parts, taxFiledBy: paid.taxFiledBy, undone, postageSpent }),
      o,
    );
  }
  return { refundIds: ids, amount: cents(amount) };
}

/** The new bag is not made, or one of its two, so the shop does not get anything for it. */
async function unmake(
  tx: Tx,
  order: OrderRecord,
  now: Date,
  share?: { readonly part: Cents; readonly of: Cents },
): Promise<void> {
  const owed = await tx.orders.takeBackOwed(order.id, share);
  if (owed === 0 || !order.newBag) return;
  const made = newBag(owed, order.newBag.on === "roastery" ? "commission_back" : "its_price");
  await tx.books.write(reversed(made, "new_bag"), {
    roasteryId: order.shop.id,
    checkoutId: order.checkoutId,
    orderId: order.id,
    at: now,
  });
}

/**
 * This new bag left the shop and was wrong too, by the shop's own mistake. It gives back what it got for it: our commission on the first bag, which goes
 * back with the sale itself now, or the price at which we had bought it.
 */
async function takeBackNewBag(
  tx: Tx,
  order: OrderRecord,
  coffee: Cents,
  refundId: string,
  now: Date,
): Promise<void> {
  if (!order.newBag) return;
  const all = order.items.reduce((n, i) => n + i.price * i.quantity, 0);
  const got = cents(Math.round(((await tx.orders.gotFor(order.id)) * coffee) / all));
  if (got === 0) return;
  const made = newBag(got, order.newBag.on === "roastery" ? "commission_back" : "its_price");
  await tx.books.write(reversed(made, "new_bag"), {
    roasteryId: order.shop.id,
    checkoutId: order.checkoutId,
    orderId: order.id,
    ref: refundId,
    at: now,
  });
}

/** The discount that we had forgotten. It has nothing to do with a bag, and the shop keeps its money. */
export async function giveDiscountBack(
  tx: Tx,
  o: {
    readonly order: OrderRecord;
    readonly amount: Cents;
    readonly reportId: string;
    readonly now: Date;
  },
): Promise<void> {
  const { order, amount, now } = o;
  const nothing = cents(0);
  const parts = { coffee: amount, ours: nothing, tax: nothing, shipping: nothing, amount };
  const { id } = await tx.refunds.add({
    orderId: order.id,
    parts,
    reason: "discount",
    undoesSale: false,
    commissionBack: nothing,
    cardFeeBack: nothing,
    postageOnShop: nothing,
    statementBy: statementDay(now, order.shop.timeZone),
    by: "rule",
    at: now,
    reportId: o.reportId,
    postagePaymentId: null,
    look: 1,
  });
  await tx.books.write(
    refundPaid({ ...parts, taxFiledBy: order.taxFiledBy, undone: null, postageSpent: cents(0) }),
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
    /** Yes, if nobody says anything else. */
    readonly postageToo?: boolean;
    readonly now: Date;
    readonly note?: string;
    readonly reportId?: string;
    /** Who wrote the row in `refund`. */
    readonly signed?: string;
    readonly look?: 1 | 2;
  },
): Promise<GivenBack> {
  const to = may(order, o.action, o.actor, o.now);
  await noBoxGoes(tx, order, o.by, o.now);
  const back = await giveMoneyBack(tx, {
    order,
    postageToo: o.postageToo ?? true,
    reason: o.reason,
    undoesSale: o.undoesSale,
    by: o.signed ?? (o.by.kind === "system" ? "rule" : o.by.kind),
    now: o.now,
    ...(o.reportId ? { reportId: o.reportId } : {}),
    ...(o.look ? { look: o.look } : {}),
  });
  await end(tx, order, { ...o, to });
  if (o.action === "cancel") {
    // The $3.00 can be used again, because it was never a first order.
    await tx.checkouts.giveBackDiscountOf(order.id, o.now);
    await tx.orders.putBackOnShelf(order);
  }
  return back;
}

async function end(
  tx: Tx,
  order: OrderRecord,
  o: {
    readonly to: OrderStatus;
    readonly action: "cancel" | "refund";
    readonly by: By;
    readonly note?: string;
    readonly now: Date;
  },
): Promise<void> {
  if (order.newBag && order.releasedAt === null) await unmake(tx, order, o.now);
  await tx.orders.step(order, {
    to: o.to,
    event: o.action === "cancel" ? "cancelled" : "refunded",
    at: o.now,
    by: o.by,
    ...(o.note ? { note: o.note } : {}),
  });
  await tx.choices.close(order.id, "refund", o.now);
}

/**
 * Their bank gave them the money for this payment for good, and one of us has said who carries it. That is money back like any other, except that we
 * send nothing. And what nobody has in their hands yet is over. A shop that was not at fault is paid for what it has made.
 */
export async function endAtTheBank(
  tx: Tx,
  before: OrderRecord,
  o: { readonly undoesSale: boolean; readonly by: string; readonly now: Date },
): Promise<readonly string[]> {
  const { now } = o;
  const by = { kind: "system" } as const;
  const isOpen = before.status === "shipped" || IN_THE_SHOP.includes(before.status);
  const isUndone = isSaleUndone(before, { undoesSale: o.undoesSale, isAll: true });
  if (isOpen) await noBoxGoes(tx, before, by, now);
  // What is made is paid for. That comes first: a new bag that is not paid for counts as one that nobody has made.
  if (isOpen && !isUndone) await tx.orders.release(before.id, now);
  const order = await tx.orders.get({ id: before.id });
  const back = { reason: "dispute", by: o.by, now } as const;
  const theirs = await giveMoneyBack(tx, {
    ...back,
    order,
    postageToo: true,
    undoesSale: o.undoesSale,
    byTheirBank: true,
  });
  if (!isOpen) return theirs.refundIds;
  // They had paid to have it in the mail later, with another payment. No box goes now.
  const ours =
    order.status === "shipped" ? null : await givePostageBack(tx, order, { ...back, undoesSale: isUndone });
  const to = may(order, "refund", "us", now);
  await end(tx, order, { to, action: "refund", by, note: "dispute", now });
  return [...theirs.refundIds, ...(ours?.refundIds ?? [])];
}

/** "By Sun, Apr 25" on the customer's statement. */
export const statementDay = (now: Date, timeZone: string): PlainDate =>
  addDays(localTime(now, timeZone).day, BANK_DAYS);
