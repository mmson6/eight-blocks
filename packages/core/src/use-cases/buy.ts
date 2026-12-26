import { orderPaid, shopGets } from "../books/entries";
import { CHOICES, whenSilent } from "../orders/choices";
import { applyAction } from "../orders/transitions";
import { HelperSilent, orWithout } from "../ports/helper-silent";
import type { PaymentGateway, PaymentState } from "../ports/payment-gateway";
import type { Secrets } from "../ports/secrets";
import type { Address, ShippingLabels } from "../ports/shipping-labels";
import type { UnitOfWork } from "../ports/unit-of-work";
import type { EveryWeeks } from "../regular/rhythm";
import type { Clock } from "../shared/clock";
import { localTime } from "../shared/local-time";
import { cents } from "../shared/money";
import { Refused } from "../shared/refused";
import { SYSTEM } from "../shared/who";
import { addressKey, doorOf, learnFrom } from "./account/learn";
import { closeOne } from "./close-checkout";
import { addressOf, type MenuCoffee } from "./menu";
import { oneByOne } from "./one-by-one";
import { beginGift, type GiftWish, readGift } from "./orders/gifts";
import { keepInvite } from "./points/invites";
import { type HistoryAt, type PricedBag, type PricedOrder, priceBag, type ShopWish } from "./price-bag";
import { beginRegular } from "./regular/begin";
import { planNext } from "./regular/plan";
import type {
  CameFrom,
  CheckoutRecord,
  CheckoutWish,
  OrderRecord,
  Person,
  RegularOffer,
  SeenBefore,
  Tx,
} from "./tx";

// From the bag to a paid order (docs/FLOWS.md, part 2). The browser is never believed: the server prices the
// bag when it opens, when the checkout starts, and once more before the card is charged. Only what Stripe
// itself tells our server makes a checkout paid.

/** Cards that were refused for one checkout (docs/JOBS_AND_MESSAGES.md, part 6). */
const MOST_DECLINES = 5;
/** A checkout that nobody finishes is closed after this many minutes. */
export const UNFINISHED_AFTER_MINUTES = 30;

interface Looked {
  readonly person: Person;
  readonly cameFrom: CameFrom;
  readonly card?: string | null;
  readonly addressHash?: string | null;
  /** This checkout does not count as an earlier one. */
  readonly without?: string;
  readonly postage?: Readonly<Record<string, number>>;
  readonly usePoints?: boolean;
}

/**
 * Everything `priceBag` wants to know, read in one go. `turn`: of a regular order. Its price and its roast are agreed already,
 * and the discount of a first order was for the first one.
 */
export async function price(
  tx: Tx,
  now: Date,
  wish: { readonly lines: CheckoutWish["lines"]; readonly shops: readonly ShopWish[] },
  seen: Looked,
  turn?: { readonly menu: readonly MenuCoffee[] },
): Promise<PricedBag> {
  return priceBag(wish.lines, wish.shops, await pricesFor(tx, now, wish, seen, turn));
}

/** What a price is made of. One look is enough to price the same coffees on several days. */
export async function pricesFor(
  tx: Tx,
  now: Date,
  wish: { readonly lines: CheckoutWish["lines"] },
  seen: Looked,
  turn?: { readonly menu: readonly MenuCoffee[] },
): Promise<Parameters<typeof priceBag>[2]> {
  const menu = turn?.menu ?? (await tx.shopping.menu(wish.lines.map((l) => l.variantId)));
  const shops = [...new Map(menu.map((c) => [c.shop.id, c.shop])).values()];
  const shopIds = shops.map((s) => s.id);
  const known = await tx.shopping.history(shopIds, seen.person, {
    card: seen.card ?? null,
    addressHash: seen.addressHash ?? null,
    ...(seen.without ? { without: seen.without } : {}),
  });
  const plans = await tx.shopping.plans(shopIds);
  const noDiscount = turn !== undefined || (await tx.shopping.isOff("first_order_discount"));
  const rules = await tx.shopping.discountRules([...new Set(shops.map((s) => s.market.id))], now);
  const market = shops[0]?.market;
  const { userId } = seen.person;
  const cardRate = market ? await tx.shopping.cardRate(market.id) : { rateBps: 0, fixed: cents(0) };
  return {
    now,
    menu,
    history: (id) => historyAt(known.get(id), seen.cameFrom[id] !== undefined),
    plans: (id) => plans.get(id) ?? { plans: [], assignments: [], noticeGivenAt: null },
    discountFor: (shop) => (noDiscount ? null : (rules.get(shop.market.id) ?? null)),
    taxRates: await tx.shopping.taxRates([...new Set(shops.map((s) => s.region))]),
    cardRate,
    mailHolidays: await tx.shopping.mailHolidays(localTime(now, shops[0]?.timeZone ?? "UTC").day),
    exactPostage: new Map(Object.entries(seen.postage ?? {}).map(([id, amount]) => [id, cents(amount)])),
    points: {
      have: userId ? await tx.points.free(userId, seen.without) : null,
      use: userId !== null && seen.usePoints === true,
      policy: await tx.points.policy(now),
    },
  };
}

/** Who brought them is decided once. Until then a shop's own link or code in this browser counts. */
function historyAt(known: SeenBefore | undefined, cameThroughTheShop: boolean): HistoryAt {
  return {
    acquisition: known?.broughtBy ?? (cameThroughTheShop ? "roastery" : "platform"),
    orderSeq: known?.ordered ? "repeat" : "first",
    hadDiscount: known?.hadDiscount ?? false,
  };
}

export interface LookAtBagInput {
  readonly person: Person;
  readonly cameFrom: CameFrom;
  readonly lines: CheckoutWish["lines"];
  readonly shops: readonly ShopWish[];
  /** "Use 184P" is on. Without an account it means nothing. */
  readonly usePoints?: boolean;
}

export type LookAtBag = (input: LookAtBagInput) => Promise<PricedBag>;

export function makeLookAtBag({
  unit,
  clock,
}: {
  readonly unit: UnitOfWork<Tx>;
  readonly clock: Clock;
}): LookAtBag {
  return ({ lines, shops, ...seen }) =>
    unit.run(SYSTEM, (tx) => price(tx, clock.now(), { lines, shops }, seen));
}

export interface StartCheckoutInput extends LookAtBagInput {
  readonly name: string;
  readonly address: CheckoutWish["address"];
  /** "Send it regularly" (Web 12.6): this is the first one, and it goes on every so many weeks. */
  readonly everyWeeks?: EveryWeeks | null;
  /** The word of a friend's link that was opened in this browser. */
  readonly invitedBy?: string | null;
  /** For somebody else (Web 12.9). With an address, or with the email of the friend who says it. */
  readonly gift?: GiftWish | null;
  /** The customer went back and started again: the first checkout is closed. */
  readonly insteadOf: string | null;
}

export interface CheckoutStarted {
  readonly checkoutId: string;
  readonly bag: PricedBag;
  /** The one before is over. False: there was none, or it was paid after all. */
  readonly replaced: boolean;
}

export type StartCheckout = (input: StartCheckoutInput) => Promise<CheckoutStarted>;

export interface StartCheckoutDeps {
  readonly unit: UnitOfWork<Tx>;
  readonly clock: Clock;
  readonly labels: ShippingLabels;
  readonly secrets: Secrets;
  /** The sentence beside the button that begins a regular order. We keep it with the yes. */
  readonly saysRegular: (offer: RegularOffer) => string;
}

export function makeStartCheckout({
  unit,
  clock,
  labels,
  secrets,
  saysRegular,
}: StartCheckoutDeps): StartCheckout {
  return async (input) => {
    const now = clock.now();
    const { person, cameFrom, lines, shops, name, address } = input;
    const usePoints = input.usePoints === true && person.userId !== null;
    if (!person.userId && !person.email) throw new Refused("invalid_request", { field: "email" });
    const everyWeeks = input.everyWeeks ?? null;
    if (everyWeeks) {
      // Whoever wants to change or stop it later needs a door of their own.
      if (!person.userId) throw new Refused("sign_in");
      if (lines.length !== 1 || lines[0]?.from !== "roast")
        throw new Refused("invalid_request", { field: "lines" });
    }
    const gift = input.gift ? readGift(input.gift, address) : null;
    if (gift && (everyWeeks || lines.length !== 1 || lines[0]?.from !== "roast"))
      throw new Refused("invalid_request", { field: "lines" });

    const first = await unit.run(SYSTEM, (tx) => price(tx, now, { lines, shops }, { person, cameFrom }));
    refuseWhatCannotBeBought(first);
    const boxes = first.orders.filter((o) => o.get === "shipping");
    if (gift && boxes.length !== first.orders.length)
      throw new Refused("does_not_ship_there", { region: address?.region.toUpperCase() ?? null });
    let postage: Record<string, number> = {};
    // Whoever asks the friend pays the postage that stands on the page. It is never more than that later.
    if (boxes.length > 0 && !gift?.ask) {
      if (!address) throw new Refused("invalid_request", { field: "address" });
      await refuseBadAddress(labels, address, boxes);
      postage = await askForPostage(labels, address, boxes);
    }

    const addressHash = doorOf(secrets, { address, gift });
    const wish: CheckoutWish = {
      lines,
      shops,
      name,
      // The next boxes of a regular order go there, too. The door of a friend is not one of ours to keep.
      address: address && (everyWeeks || gift) ? { ...address, keep: everyWeeks !== null } : address,
      cameFrom,
      postage,
      usePoints,
      ...(input.invitedBy ? { invitedBy: input.invitedBy } : {}),
      ...(gift ? { gift } : {}),
    };
    return unit.run(SYSTEM, async (tx) => {
      if (await tx.shopping.isOff("take_orders")) throw new Refused("closed_for_a_moment");
      if (await tx.shopping.isStopped(person)) throw new Refused("not_yours", { why: "account_stopped" });
      if (everyWeeks && person.userId) await refuseTwin(tx, secrets, person.userId, wish);
      const replaced = input.insteadOf !== null && (await closeOne(tx, input.insteadOf, now));
      const bag = await price(tx, now, wish, { person, cameFrom, addressHash, postage, usePoints });
      const currency = bag.orders[0]?.shop.market.currency ?? "USD";
      const full = everyWeeks ? { ...wish, regular: agreedTo(bag, everyWeeks, saysRegular) } : wish;
      const { id } = await tx.checkouts.start({ person, currency, wish: full, at: now });
      await tx.checkouts.writeDrafts(id, bag.orders, full, addressHash);
      return { checkoutId: id, bag, replaced };
    });
  };
}

/** What every further one costs, and the words that say so. */
function agreedTo(
  bag: PricedBag,
  everyWeeks: EveryWeeks,
  says: (offer: RegularOffer) => string,
): NonNullable<CheckoutWish["regular"]> {
  const [order] = bag.orders;
  const [line] = bag.lines;
  const offer: RegularOffer = {
    everyWeeks,
    get: order?.get ?? "pickup",
    quantity: line?.quantity ?? 1,
    unitCents: line?.price ?? 0,
    shippingCents: order?.shipping ?? 0,
  };
  return { everyWeeks, terms: { ...offer, text: says(offer) } };
}

/** Two of the same would be a mistake. Two bags each time are a quantity of two. */
async function refuseTwin(
  tx: Tx,
  secrets: Pick<Secrets, "fingerprint">,
  userId: string,
  { lines, shops, address }: CheckoutWish,
): Promise<void> {
  const [line] = lines;
  const get = shops[0]?.get ?? "pickup";
  if (!line) return;
  const addressId =
    get === "shipping" && address
      ? ((await tx.accounts.addresses(userId)).find(
          (a) => addressKey(secrets, a) === addressKey(secrets, address),
        )?.id ?? "")
      : null;
  if (addressId === "") return;
  const id = await tx.regulars.twin({ userId, variantId: line.variantId, grind: line.grind, get, addressId });
  if (id) throw new Refused("invalid_request", { why: "goes_on_already", regularId: id });
}

function refuseWhatCannotBeBought(bag: PricedBag): void {
  if (bag.lines.length === 0) throw new Refused("invalid_request", { field: "lines" });
  const stuck = bag.lines.find((l) => l.problem !== null);
  if (!stuck) return;
  throw new Refused(stuck.problem === "shop_paused" ? "shop_paused" : "sold_out", {
    variantId: stuck.wish.variantId,
    problem: stuck.problem,
  });
}

async function refuseBadAddress(
  labels: ShippingLabels,
  address: NonNullable<CheckoutWish["address"]>,
  boxes: readonly PricedOrder[],
): Promise<void> {
  const notThere = boxes.filter((o) => !o.shop.market.shipsTo.includes(address.region.toUpperCase()));
  if (notThere.length > 0) {
    throw new Refused("does_not_ship_there", {
      region: address.region.toUpperCase(),
      shipsTo: notThere[0]?.shop.market.shipsTo ?? [],
      roasteryIds: notThere.map((o) => o.shop.id),
    });
  }
  if (address.overruled) return;
  const answer = await orWithout(() => labels.checkAddress(address), { says: "nothing" } as const);
  if (answer.says !== "fine" && answer.says !== "nothing") {
    throw new Refused("address_unclear", { ...answer });
  }
}

/** The exact price of each label. If the service is silent, the price on the page counts. */
async function askForPostage(
  labels: ShippingLabels,
  to: Address,
  boxes: readonly PricedOrder[],
): Promise<Record<string, number>> {
  const prices: Record<string, number> = {};
  for (const box of boxes) {
    const answer = await orWithout(
      () => labels.price({ from: addressOf(box.shop), to, grams: box.grams }),
      null,
    );
    if (answer) prices[box.shop.id] = answer.price;
  }
  return prices;
}

export interface PayInput {
  readonly checkoutId: string;
  /** What the card fields gave us. The numbers themselves never reach our server. */
  readonly cardToken: string;
  /** The amount on the button. A higher one is never charged without asking. */
  readonly total: number;
  readonly returnUrl: string;
}

export type PayAnswer =
  | { readonly status: "paid" | "working" }
  | { readonly status: "bank_asks"; readonly browserSecret: string }
  | { readonly status: "declined"; readonly because: string; readonly triesLeft: number }
  /** Nothing was charged. The bag as it is now, and what is different. */
  | { readonly status: "changed"; readonly why: WhyChanged; readonly bag: PricedBag };
/** `points`: another window has used them in the meantime. */
export type WhyChanged = "roast" | "total" | "sold_out" | "points";

export type Pay = (input: PayInput) => Promise<PayAnswer>;

export interface PayDeps {
  readonly unit: UnitOfWork<Tx>;
  readonly clock: Clock;
  readonly payments: PaymentGateway;
  readonly secrets: Secrets;
  readonly settlePayment: SettlePayment;
}

export function makePay({ unit, clock, payments, secrets, settlePayment }: PayDeps): Pay {
  return async ({ checkoutId, cardToken, total, returnUrl }) => {
    const card = await payments.look(cardToken);
    const now = clock.now();

    type Ready = {
      readonly checkout: CheckoutRecord;
      readonly bag: PricedBag;
      /** Who keeps the cards of this person. */
      readonly holder: string | null;
    };
    const looked = await unit.run(SYSTEM, async (tx): Promise<Ready | PayAnswer> => {
      const checkout = await tx.checkouts.get(checkoutId);
      if (checkout.status === "paid") return { status: "paid" };
      if (checkout.status !== "open") throw new Refused("code_ended", { what: "checkout" });
      if (checkout.declines >= MOST_DECLINES) throw new Refused("too_often");
      if (await tx.shopping.isOff("take_payments")) throw new Refused("closed_for_a_moment");
      if (await tx.shopping.isStopped(checkout.person)) {
        throw new Refused("not_yours", { why: "account_stopped" });
      }

      const drafts = await tx.orders.ofCheckout(checkoutId);
      await tx.shopping.lockRoasts(drafts.flatMap((o) => (o.roastId ? [o.roastId] : [])));
      const { wish } = checkout;
      if (wish.usePoints && checkout.person.userId) await tx.points.lock(checkout.person.userId);
      const addressHash = doorOf(secrets, wish);
      const seen = { ...checkout, ...wish, addressHash, card: card.fingerprint, without: checkoutId };
      let bag = await price(tx, now, wish, seen);
      const changed = whatChanged(drafts, bag, total);
      if (!changed) {
        await tx.checkouts.writeDrafts(checkoutId, bag.orders, wish, addressHash);
        const redeemed = await tx.checkouts.redeem(checkoutId, checkout.person, {
          card: card.fingerprint,
          addressHash,
        });
        if (redeemed === "done") {
          await tx.points.hold(
            checkoutId,
            bag.orders.reduce((n, o) => n + o.points.points, 0),
          );
          await tx.checkouts.setPayment(checkoutId, { card });
          const { userId } = checkout.person;
          return { checkout, bag, holder: userId ? await tx.accounts.cardHolder(userId) : null };
        }
        // The other window was faster: priced again, now without the discount.
        bag = await price(tx, now, wish, seen);
      }
      await tx.checkouts.writeDrafts(checkoutId, bag.orders, wishAsItIsNow(wish, bag), addressHash);
      return { status: "changed", why: changed ?? "total", bag };
    });
    if ("status" in looked) return looked;

    const { checkout, bag, holder } = looked;
    // Without its number there the card cannot be kept, and then there would be no second time.
    if (checkout.wish.regular && !holder) throw new HelperSilent("Stripe");
    const state = await payments.pay({
      key: `${checkoutId}:${cardToken}`,
      amount: bag.total,
      currency: checkout.currency,
      cardToken,
      about: { checkoutId },
      returnUrl,
      description: bag.orders.map((o) => o.shop.name).join(", "),
      ...(checkout.paymentId ? { again: checkout.paymentId } : {}),
      ...(holder ? { customer: holder } : {}),
      ...(checkout.wish.regular ? { keepForLater: true } : {}),
    });
    const declines = checkout.declines + (state.status === "declined" ? 1 : 0);
    await unit.run(SYSTEM, (tx) =>
      tx.checkouts.setPayment(checkoutId, { paymentId: state.paymentId, declines }),
    );
    return answerTo(state, declines, settlePayment);
  };
}

async function answerTo(state: PaymentState, declines: number, settle: SettlePayment): Promise<PayAnswer> {
  switch (state.status) {
    case "paid":
      // The same way as the message from Stripe. Whichever comes first does the work, the other finds it done.
      await settle(state.paymentId);
      return { status: "paid" };
    case "bank_asks":
      return { status: "bank_asks", browserSecret: state.browserSecret ?? "" };
    case "declined":
      return {
        status: "declined",
        because: state.declinedBecause ?? "ask_the_bank",
        triesLeft: Math.max(0, MOST_DECLINES - declines),
      };
    case "working":
    case "set_aside":
      return { status: "working" };
  }
}

/**
 * Is it still what stood on the page? A lower total is simply charged, a higher one is asked about, and so is another
 * day: orders may have closed while somebody typed their address.
 */
function whatChanged(drafts: readonly OrderRecord[], bag: PricedBag, total: number): WhyChanged | null {
  const some = (what: "fewer" | "grind" | "day") =>
    bag.lines.some((l) => l.changed.some((c) => c.what === what));
  if (bag.lines.some((l) => l.problem !== null) || some("fewer") || some("grind")) return "sold_out";
  if (bag.orders.length !== drafts.length || some("day")) return "roast";
  const sameDays = bag.orders.every((o) =>
    drafts.some((d) => d.shop.id === o.shop.id && d.roastOn === o.roastOn && d.coffee >= 0),
  );
  if (!sameDays) return "roast";
  if (bag.total <= total) return null;
  const were = drafts.reduce((n, d) => n + d.points.used, 0);
  return bag.orders.reduce((n, o) => n + o.points.points, 0) < were ? "points" : "total";
}

/** From now on the customer has seen the new dates and prices. */
function wishAsItIsNow(wish: CheckoutWish, bag: PricedBag): CheckoutWish {
  return {
    ...wish,
    lines: bag.lines.map((l) => ({
      ...l.wish,
      grind: l.grind,
      quantity: l.quantity,
      saw: {
        priceCents: l.price,
        day: l.take === null ? null : l.take.from === "shelf" ? l.take.roastedOn : l.take.roast.roastOn,
      },
    })),
  };
}

/** Asks Stripe how a payment stands, and writes down what follows from it. Any number of times. */
export type SettlePayment = (paymentId: string) => Promise<void>;

export interface SettleDeps {
  readonly unit: UnitOfWork<Tx>;
  readonly clock: Clock;
  readonly secrets: Pick<Secrets, "fingerprint">;
  readonly payments: Pick<PaymentGateway, "state">;
}

export function makeSettlePayment({ unit, clock, secrets, payments }: SettleDeps): SettlePayment {
  return async (paymentId) => {
    const state = await payments.state(paymentId);
    const { about } = state;
    if (state.status !== "paid" || !("checkoutId" in about)) return;
    await unit.run(SYSTEM, async (tx) => {
      const { checkoutId } = about;
      const checkout = await tx.checkouts.get(checkoutId);
      if (checkout.status === "paid") return;
      if (checkout.paymentId === null) await tx.checkouts.setPayment(checkoutId, { paymentId });
      const now = clock.now();
      const orders = await tx.orders.ofCheckout(checkoutId);
      const [first] = orders;
      await tx.shopping.lockRoasts(orders.flatMap((o) => (o.roastId ? [o.roastId] : [])));
      // A turn of a regular order kept its place in the roast. From now on its order has it.
      const turn = await tx.regulars.turnOf(checkoutId);
      if (turn && first) await tx.regulars.saveTurn(turn.turnId, { status: "charged", orderId: first.id });
      for (const order of orders) await place(tx, order, paymentId, now);
      if (first) await beginGift(tx, first, checkout, now);
      await tx.checkouts.rememberWhoBrought(checkoutId, now);
      await tx.checkouts.setStatus(checkoutId, "paid", now);
      await learnFrom(tx, secrets, checkout, now);
      await keepInvite(tx, checkout, now);
      if (turn) {
        const regular = await tx.regulars.get(turn.regularId);
        if (regular) await planNext(tx, regular, now);
      } else if (checkout.wish.regular && first && state.keptCard && state.card) {
        const { brand, last4 } = state.card;
        await beginRegular(tx, secrets, {
          checkout,
          order: first,
          card: { id: state.keptCard, brand, last4 },
          now,
        });
      }
      await tx.outbox.add({ kind: "email", email: "receipt", about: { checkoutId } });
    });
  };
}

async function place(tx: Tx, draft: OrderRecord, paymentId: string, now: Date): Promise<void> {
  const to = applyAction(draft, "pay", "clock", now);
  await tx.orders.step(draft, { to, event: "placed", at: now, by: { kind: "system" } });
  const order: OrderRecord = { ...draft, status: to, statusSince: now, placedAt: now };
  await tx.orders.owe(order, shopGets(order));
  const { userId } = order.person;
  if (userId && order.points.used > 0) {
    await tx.points.add({
      userId,
      points: -order.points.used,
      because: "redeem",
      orderId: order.id,
      at: now,
    });
  }
  await tx.books.write(orderPaid({ ...order, pointsWorth: order.points.cents }), {
    roasteryId: order.shop.id,
    checkoutId: order.checkoutId,
    orderId: order.id,
    ref: paymentId,
    at: now,
  });
  await tx.outbox.add({ kind: "email", email: "shop_new_order", about: { orderId: order.id } });

  // Two people paid in the same moment for the last bag. The money is in, so the customer decides.
  const bagsAreThere = await tx.orders.takeFromShelf(order);
  if (!bagsAreThere || (await tx.orders.hasNoRoom(order))) {
    await tx.choices.open(order, {
      kind: "cannot_make",
      options: CHOICES.cannot_make.options,
      withoutAnswer: whenSilent("cannot_make"),
      answerBy: new Date(now.getTime() + 24 * 3_600_000),
      at: now,
    });
    await tx.outbox.add({ kind: "email", email: "cannot_make", about: { orderId: order.id } });
  }
}

/** Every few minutes: checkouts that nobody finished. Stripe is asked first, in case it was paid after all. */
export type CloseUnfinished = () => Promise<number>;

export function makeCloseUnfinished({
  unit,
  clock,
  payments,
  settlePayment,
}: {
  readonly unit: UnitOfWork<Tx>;
  readonly clock: Clock;
  readonly payments: Pick<PaymentGateway, "giveUp">;
  readonly settlePayment: SettlePayment;
}): CloseUnfinished {
  return async () => {
    const before = new Date(clock.now().getTime() - UNFINISHED_AFTER_MINUTES * 60_000);
    const old = await unit.run(SYSTEM, (tx) => tx.checkouts.unfinished(before));
    return oneByOne(old, async ({ id, paymentId }) => {
      const is = paymentId ? await payments.giveUp(paymentId) : "done";
      // Their bank takes its time. Stripe tells us the end, and we ask again until then.
      if (is === "working") return 0;
      if (paymentId && is === "was_paid") {
        await settlePayment(paymentId);
        // After half an hour their message should have been here. One of us looks why it was not.
        const hour = clock.now().toISOString().slice(0, 13);
        await unit.run(SYSTEM, async (tx) => {
          if (await tx.once(`no_news:${hour}`))
            await tx.outbox.add({ kind: "alarm", about: { what: "no_news", hour } });
        });
        return 0;
      }
      await unit.run(SYSTEM, (tx) => closeOne(tx, id, clock.now()));
      return 1;
    });
  };
}
