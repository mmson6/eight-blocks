import { postagePaid, refundPaid } from "../../books/entries";
import { orWithout } from "../../ports/helper-silent";
import { AT_THE_BANK_MS, type PaymentGateway } from "../../ports/payment-gateway";
import type { Address, ShippingLabels } from "../../ports/shipping-labels";
import type { UnitOfWork } from "../../ports/unit-of-work";
import { boxOf } from "../../pricing/parcel";
import { postageFor } from "../../pricing/postage";
import { postageBackFor } from "../../pricing/refund";
import type { Clock } from "../../shared/clock";
import { localTime } from "../../shared/local-time";
import { type Cents, cents } from "../../shared/money";
import { addDays } from "../../shared/plain-date";
import { Refused } from "../../shared/refused";
import { SYSTEM, type Who } from "../../shared/who";
import { addressOf, boxPrice, parcelOf } from "../menu";
import { oneByOne } from "../one-by-one";
import type { By, OrderChange, OrderRecord, Tx } from "../tx";
import { lookLater } from "./address-later";
import { mayLeaveTheShop } from "./held";
import { noBoxGoes } from "./label-back";
import { may } from "./may";
import { endWithMoneyBack, givePostageBack, isWithTheBank } from "./money-back";
import { becomeParcel, isComingBack, type PostageBecause, planReturn } from "./moving";

// What a customer does with an order that is paid: cancel, change, have it shipped after all.

export interface OrderDeps {
  readonly unit: UnitOfWork<Tx>;
  readonly clock: Clock;
}

export const byCustomer = (who: Who): By =>
  who.kind === "user" ? { kind: "customer", userId: who.userId } : { kind: "customer", userId: "guest" };

/** Until the order-by time. All the money goes back in the same minute (Web 3.9). */
export const makeCancelOrder =
  ({ unit, clock }: OrderDeps) =>
  (who: Who, number: string): Promise<{ readonly amount: Cents }> =>
    unit.run(who, async (tx) => {
      const order = await tx.orders.get({ number });
      const { amount } = await endWithMoneyBack(tx, order, {
        action: "cancel",
        actor: "customer",
        by: byCustomer(who),
        reason: "cancelled",
        undoesSale: true,
        now: clock.now(),
      });
      await tx.outbox.add({ kind: "email", email: "order_cancelled", about: { orderId: order.id } });
      return { amount };
    });

export interface OrderWish {
  /** By line of the order. */
  readonly grinds?: Readonly<Record<string, string>> | undefined;
  readonly name?: string | undefined;
  /** A parcel becomes a pickup, free. The other way costs postage, see `makePayPostage`. */
  readonly get?: "pickup" | undefined;
  readonly address?: (Address & { readonly overruled: boolean }) | undefined;
}

/** Grind, name, address, or pickup instead of a box, before the order-by time (Web 3.18). */
export function makeChangeOrder({ unit, clock, labels }: OrderDeps & { readonly labels: ShippingLabels }) {
  return async (who: Who, number: string, wish: OrderWish): Promise<void> => {
    const nobodyLooked = wish.address ? await refuseUnclear(labels, wish.address) : false;
    await unit.run(who, async (tx) => {
      const now = clock.now();
      const order = await tx.orders.get({ number });
      const to = may(order, "change", "customer", now);
      // The friend has said where it goes and how it is ground.
      if (order.gift?.answeredBy === "friend") throw new Refused("not_yours", { why: "friend_decides" });
      if (order.gift && wish.get === "pickup") throw new Refused("invalid_request", { field: "get" });
      // Such a bag is ground, and its name stands on it.
      const setAside = await tx.orders.setAsideOf(order.id);
      const isGround = await changeGrinds(tx, order, wish.grinds ?? {}, setAside);

      const isBox = order.fulfillment === "shipping";
      const toPickup = isBox && wish.get === "pickup";
      const newAddress = (isBox && !toPickup && wish.address) || null;
      if (toPickup) {
        await noBoxGoes(tx, order, byCustomer(who), now);
        await nobodyPaysPostage(tx, order, now);
      }
      const name = wish.name?.trim();
      const newName = name && name !== order.pickupName ? name : null;
      if (newName && setAside.length > 0 && !toPickup)
        throw new Refused("too_late", { why: "set_aside", field: "name" });
      const door =
        newAddress &&
        (await toAnotherDoor(tx, order, newAddress, { nobodyLooked, by: byCustomer(who), now }));
      const what = [
        isGround && "grind",
        toPickup && "pickup",
        newName && "name",
        newAddress && "address",
      ].filter(Boolean);
      if (what.length === 0) return;

      await tx.orders.step(order, {
        to,
        event: "changed",
        at: now,
        by: byCustomer(who),
        note: what.join(","),
        change: {
          ...(newName ? { pickupName: newName } : {}),
          ...door,
          ...(toPickup ? { fulfillment: "pickup" as const, shipTo: null, arrives: null } : {}),
        },
      });
      // They know where the friend lives after all. The link in the letter ends.
      if (newAddress && order.gift)
        await tx.gifts.answered(order.id, { by: "giver", to: newAddress.recipient, at: now });
      await tx.outbox.add({
        kind: "email",
        email: "order_changed",
        about: { orderId: order.id, what: what.join(","), at: now.toISOString() },
      });
    });
  };
}

/**
 * Its box goes to another address. If its roast had moved, it can be changed again, and the shop may have printed a label for the old one: that is given
 * back. Returns what stands on the order from now on.
 */
export async function toAnotherDoor(
  tx: Tx,
  order: OrderRecord,
  address: Address,
  o: {
    /** The mail was silent while they typed it. */
    readonly nobodyLooked: boolean;
    readonly by: By;
    readonly now: Date;
  },
): Promise<Pick<OrderChange, "shipTo" | "waitsForAddress">> {
  const { shipsTo } = order.shop.market;
  const region = address.region.toUpperCase();
  if (!shipsTo.includes(region)) throw new Refused("does_not_ship_there", { region, shipsTo });
  await noBoxGoes(tx, order, o.by, o.now);
  if (o.nobodyLooked) await lookLater(tx, { orderId: order.id }, o.now);
  return { shipTo: { ...plainAddress(address), region }, waitsForAddress: false };
}

/** True: at least one of them is another one now. */
async function changeGrinds(
  tx: Tx,
  order: OrderRecord,
  grinds: Readonly<Record<string, string>>,
  setAside: readonly string[],
): Promise<boolean> {
  let isChanged = false;
  for (const [itemId, grind] of Object.entries(grinds)) {
    const item = order.items.find((i) => i.id === itemId);
    if (!item) throw new Refused("invalid_request", { field: "grinds" });
    if (item.grind === grind) continue;
    if (setAside.includes(item.id)) throw new Refused("too_late", { why: "set_aside", field: "grinds" });
    const [coffee] = await tx.shopping.menu([item.variantId]);
    const size = coffee?.sizes.find((s) => s.variantId === item.variantId);
    // The page offered it, and the shop does not grind it so anymore.
    if (!size?.grinds.includes(grind)) throw new Refused("changed_meanwhile", { field: "grinds" });
    await tx.orders.changeItem(item.id, { grind });
    isChanged = true;
  }
  return isChanged;
}

/** They pick it up after all. */
async function nobodyPaysPostage(tx: Tx, order: OrderRecord, now: Date): Promise<void> {
  if (!order.shop.pickup) throw new Refused("invalid_request", { field: "get" });
  await postageBack(tx, order, now);
  // It was a pickup before, and they had paid for the box later.
  await givePostageBack(tx, order, { reason: "became_pickup", by: "customer", now });
}

export const plainAddress = ({
  overruled: _,
  ...address
}: Address & { readonly overruled?: boolean }): Address => address;

/** Only the postage goes back: the coffee stays sold. */
async function postageBack(tx: Tx, order: OrderRecord, now: Date): Promise<void> {
  const before = await tx.refunds.given(order.id);
  const parts = postageBackFor(
    { coffee: order.coffee, paidByUs: order.ours, tax: order.tax, shipping: order.shipping },
    before,
  );
  if (parts.amount === 0 || (await isWithTheBank(tx, order))) return;
  const { id } = await tx.refunds.add({
    orderId: order.id,
    parts,
    reason: "became_pickup",
    undoesSale: false,
    commissionBack: cents(0),
    cardFeeBack: cents(0),
    postageOnShop: cents(0),
    statementBy: addDays(localTime(now, order.shop.timeZone).day, 10),
    by: "customer",
    at: now,
    reportId: null,
    postagePaymentId: null,
    look: 1,
  });
  await tx.books.write(
    refundPaid({ ...parts, taxFiledBy: order.taxFiledBy, undone: null, postageSpent: cents(0) }),
    {
      roasteryId: order.shop.id,
      checkoutId: order.checkoutId,
      orderId: order.id,
      ref: id,
      at: now,
    },
  );
  await tx.outbox.add({ kind: "refund", about: { refundId: id } });
}

/**
 * What the mail says about an address. The customer can overrule it, and the page has said what follows. True: nobody has looked at it,
 * because the mail was silent. Then somebody does later (`lookLater`).
 */
export async function refuseUnclear(
  labels: Pick<ShippingLabels, "checkAddress">,
  address: Address & { readonly overruled: boolean },
): Promise<boolean> {
  if (address.overruled) return false;
  const answer = await orWithout(() => labels.checkAddress(plainAddress(address)), {
    says: "nothing",
  } as const);
  if (answer.says !== "fine" && answer.says !== "nothing")
    throw new Refused("address_unclear", { ...answer });
  return answer.says === "nothing";
}

// ---- Postage that is paid later --------------------------------------------------------------------

/** What a box would cost, to the middle of the city. The exact price is asked with the address, and the lower one counts. */
export function postageShown(order: Pick<OrderRecord, "shop" | "items">): Cents | null {
  if (!order.shop.ships) return null;
  return boxPrice(order.shop, boxOf(order.items).grams)?.price ?? null;
}

export interface PayPostageInput {
  readonly number: string;
  readonly address: Address & { readonly overruled: boolean };
  /** Whoever is signed in. Their kept cards pay, also for an order that they bought as a guest in the same browser. */
  readonly payer: string | null;
  readonly cardToken: string;
  /** The amount on the button. */
  readonly total: Cents;
  readonly returnUrl: string;
}

export type PostageAnswer =
  | { readonly status: "paid" | "working"; readonly browserSecret: string | null }
  | { readonly status: "bank_asks"; readonly browserSecret: string }
  | { readonly status: "declined"; readonly because: string };

/** A pickup is shipped after all (Web 3.39), or a box with a wrong address goes out again (3.20). */
export function makePayPostage({
  unit,
  clock,
  labels,
  payments,
  settlePostage,
}: OrderDeps & {
  readonly labels: ShippingLabels;
  readonly payments: Pick<PaymentGateway, "begin" | "charge" | "giveUp">;
  readonly settlePostage: (paymentId: string) => Promise<void>;
}) {
  /**
   * The bank had asked them something, they closed its window, and now they try another card. The first payment has to end before
   * the second begins, or both go through. An answer: it was paid after all a moment ago, or the bank is still at it.
   */
  const endEarlier = async (orderId: string): Promise<PostageAnswer | null> => {
    const earlier = await unit.run(SYSTEM, (tx) => tx.postage.openOf(orderId));
    if (!earlier) return null;
    // Another window has pressed a moment ago, and has not come to the card yet.
    const isNew = clock.now().getTime() - earlier.since.getTime() < AT_THE_BANK_MS;
    if (!earlier.paymentId && isNew) return { status: "working", browserSecret: null };
    const is = earlier.paymentId ? await payments.giveUp(earlier.paymentId) : "done";
    if (is === "working") return { status: "working", browserSecret: null };
    if (earlier.paymentId && is === "was_paid") {
      await settlePostage(earlier.paymentId);
      return { status: "paid", browserSecret: null };
    }
    await unit.run(SYSTEM, (tx) => tx.postage.failed(earlier.id));
    return null;
  };
  return async (who: Who, input: PayPostageInput): Promise<PostageAnswer> => {
    /** Is it possible, and why? A box on its way back can be paid for already. */
    const look = async (tx: Tx) => {
      const order = await tx.orders.get({ number: input.number });
      await mayLeaveTheShop(tx, order);
      const early = isComingBack(order) && (await tx.choices.openOf(order.id))?.kind === "returned";
      const because: PostageBecause = order.cameBack || early ? "send_again" : "ship_instead";
      if (!early) may(order, because, "customer", clock.now());
      return { order, because };
    };
    const { order } = await unit.run(who, look);
    const shown = postageShown(order);
    if (shown === null) throw new Refused("does_not_ship_there", { region: input.address.region });
    if (!order.shop.market.shipsTo.includes(input.address.region.toUpperCase())) {
      throw new Refused("does_not_ship_there", {
        region: input.address.region.toUpperCase(),
        shipsTo: order.shop.market.shipsTo,
      });
    }
    const nobodyLooked = await refuseUnclear(labels, input.address);
    const to = plainAddress(input.address);
    const parcel = parcelOf(order.shop, boxOf(order.items).grams);
    const exact = await orWithout(() => labels.price({ from: addressOf(order.shop), to, parcel }), null);
    const amount = exact ? postageFor(shown, exact.price).customerPays : shown;
    if (amount > input.total) throw new Refused("total_changed", { totalCents: amount });
    const isIn = await endEarlier(order.id);
    if (isIn) return isIn;

    // Our row first. Its id is the key, so pressing twice pays once.
    const { id } = await unit.run(who, async (tx) => {
      const now = clock.now();
      const again = await look(tx);
      if (nobodyLooked) await lookLater(tx, { orderId: again.order.id }, now);
      return tx.postage.open({
        orderId: again.order.id,
        because: again.because,
        shipTo: to,
        amount,
        at: now,
      });
    });
    const { payer } = input;
    const holder = payer ? await unit.run(SYSTEM, (tx) => tx.accounts.cardHolder(payer)) : null;
    const paymentId = await payments
      .begin({
        one: `postage:${id}`,
        amount,
        currency: order.shop.market.currency,
        about: { postagePaymentId: id },
        description: `Postage for ${order.number}`,
        ...(holder ? { customer: holder } : {}),
      })
      .catch(async (error: unknown) => {
        // No card was asked, so they can press again at once.
        await unit.run(SYSTEM, (tx) => tx.postage.failed(id));
        throw error;
      });
    await unit.run(SYSTEM, (tx) => tx.postage.setPayment(id, paymentId));
    const state = await payments.charge(paymentId, {
      key: `postage_${id}_${input.cardToken}`,
      cardToken: input.cardToken,
      returnUrl: input.returnUrl,
    });
    switch (state.status) {
      case "paid":
        await settlePostage(state.paymentId);
        return { status: "paid", browserSecret: state.browserSecret ?? null };
      case "bank_asks":
        return { status: "bank_asks", browserSecret: state.browserSecret ?? "" };
      case "declined":
        await unit.run(SYSTEM, (tx) => tx.postage.failed(id));
        return { status: "declined", because: state.declinedBecause ?? "ask_the_bank" };
      default:
        return { status: "working", browserSecret: state.browserSecret ?? null };
    }
  };
}

/** The payment company says that the postage is paid. Only now the order becomes a parcel. */
export function makeSettlePostage({
  unit,
  clock,
  payments,
}: OrderDeps & { readonly payments: Pick<PaymentGateway, "state"> }) {
  return async (paymentId: string): Promise<void> => {
    const state = await payments.state(paymentId);
    if (state.status !== "paid" || !("postagePaymentId" in state.about)) return;
    const { postagePaymentId } = state.about;
    await unit.run(SYSTEM, async (tx) => {
      const now = clock.now();
      const p = await tx.postage.get(postagePaymentId);
      if (p.status === "paid") return;
      await tx.postage.paid(p.id, paymentId, now);
      const order = await tx.orders.get({ id: p.orderId });
      const about = { roasteryId: order.shop.id, checkoutId: order.checkoutId, orderId: order.id, at: now };
      await tx.books.write(postagePaid(p.amount), { ...about, ref: paymentId });
      const open = await tx.choices.openOf(order.id);
      if (p.because === "send_again" && isComingBack(order) && open?.kind === "returned") {
        const plan = { option: "ship", shipTo: p.shipTo, paid: true } as const;
        await planReturn(tx, order, open, plan, { kind: "system" }, now);
        await tx.outbox.add({
          kind: "email",
          email: "order_changed",
          about: { orderId: order.id, what: "ship,later", at: now.toISOString() },
        });
        return;
      }
      try {
        await becomeParcel(tx, order, p.because, p.shipTo, { kind: "system" }, now);
      } catch (error) {
        if (!(error instanceof Refused)) throw error;
        // Handed over in the same minute, or paid in another window, too. This one was for nothing.
        await givePostageBack(tx, order, { reason: "became_pickup", by: "rule", now, only: p.id });
      }
    });
  };
}

/** Half an hour after it was started. It can be tried again. */
const UNFINISHED_MINUTES = 30;

export const makeCloseUnfinishedPostage =
  ({
    unit,
    clock,
    payments,
    settlePostage,
  }: OrderDeps & {
    readonly payments: Pick<PaymentGateway, "giveUp">;
    readonly settlePostage: (paymentId: string) => Promise<void>;
  }) =>
  async (): Promise<number> => {
    const before = new Date(clock.now().getTime() - UNFINISHED_MINUTES * 60_000);
    const open = await unit.run(SYSTEM, (tx) => tx.postage.unfinished(before));
    return oneByOne(open, async (p) => {
      const is = p.paymentId ? await payments.giveUp(p.paymentId) : "done";
      if (is === "working") return 0;
      if (p.paymentId && is === "was_paid") await settlePostage(p.paymentId);
      else await unit.run(SYSTEM, (tx) => tx.postage.failed(p.id));
      return 1;
    });
  };
