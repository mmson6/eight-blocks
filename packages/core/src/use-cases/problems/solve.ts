import { newBag } from "../../books/entries";
import { arrival } from "../../orders/arrival";
import type { OpenRoast } from "../../orders/bag";
import { boxOf } from "../../pricing/parcel";
import { feesBackFor, refundFor } from "../../pricing/refund";
import { carrierClaim } from "../../problems/carrier-claim";
import type { Payer, ProblemKind } from "../../problems/handling";
import { newBagMoney, nextOrderNumber, roastForNewBag } from "../../problems/new-bag";
import { localTime } from "../../shared/local-time";
import { type Cents, cents } from "../../shared/money";
import type { PlainDate } from "../../shared/plain-date";
import { Refused } from "../../shared/refused";
import { boxPrice } from "../menu";
import { noBoxGoes } from "../orders/label-back";
import { may } from "../orders/may";
import {
  bagsOf,
  endWithMoneyBack,
  giveMoneyBack,
  notWithTheBank,
  openBags,
  openLines,
  priceOfBags,
  type RefundReason,
  type SomeBags,
  whatIsLeft,
} from "../orders/money-back";
import { wayOfNewBag } from "../orders/moving";
import { leaves } from "../price-bag";
import type { By, OrderItem, OrderRecord, Tx } from "../tx";

// How a problem ends: a new bag, or the money. A report, a stopped batch and a late box all end here, and one of us
// ends here too when a person decides.

/** Which bags it is about. `item` null: everything in the order. */
export interface Affected {
  readonly item: OrderItem | null;
  readonly bags: number;
}

/** Those of them for which its customer has got nothing yet. */
export const openOf = (order: OrderRecord, a: Affected): SomeBags[] => {
  if (!a.item) return openLines(order.items);
  const bags = Math.min(a.bags, openBags(a.item));
  return bags > 0 ? [{ item: a.item, bags }] : [];
};
/** Somebody has got money or a new bag for one of these before. */
export const isSettled = (order: OrderRecord, a: Affected): boolean =>
  a.item ? a.bags > openBags(a.item) : openLines(order.items).length === 0;

/** For taste the bag only. Otherwise the postage too, once nothing in the box was good. */
const postageComesBack = (kind: ProblemKind): boolean => kind !== "not_my_taste";

export interface MoneyThatWouldComeBack {
  readonly coffee: Cents;
  readonly postageToo: boolean;
  /** What the customer sees on their card. */
  readonly amount: Cents;
}

/** "Refund $21.32", before anybody presses it. */
export const moneyFor = (
  tx: Tx,
  order: OrderRecord,
  a: Affected,
  kind: ProblemKind,
): Promise<MoneyThatWouldComeBack> =>
  moneyForCoffee(tx, order, priceOfBags(openOf(order, a)), postageComesBack(kind));

/** The same for any amount of coffee, for example two of three bags. */
export async function moneyForCoffee(
  tx: Tx,
  order: OrderRecord,
  asked: Cents,
  postageBackToo = true,
): Promise<MoneyThatWouldComeBack> {
  const { paid, before, here, inAll } = await whatIsLeft(tx, order);
  const coffee = cents(Math.min(asked, here));
  if (coffee <= 0) return { coffee: cents(0), postageToo: false, amount: cents(0) };
  const postageToo = postageBackToo && coffee === inAll;
  const parts = refundFor(
    { coffee: paid.coffee, paidByUs: paid.ours, tax: paid.tax, shipping: paid.shipping },
    coffee,
    { postageToo, before },
  );
  // Somebody can also have paid to have this very new bag in the mail (`giveMoneyBack`).
  const withPostage = [
    ...(postageToo ? [paid.id] : []),
    ...(postageBackToo && order.newBag && coffee === here ? [order.id] : []),
  ];
  let later = 0;
  for (const id of withPostage) for (const p of await tx.postage.paidFor(id)) later += p.left;
  return { coffee, postageToo, amount: cents(parts.amount + later) };
}

export interface NewBagPlan {
  readonly items: readonly { readonly item: OrderItem; readonly bags: number; readonly roast: OpenRoast }[];
  /** The last of them: only then everything is there. */
  readonly roast: OpenRoast;
  readonly arrives: { readonly from: PlainDate; readonly until: PlainDate } | null;
  readonly leavesOn: PlainDate | null;
  /** The order with the way that the new bag goes: mostly that of the first one (`wayOfNewBag`). */
  readonly like: OrderRecord;
}

/** When a new bag could come. null: not soon enough, so only the money is offered. */
export const newBagFor = (tx: Tx, order: OrderRecord, a: Affected, now: Date): Promise<NewBagPlan | null> =>
  newBagsFor(tx, order, openOf(order, a), now);

/** The same for these bags. They come together, when the last of them is roasted. */
export async function newBagsFor(
  tx: Tx,
  first: OrderRecord,
  wanted: readonly SomeBags[],
  now: Date,
): Promise<NewBagPlan | null> {
  const order = await wayOfNewBag(tx, first);
  // Nobody has said where it goes.
  if (!order || order.waitsForAddress) return null;
  // The shop does not hand coffee over in this way anymore.
  if (order.fulfillment === "shipping" ? !order.shop.ships : !order.shop.pickup) return null;
  const menu = await tx.shopping.menuOf(order.shop.id);
  const today = localTime(now, order.shop.timeZone).day;
  const items = wanted.flatMap(({ item, bags }) => {
    const coffee = menu.find((c) => c.id === item.productId);
    const onSale = coffee?.status === "published" && coffee.saleState !== "season_over";
    const next = onSale ? roastForNewBag(coffee.roasts, today, now) : null;
    const roast = coffee?.roasts.find((r) => r.id === next?.id);
    return roast ? [{ item, bags, roast }] : [];
  });
  const last = [...items].sort((x, y) => (x.roast.roastOn < y.roast.roastOn ? 1 : -1))[0];
  if (!last || items.length < wanted.length) return null;
  const box = boxPrice(
    order.shop,
    boxOf(items.map((i) => ({ grams: i.item.grams, quantity: i.bags }))).grams,
  );
  const mailHolidays = await tx.shopping.mailHolidays(today);
  const leavesOn = leaves(order.shop, last.roast.boxesLeaveAt, today, { mailHolidays });
  return {
    items,
    like: order,
    roast: last.roast,
    leavesOn: order.fulfillment === "shipping" ? leavesOn : null,
    arrives:
      order.fulfillment === "shipping"
        ? arrival(leavesOn, { min: box?.daysMin ?? 2, max: box?.daysMax ?? 4 }, mailHolidays)
        : null,
  };
}

export interface NewBagMade {
  readonly orderId: string;
  readonly number: string;
}

/** An order of its own that costs nothing (docs/FLOWS.md, "A new bag for one that went wrong"). */
export async function makeNewBag(
  tx: Tx,
  o: {
    readonly order: OrderRecord;
    readonly plan: NewBagPlan;
    readonly because: { readonly reportId: string } | { readonly stopId: string };
    readonly on: "roastery" | "platform";
    readonly now: Date;
  },
): Promise<NewBagMade> {
  const { order, plan, now } = o;
  await notWithTheBank(tx, order);
  const { paid } = await whatIsLeft(tx, order);
  const price = cents(plan.items.reduce((n, i) => n + i.item.price * i.bags, 0));
  // The part of our commission that belongs to these bags.
  const commission =
    price <= paid.coffee
      ? feesBackFor({ coffee: paid.coffee, commission: paid.commission, cardFee: paid.cardFee }, price)
          .commission
      : paid.commission;
  const money = newBagMoney(o.on, { price, commission });
  const number = nextOrderNumber(await tx.orders.numbersIn(order.checkoutId));
  const { id } = await tx.orders.addNewBag({
    for: paid,
    like: plan.like,
    number,
    because: o.because,
    on: o.on,
    roast: plan.roast,
    arrives: plan.arrives,
    leavesOn: plan.leavesOn,
    items: plan.items.map((i) => ({ item: i.item, bags: i.bags, roastId: i.roast.id })),
    shopGets: money.shopGets,
    at: now,
  });
  await tx.books.write(newBag(money.shopGets, money.because), {
    roasteryId: order.shop.id,
    checkoutId: order.checkoutId,
    orderId: id,
    at: now,
  });
  // Its own mistake is told with the report. When we buy the bag from the shop, it is a sale.
  if (o.on === "platform") {
    await tx.outbox.add({
      kind: "email",
      email: "shop_new_order",
      about: { orderId: id, because: "new_bag" },
    });
  }
  return { orderId: id, number };
}

/** Its bag is with us or in their hands, and nothing of it is on the way. */
const IN_THE_SHOP: readonly OrderRecord["status"][] = ["placed", "scheduled", "roasted", "ready", "expired"];

/**
 * These bags are settled now: they come again in a new order, or somebody did not like them and has the money. If nothing else of the order
 * is still to come it is over, or its customer would go on hearing that a bag waits for them. The shop is paid, because it did its part.
 */
export async function endIfSettled(
  tx: Tx,
  order: OrderRecord,
  these: readonly SomeBags[],
  event: "batch_choice" | "problem_decided",
  now: Date,
): Promise<void> {
  const settled = (id: string) => these.reduce((n, a) => (a.item.id === id ? n + a.bags : n), 0);
  const isAll = openLines(order.items).every((o) => settled(o.item.id) >= o.bags);
  if (!isAll || !IN_THE_SHOP.includes(order.status)) return;
  await noBoxGoes(tx, order, { kind: "system" }, now);
  await tx.orders.step(order, {
    to: may(order, "replace", "us", now),
    event,
    at: now,
    by: { kind: "system" },
    note: "settled",
  });
  await tx.orders.release(order.id, now);
  await tx.choices.close(order.id, "outdated", now);
}

export interface Solution {
  readonly order: OrderRecord;
  readonly reportId: string;
  readonly kind: ProblemKind;
  readonly affected: Affected;
  readonly wants: "new_bag" | "refund";
  readonly pays: Payer;
  readonly by: By;
  /** Who stands in the change log: "rule", "customer", or the address of one of us. */
  readonly signed: string;
  readonly look?: 1 | 2;
  readonly now: Date;
}

export type Solved =
  | { readonly with: "new_bag"; readonly bag: NewBagMade }
  | { readonly with: "refund"; readonly amount: Cents };

const REASON: Partial<Record<ProblemKind, RefundReason>> = {
  not_my_taste: "taste",
  late: "not_arrived",
  not_here: "not_arrived",
  charged_twice: "charged_twice",
  discount_missing: "discount",
};

/** A new bag if somebody wants one and it can come soon. Otherwise the money. */
export async function newBagOrMoney(tx: Tx, s: Solution): Promise<Solved> {
  const shopPays = s.pays === "roastery";
  if (s.wants === "new_bag") {
    const plan = await newBagFor(tx, s.order, s.affected, s.now);
    if (plan) {
      const bag = await makeNewBag(tx, {
        order: s.order,
        plan,
        because: { reportId: s.reportId },
        on: shopPays ? "roastery" : "platform",
        now: s.now,
      });
      await endIfSettled(tx, s.order, plan.items, "problem_decided", s.now);
      return { with: "new_bag", bag };
    }
  }
  const { order, now } = s;
  const back = await moneyFor(tx, order, s.affected, s.kind);
  if (back.coffee <= 0) throw new Refused("too_late", { why: "nothing_left" });
  const reason = REASON[s.kind] ?? "problem";
  const all = back.coffee === (await whatIsLeft(tx, order)).here;
  // Taste gives back the bag and not the postage, and the sale stays a sale. Everything else is undone with its last bag.
  if (all && postageComesBack(s.kind)) {
    const { amount } = await endWithMoneyBack(tx, order, {
      action: "refund",
      actor: "us",
      by: s.by,
      reason,
      undoesSale: shopPays,
      now,
      note: s.kind,
      reportId: s.reportId,
      signed: s.signed,
      look: s.look ?? 1,
    });
    return { with: "refund", amount };
  }
  may(order, "refund_part", "us", now);
  const bags = openOf(order, s.affected);
  const { amount } = await giveMoneyBack(tx, {
    order,
    coffee: back.coffee,
    bags,
    postageToo: back.postageToo,
    reason,
    undoesSale: shopPays,
    by: s.signed,
    now,
    reportId: s.reportId,
    look: s.look ?? 1,
  });
  await tx.orders.note(order.id, "refunded", now, s.by, s.kind);
  await endIfSettled(tx, order, bags, "problem_decided", now);
  return { with: "refund", amount };
}

/**
 * A box that is three days late is a report too, written by the choice of the customer. So it stands in the shop's list. When we pay, we ask the
 * mail for the money, and when the shop pays, it hears why.
 */
export async function reportOfLateBox(
  tx: Tx,
  order: OrderRecord,
  o: {
    readonly wants: "new_bag" | "refund";
    readonly pays: "roastery" | "platform";
    readonly by: By;
    readonly now: Date;
  },
): Promise<string> {
  const { wants, pays, by, now } = o;
  const { amount } = await moneyFor(tx, order, { item: null, bags: 1 }, "late");
  const { id } = await tx.problems.add({
    order,
    item: null,
    bags: order.items.reduce((n, i) => n + i.quantity, 0),
    kind: "late",
    wants,
    amount,
    note: null,
    photos: [],
    answers: {},
    status: "approved",
    decidedBy: by.kind === "system" ? "rule" : "customer",
    costOn: pays,
    phone: null,
    by,
    at: now,
  });
  await tx.orders.note(order.id, "problem_reported", now, by, "late");
  if (pays === "platform") await askTheMail(tx, order, "lost", now);
  else
    await tx.outbox.add({ kind: "email", email: "shop_problem", about: { orderId: order.id, reportId: id } });
  return id;
}

/** We claim it from the mail. Nobody waits for the answer. */
export async function askTheMail(
  tx: Tx,
  order: OrderRecord,
  kind: "lost" | "damaged",
  now: Date,
): Promise<void> {
  const box = await tx.boxes.last(order.id);
  if (!box) return;
  const zone = order.shop.timeZone;
  const today = localTime(now, zone).day;
  const mailed = box.scannedAt ? localTime(box.scannedAt, zone).day : today;
  const worth = cents(bagsOf(order) + (kind === "lost" ? box.postage : 0));
  await tx.boxes.claim(box.id, carrierClaim(kind, worth, mailed, today));
}
