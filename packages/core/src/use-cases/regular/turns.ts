import { HelperSilent, orWithout } from "../../ports/helper-silent";
import type { PaymentGateway } from "../../ports/payment-gateway";
import type { Secrets } from "../../ports/secrets";
import type { ShippingLabels } from "../../ports/shipping-labels";
import type { UnitOfWork } from "../../ports/unit-of-work";
import {
  CARD_FAILS,
  canComeOn,
  type EachTime,
  goesOnAt,
  isAfterLastDay,
  isNotSo,
  LATEST_CHARGE_MINUTES,
  priceOfTurn,
} from "../../regular/rhythm";
import type { Clock } from "../../shared/clock";
import { type Cents, cents } from "../../shared/money";
import { SYSTEM } from "../../shared/who";
import { addressKey } from "../account/learn";
import { price, type SettlePayment } from "../buy";
import { addressOf, boxPrice, type MenuCoffee, parcelOf } from "../menu";
import { allOf, oneByOne } from "../one-by-one";
import type { CheckoutWish, Tx } from "../tx";
import type { PausedBecause, RegularOrder, Turn } from "./book";
import { coffeeOf, letGo, planNext, skipTurn } from "./plan";
import { sizeOf, weightOf, whyNotNow } from "./terms";

// What the clock does with regular orders (docs/JOBS_AND_MESSAGES.md). The day before orders close, at eight, we say what will be
// charged and ask the bank to keep it ready. When orders close it is charged, and becomes an order like every other one.

export interface RegularDeps {
  readonly unit: UnitOfWork<Tx>;
  readonly clock: Clock;
  readonly payments: Pick<PaymentGateway, "setAside" | "take" | "giveUp">;
  readonly labels: Pick<ShippingLabels, "price">;
  readonly secrets: Pick<Secrets, "fingerprint">;
  readonly settlePayment: SettlePayment;
}

export interface Ask {
  readonly regularId: string;
  readonly turnId: string;
  readonly round: number;
  readonly checkoutId: string;
  readonly amount: Cents;
  readonly currency: string;
  readonly customer: string;
  readonly card: string;
  readonly shop: string;
  /** What this turn costs, and what the ones after it cost if that is more. */
  readonly agreed: RegularOrder["agreed"];
  readonly next: RegularOrder["next"];
}

export type Told = "set_aside" | "card_failed" | "nothing";

export function makeRegularTurns(deps: RegularDeps) {
  const { unit, clock, payments, labels, secrets, settlePayment } = deps;

  /** What the label costs to this address. Asked outside of a transaction. If the service is silent the agreed price stays. */
  async function exactPostage(id: string): Promise<Cents | null> {
    const box = await unit.run(SYSTEM, async (tx) => {
      const r = await tx.regulars.get(id);
      if (r?.get !== "shipping" || !r.addressId) return null;
      const coffee = await coffeeOf(tx, r);
      const to = (await tx.accounts.addresses(r.person.userId)).find((a) => a.id === r.addressId);
      return to
        ? { from: addressOf(coffee.shop), to, parcel: parcelOf(coffee.shop, weightOf(coffee, r)) }
        : null;
    });
    if (!box) return null;
    return (await orWithout(() => labels.price(box), null))?.price ?? null;
  }

  /** "$48.13 on Thursday evening" (Web 5.50), or "Your card did not work" (5.51). */
  async function tell(id: string): Promise<Told> {
    const postage = await exactPostage(id);
    const ask = await unit.run(SYSTEM, (tx) => prepare(tx, id, postage, clock.now()));
    if (!ask) return "nothing";
    // The key is the checkout: asked twice, the money is set aside once.
    const state = await payments.setAside({
      key: `aside:${ask.checkoutId}`,
      amount: ask.amount,
      currency: ask.currency,
      customer: ask.customer,
      card: ask.card,
      about: { checkoutId: ask.checkoutId },
      description: `${ask.shop}, regular order`,
    });
    return unit.run(SYSTEM, async (tx) => {
      const now = clock.now();
      const r = await tx.regulars.get(id);
      const turn = r && (await tx.regulars.openTurn(id));
      // Somebody skipped or changed it while the bank was asked.
      if (!r || turn?.checkoutId !== ask.checkoutId) {
        if (state) await tx.outbox.add({ kind: "let_go", about: { paymentId: state.paymentId } });
        return "nothing";
      }
      if (!state) {
        await waitFor(tx, r, turn, "card", now);
        return "card_failed";
      }
      await tx.checkouts.setPayment(ask.checkoutId, { paymentId: state.paymentId });
      const status = state.status === "set_aside" ? "set_aside" : "card_failed";
      await tx.regulars.saveTurn(turn.id, { status, toldAt: now });
      // From now on they know both.
      await tx.regulars.change(id, { agreed: ask.agreed, next: ask.next });
      const about = { regularId: id, turnId: turn.id, round: String(turn.round) };
      await tx.outbox.add(
        status === "set_aside"
          ? {
              kind: "email",
              email: "regular_soon",
              about: ask.next
                ? { ...about, unit: String(ask.next.unit), shipping: String(ask.next.shipping) }
                : about,
            }
          : {
              kind: "email",
              email: "regular_no_card",
              about: { ...about, because: state.declinedBecause ?? "ask_the_bank" },
            },
      );
      return status;
    });
  }

  /** Whether it can be had, what it costs, and a checkout for it. Null: there is nothing to ask the bank. */
  async function prepare(tx: Tx, id: string, postage: Cents | null, now: Date): Promise<Ask | null> {
    const r = await tx.regulars.get(id);
    if (r?.status !== "active") return null;
    const turn = await tx.regulars.openTurn(id);
    if (turn?.status !== "planned" || !turn.tellAt || turn.tellAt > now) return null;
    if (!turn.chargeAt || turn.chargeAt <= now) {
      await skipTurn(tx, r, turn, "too_late", now);
      await planNext(tx, r, now);
      return null;
    }
    const coffee = await coffeeOf(tx, r);
    const { shop } = coffee;
    const isTooLate = isAfterLastDay(
      await tx.notices.lastOrderOn(shop.id),
      { day: turn.plannedOn, closes: turn.chargeAt },
      shop.timeZone,
    );
    const over = (await tx.shopping.isStopped(r.person))
      ? "us"
      : shop.status === "offboarded" || isTooLate
        ? "shop_left"
        : null;
    if (over) {
      await endRegular(tx, r, over, now);
      return null;
    }
    const no = await whyNotNow(tx, coffee, r);
    if (no === "gone" || isNotSo(no)) {
      await waitFor(tx, r, turn, no === "gone" ? "coffee_gone" : no, now);
      return null;
    }
    // They are back before orders for this roast close, so it comes. We say it today, because everybody hears it the day before.
    const isBackInTime =
      no === "shop_away" &&
      canComeOn(
        { day: turn.roastOn ?? turn.plannedOn, closes: turn.chargeAt },
        { why: no, backOn: shop.pausedUntil },
        shop.timeZone,
      );
    if (no && !isBackInTime) {
      await skipTurn(tx, r, turn, no, now);
      await planNext(tx, r, now);
      return null;
    }
    const roast = coffee.roasts.find((x) => x.id === turn.roastId);
    if (!roast) {
      await planNext(tx, r, now);
      return null;
    }
    const customer = await tx.accounts.cardHolder(r.person.userId);
    const to =
      r.get === "shipping"
        ? (await tx.accounts.addresses(r.person.userId)).find((a) => a.id === r.addressId)
        : undefined;
    if (!customer || (r.get === "shipping" && !to)) {
      await waitFor(tx, r, turn, "card", now);
      return null;
    }

    const cost = costNow(coffee, r, postage);
    // A higher price that we have said counts from the turn after the one in which we said it, also when that one is asked again.
    const said = r.next && turn.plannedOn > r.next.after ? r.next : r.agreed;
    const { pays, later } = priceOfTurn(said, cost);
    const base = {
      regularId: id,
      turnId: turn.id,
      round: turn.round,
      customer,
      card: r.card.id,
      shop: shop.name,
      agreed: pays,
      next: later && { ...later, after: turn.plannedOn },
    };
    if (turn.checkoutId) {
      // The bank was silent a minute ago. The same question again.
      const checkout = await tx.checkouts.get(turn.checkoutId);
      if (checkout.status === "open")
        return { ...base, checkoutId: checkout.id, amount: checkout.total, currency: checkout.currency };
    }
    const address = to ? { ...to, overruled: true } : null;
    const addressHash = address ? addressKey(secrets, address) : null;
    const wish: CheckoutWish = {
      lines: [{ variantId: r.variantId, grind: r.grind, quantity: r.quantity, from: "roast", saw: null }],
      shops: [{ roasteryId: shop.id, get: r.get, trips: "one" }],
      name: r.name,
      address,
      cameFrom: {},
      postage: r.get === "shipping" ? { [shop.id]: pays.shipping } : {},
    };
    const bag = await price(
      tx,
      now,
      wish,
      { person: r.person, cameFrom: {}, addressHash, postage: wish.postage },
      { menu: [asAgreed(coffee, r, pays, roast.id)] },
    );
    if (bag.orders.length !== 1) throw new Error(`Regular order ${id} cannot be priced`);
    const { currency } = shop.market;
    const { id: checkoutId } = await tx.checkouts.start({ person: r.person, currency, wish, at: now });
    await tx.checkouts.writeDrafts(checkoutId, bag.orders, wish, addressHash);
    await tx.checkouts.setPayment(checkoutId, {
      card: { fingerprint: null, brand: r.card.brand, last4: r.card.last4 },
    });
    await tx.regulars.saveTurn(turn.id, { checkoutId });
    return { ...base, checkoutId, amount: bag.total, currency };
  }

  /** Orders have closed. Now it is charged. */
  async function charge(id: string): Promise<void> {
    const paymentId = await unit.run(SYSTEM, async (tx) => {
      const now = clock.now();
      const r = await tx.regulars.get(id);
      const turn = r && (await tx.regulars.openTurn(id));
      if (r?.status !== "active" || turn?.status !== "set_aside" || !turn.chargeAt || turn.chargeAt > now)
        return null;
      if (now.getTime() - turn.chargeAt.getTime() > LATEST_CHARGE_MINUTES * 60_000) {
        await skipTurn(tx, r, turn, "too_late", now);
        await planNext(tx, r, now);
        return null;
      }
      if (await tx.shopping.isOff("take_payments")) return null;
      // They take a break since we have told it. A new order is the last thing they want now, and the page says that they are away.
      const coffee = await coffeeOf(tx, r);
      const stands = { why: await whyNotNow(tx, coffee, r), backOn: coffee.shop.pausedUntil };
      const at = { day: turn.roastOn ?? turn.plannedOn, closes: turn.chargeAt };
      if (!canComeOn(at, stands, coffee.shop.timeZone, true)) {
        await skipTurn(tx, r, turn, "shop_away", now);
        await planNext(tx, r, now);
        return null;
      }
      const roast = turn.roastId ? await tx.roasts.get(turn.roastId) : null;
      const isThere =
        roast?.roastOn === turn.roastOn && (roast?.status === "open" || roast?.status === "closed");
      if (!isThere || !turn.checkoutId) {
        await skipTurn(tx, r, turn, "no_roast", now);
        await planNext(tx, r, now);
        return null;
      }
      const checkout = await tx.checkouts.get(turn.checkoutId);
      // From here on it is being paid, and whoever leaves in this second waits for the end of it.
      if (checkout.paymentId)
        await tx.checkouts.setPayment(checkout.id, { paying: { since: now, bankAsks: false } });
      return checkout.paymentId;
    });
    if (!paymentId) return;
    const state = await payments.take(paymentId);
    if (state.status === "paid") {
      await settlePayment(paymentId);
      return;
    }
    // The bank kept it ready and says no now. It is rare, and it is not the time to ask for another card.
    await unit.run(SYSTEM, async (tx) => {
      const r = await tx.regulars.get(id);
      const turn = r && (await tx.regulars.openTurn(id));
      if (r && turn?.status === "set_aside") await noCard(tx, r, turn, clock.now());
    });
  }

  const inTx =
    (work: (tx: Tx, r: RegularOrder, now: Date) => Promise<unknown>) =>
    (id: string): Promise<void> =>
      unit.run(SYSTEM, async (tx) => {
        const r = await tx.regulars.get(id);
        if (r) await work(tx, r, clock.now());
      });

  /** Before a roast closes, so that the shop's list is whole. Also asked by itself every minute. */
  async function chargeDue(): Promise<void> {
    const { charge: due } = await unit.run(SYSTEM, (tx) => tx.regulars.due(clock.now()));
    await oneByOne(due, charge);
  }

  return {
    /** Asks the bank for one of them now, if its time has come. For the page of somebody who has just changed it. */
    tellOne: tell,
    chargeDue,
    /** Every ten minutes: which roast is the next one, and pauses that end. */
    async plan(): Promise<void> {
      const due = await unit.run(SYSTEM, (tx) => tx.regulars.due(clock.now()));
      await allOf(
        () => oneByOne(due.goOn, inTx(goOnWhenDue)),
        () => oneByOne(due.plan, inTx(planNext)),
      );
    },
    /** Every minute: those whose card did not work until orders closed, and those of tomorrow. */
    async tell(): Promise<void> {
      const due = await unit.run(SYSTEM, (tx) => tx.regulars.due(clock.now()));
      const withoutCard = inTx(async (tx, r, now) => {
        const turn = await tx.regulars.openTurn(r.id);
        if (turn?.status === "card_failed" && turn.chargeAt && turn.chargeAt <= now)
          await noCard(tx, r, turn, now);
      });
      await allOf(
        () => oneByOne(due.over, withoutCard),
        () => oneByOne(due.tell, tell),
      );
    },
    /** The bank lets money go that nobody wants anymore. */
    async letGo(paymentId: string): Promise<void> {
      const is = await payments.giveUp(paymentId);
      if (is === "was_paid") await settlePayment(paymentId);
      // The queue asks again.
      if (is === "working") throw new HelperSilent("Stripe");
    },
  };
}
export type RegularTurns = ReturnType<typeof makeRegularTurns>;

/** What it costs today: the price on the page, and the box to this address if that is cheaper than the page says. */
export function costNow(
  coffee: MenuCoffee,
  r: Pick<RegularOrder, "variantId" | "quantity" | "get">,
  exact: Cents | null,
): RegularOrder["agreed"] {
  const size = sizeOf(coffee, r);
  const unit = size?.price ?? cents(0);
  if (r.get === "pickup") return { unit, shipping: cents(0) };
  const free = coffee.shop.freeShippingFrom;
  if (free !== null && unit * r.quantity >= free) return { unit, shipping: cents(0) };
  const page = boxPrice(coffee.shop, weightOf(coffee, r))?.price ?? cents(0);
  return { unit, shipping: exact !== null && exact < page ? exact : page };
}

/**
 * The coffee with the price and the postage they said yes to, and only the roast of this turn, in which their place is kept. The shop is there, or back
 * in time.
 */
function asAgreed(coffee: MenuCoffee, r: RegularOrder, pays: EachTime, roastId: string): MenuCoffee {
  return {
    ...coffee,
    // Whether the box is free was said, too. The shop can have another rule by now.
    shop: { ...coffee.shop, takesOrders: true, freeShippingFrom: pays.shipping === 0 ? cents(0) : null },
    sizes: coffee.sizes.map((s) => (s.variantId === r.variantId ? { ...s, price: pays.unit } : s)),
    roasts: coffee.roasts.filter((x) => x.id === roastId).map((x) => ({ ...x, room: null })),
  };
}

/** Orders have closed and no card worked. After three in a row it waits until somebody picks one. */
async function noCard(tx: Tx, r: RegularOrder, turn: Turn, now: Date): Promise<void> {
  await skipTurn(tx, r, turn, "card", now);
  if ((await tx.regulars.cardFails(r.id)) >= CARD_FAILS) {
    await tx.regulars.change(r.id, { paused: { because: "card", until: null } });
    return;
  }
  await planNext(tx, r, now);
}

/** It cannot go on by itself, so it waits and we say why. Nothing is charged while it does. */
async function waitFor(
  tx: Tx,
  r: RegularOrder,
  turn: Turn | null,
  because: Exclude<PausedBecause, "customer">,
  now: Date,
): Promise<void> {
  if (turn) {
    await letGo(tx, turn, now);
    await tx.regulars.dropTurn(turn.id);
  }
  await tx.regulars.change(r.id, { paused: { because, until: null } });
  await tx.outbox.add({ kind: "email", email: "regular_waits", about: { regularId: r.id, because } });
}

/**
 * Two accounts of one person become one. The same coffee in both: the one that comes along ends. A card lies with the number that its account
 * has at the payment company, and only one of the two numbers stays. So the others wait until somebody picks a card.
 */
export async function bringAlong(
  tx: Tx,
  o: { readonly from: string; readonly to: string; readonly keepsCards: boolean },
  now: Date,
): Promise<void> {
  const allOfOne = async (userId: string): Promise<RegularOrder[]> => {
    const found: RegularOrder[] = [];
    for (const id of await tx.regulars.ofPerson(userId)) {
      const r = await tx.regulars.get(id);
      if (r) found.push(r);
    }
    return found;
  };
  const theirs = await allOfOne(o.to);
  for (const r of await allOfOne(o.from)) {
    const isSame = (t: RegularOrder) => t.variantId === r.variantId && t.grind === r.grind && t.get === r.get;
    if (theirs.some(isSame)) await endRegular(tx, r, "us", now);
    else if (!o.keepsCards) await waitFor(tx, r, await tx.regulars.openTurn(r.id), "card", now);
  }
}

/** It ends, and we say so. */
export async function endRegular(
  tx: Tx,
  r: RegularOrder,
  because: "customer" | "us" | "shop_left",
  now: Date,
): Promise<void> {
  const turn = await tx.regulars.openTurn(r.id);
  if (turn) await skipTurn(tx, r, turn, "stopped", now);
  await tx.regulars.change(r.id, { stopped: { because, at: now } });
  await tx.outbox.add({ kind: "email", email: "regular_stopped", about: { regularId: r.id } });
}

/** The last day of a shop is over (Web 9.6). Nobody waits for a roast that does not come, and what the bank set aside goes back. */
export async function endRegularsAt(tx: Tx, shopId: string, now: Date): Promise<void> {
  for (const id of await tx.regulars.atShop(shopId)) {
    const r = await tx.regulars.get(id);
    if (r) await endRegular(tx, r, "shop_left", now);
  }
}

/** A pause is over in a few days: it goes on, and we say so in time to pause it longer. */
async function goOnWhenDue(tx: Tx, r: RegularOrder, now: Date): Promise<void> {
  if (r.status !== "paused" || !r.paused?.until) return;
  const { timeZone } = (await coffeeOf(tx, r)).shop;
  if (goesOnAt(r.paused.until, timeZone) > now) return;
  await tx.regulars.change(r.id, { status: "active" });
  await planNext(tx, { ...r, status: "active", paused: null }, now);
  await tx.outbox.add({
    kind: "email",
    email: "regular_goes_on",
    about: { regularId: r.id, day: r.paused.until },
  });
}
