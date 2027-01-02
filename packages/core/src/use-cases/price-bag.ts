import { type Arrival, arrival, mailDayFrom } from "../orders/arrival";
import { type LineNow, lineNow, type Take, type Trip, tripsOf, type Wish } from "../orders/bag";
import { nextOpenDay, windowsOn } from "../orders/hold";
import {
  type PaidWithPoints,
  type PointsPolicy,
  payWithPoints,
  pointsEarned,
  worthOf,
} from "../points/points";
import { type CardRate, cardFees } from "../pricing/card-fee";
import { commissionCents, commissionFor } from "../pricing/commission";
import { type DiscountRule, firstOrderDiscount } from "../pricing/first-order";
import { orderTax, taxesPostage } from "../pricing/order-tax";
import { boxOf } from "../pricing/parcel";
import { postageFor } from "../pricing/postage";
import { type TaxRate, taxRateOn } from "../pricing/tax-rate";
import type { Acquisition, FeeQuote, OrderSeq, PricingData } from "../pricing/types";
import { atLocal, localTime } from "../shared/local-time";
import { type Cents, cents } from "../shared/money";
import { addDays, nextWorkday, type PlainDate } from "../shared/plain-date";
import { boxPrice, type MenuCoffee, type MenuShop, type MenuSize, onSaleNow, openDaysOf } from "./menu";

// From the bag in a browser to orders with every amount in them. Pure: the same function prices the bag page,
// the checkout and the last look before paying, so the three can only differ when something has changed.

/** One line of the bag with what is true about it now. */
export interface BagLine extends LineNow {
  readonly wish: Wish;
  readonly coffee: MenuCoffee | null;
  readonly size: MenuSize | null;
  /** This size is gone, and this one can be bought. */
  readonly otherSize: MenuSize | null;
}

export interface ShopWish {
  readonly roasteryId: string;
  readonly get: "pickup" | "shipping";
  readonly trips: "one" | "two";
}

/** What we know about this customer at one shop. */
export interface HistoryAt {
  readonly acquisition: Acquisition;
  readonly orderSeq: OrderSeq;
  readonly hadDiscount: boolean;
}

export interface PriceFacts {
  readonly now: Date;
  readonly menu: readonly MenuCoffee[];
  readonly history: (roasteryId: string) => HistoryAt;
  readonly plans: (roasteryId: string) => PricingData;
  readonly discountFor: (shop: MenuShop) => DiscountRule | null;
  readonly taxRates: readonly TaxRate[];
  readonly cardRate: CardRate;
  readonly mailHolidays: readonly PlainDate[];
  /** What the label service says with the address in hand, by shop. Before that: the price on the page. */
  readonly exactPostage?: ReadonlyMap<string, Cents>;
  /** `have` null: nobody is signed in. `use`: "Use 184P" is on. */
  readonly points: {
    readonly have: number | null;
    readonly use: boolean;
    readonly policy: PointsPolicy;
  };
}

export interface PricedOrder {
  readonly shop: MenuShop;
  /** 1, or 2 for the second of two trips. */
  readonly part: number;
  readonly lines: readonly (BagLine & { readonly take: Take })[];
  readonly get: "pickup" | "shipping";
  readonly trip: Trip<BagLine & { readonly take: Take }>;
  readonly roastOn: PlainDate | null;
  /** When it can be picked up. null for a box. */
  readonly pickupFrom: Date | null;
  /** When the box leaves the shop, and when it arrives. */
  readonly leavesOn: PlainDate | null;
  readonly arrives: Arrival | null;
  readonly coffee: Cents;
  readonly discount: Cents;
  /** What this order is paid with, and what it brings once somebody has the coffee. */
  readonly points: PaidWithPoints & { readonly brings: number };
  readonly shipping: Cents;
  /** Free from here on for the customer. What is missing until then, or null if the shop has no such rule. */
  readonly untilFreeShipping: Cents | null;
  readonly tax: Cents;
  readonly taxRateBps: number;
  readonly postageIsTaxed: boolean;
  readonly total: Cents;
  readonly acquisition: Acquisition;
  readonly orderSeq: OrderSeq;
  readonly fee: FeeQuote;
  readonly commission: Cents;
  readonly cardFee: Cents;
  readonly grams: number;
}

export interface PricedBag {
  readonly lines: readonly BagLine[];
  readonly orders: readonly PricedOrder[];
  readonly total: Cents;
  /** What points could take off this bag, whether they are used or not. null: nobody is signed in. */
  readonly points:
    | (PaidWithPoints & { readonly have: number; readonly used: boolean; readonly each: Cents })
    | null;
}

/** The closest in weight that can still be bought. Of two that are as close, the larger one. */
function closestSize(coffee: MenuCoffee, gone: MenuSize, wish: Wish, now: Date): MenuSize | null {
  const away = (s: MenuSize) => Math.abs((s.grams ?? 0) - (gone.grams ?? 0));
  return (
    coffee.sizes
      .filter((s) => s !== gone && lineNow({ ...wish, quantity: 1 }, onSaleNow(coffee, s), now).take !== null)
      .sort((a, b) => away(a) - away(b) || (b.grams ?? 0) - (a.grams ?? 0))[0] ?? null
  );
}

/** Every line, looked at again. Lines of the same roast and the same shelf share the room that is left. */
export function lookAtBag(wishes: readonly Wish[], menu: readonly MenuCoffee[], now: Date): BagLine[] {
  const wanted = new Map<string, number>();
  return wishes.map((wish) => {
    const coffee = menu.find((c) => c.sizes.some((s) => s.variantId === wish.variantId)) ?? null;
    const size = coffee?.sizes.find((s) => s.variantId === wish.variantId) ?? null;
    if (!coffee || !size) {
      const price = cents(wish.saw?.priceCents ?? 0);
      return {
        wish,
        coffee,
        size,
        price,
        grind: wish.grind,
        quantity: wish.quantity,
        take: null,
        problem: "gone",
        instead: null,
        otherSize: null,
        changed: [],
      };
    }
    // Two lines with the same size share its shelf. Every coffee of a roast shares the room in it.
    const shelf = `shelf:${size.variantId}`;
    const also = new Map(coffee.roasts.map((r) => [r.id, wanted.get(r.id) ?? 0]));
    also.set("shelf", wanted.get(shelf) ?? 0);
    const line = lineNow(wish, onSaleNow(coffee, size), now, also);
    const key = line.take === null ? null : line.take.from === "shelf" ? shelf : line.take.roast.id;
    if (key) wanted.set(key, (wanted.get(key) ?? 0) + line.quantity);
    const otherSize = line.problem === "size_gone" ? closestSize(coffee, size, wish, now) : null;
    return { wish, coffee, size, otherSize, ...line };
  });
}

export function priceBag(
  wishes: readonly Wish[],
  choices: readonly ShopWish[],
  facts: PriceFacts,
): PricedBag {
  const lines = lookAtBag(wishes, facts.menu, facts.now);
  const buyable = lines.filter(
    (l): l is BagLine & { take: Take; coffee: MenuCoffee } => l.take !== null && l.coffee !== null,
  );
  const shops = [...new Map(buyable.map((l) => [l.coffee.shop.id, l.coffee.shop])).values()];

  const coffees = shops.flatMap((shop) => {
    const choice = choices.find((c) => c.roasteryId === shop.id);
    const get = howToGetIt(shop, choice?.get);
    const mine = buyable.filter((l) => l.coffee.shop.id === shop.id);
    const trips = tripsOf(mine, get === "shipping" ? "one" : (choice?.trips ?? "one"));
    return trips.map((trip, i) => priceCoffee(shop, get, trip, i + 1, facts));
  });

  // Points belong to the whole payment, so they are shared out before each order gets its tax.
  const { have, use, policy } = facts.points;
  const costs = coffees.map((o) => cents(o.coffee - o.discount));
  const nothing = { points: 0, cents: cents(0) };
  const could = payWithPoints(have ?? 0, costs, policy);
  const pays = use ? could : costs.map(() => nothing);
  // Also for a guest: whoever makes an account later finds the points of this order there.
  const brings = pointsEarned(
    coffees.map((o, i) => ({
      paid: cents(o.coffee - o.discount - (pays[i]?.cents ?? 0)),
      commissionBps: o.fee.rateBps,
      hadDiscount: o.discount > 0,
    })),
    policy,
  );
  const orders = coffees.map((o, i) =>
    priceOrder({ ...o, points: { ...(pays[i] ?? nothing), brings: brings[i] ?? 0 } }, facts),
  );

  const fees = cardFees(
    facts.cardRate,
    orders.map((o) => o.total),
  );
  const sum = (part: "points" | "cents") => could.reduce((n, p) => n + p[part], 0);
  return {
    lines,
    orders: orders.map((o, i) => ({ ...o, cardFee: fees[i] ?? cents(0) })),
    total: cents(orders.reduce((n, o) => n + o.total, 0)),
    points:
      have === null
        ? null
        : { have, used: use, points: sum("points"), cents: cents(sum("cents")), each: worthOf(1, policy) },
  };
}

/** What the customer chose, if the shop offers it. */
export const howToGetIt = (shop: MenuShop, wanted?: "pickup" | "shipping"): "pickup" | "shipping" => {
  if (wanted === "shipping" && shop.ships) return "shipping";
  if (wanted === "pickup" && shop.pickup) return "pickup";
  return shop.pickup ? "pickup" : "shipping";
};

type PricedCoffee = Pick<
  PricedOrder,
  "shop" | "part" | "get" | "trip" | "coffee" | "discount" | "acquisition" | "orderSeq" | "fee" | "commission"
>;
/** What the coffee costs, what we earn on it, and our discount. */
function priceCoffee(
  shop: MenuShop,
  get: "pickup" | "shipping",
  trip: PricedOrder["trip"],
  part: number,
  facts: PriceFacts,
): PricedCoffee {
  const { now } = facts;
  const coffee = cents(trip.lines.reduce((sum, l) => sum + l.price * l.quantity, 0));
  const known = facts.history(shop.id);
  // Two trips are one purchase: only the first of them can be a first order.
  const orderSeq: OrderSeq = part === 1 ? known.orderSeq : "repeat";
  const fee = commissionFor(facts.plans(shop.id), { acquisition: known.acquisition, orderSeq, at: now });
  const commission = commissionCents(fee, coffee);
  const discount = firstOrderDiscount(facts.discountFor(shop), {
    coffee,
    fee: commission,
    acquisition: known.acquisition,
    orderSeq,
    hadItBefore: known.hadDiscount,
  });
  return {
    shop,
    part,
    get,
    trip,
    coffee,
    discount,
    acquisition: known.acquisition,
    orderSeq,
    fee,
    commission,
  };
}

function priceOrder(
  priced: PricedCoffee & { readonly points: PricedOrder["points"] },
  facts: PriceFacts,
): PricedOrder {
  const { shop, get, trip, coffee, discount, points } = priced;
  const { now } = facts;
  const grams = boxOf(trip.lines.map((l) => ({ grams: l.size?.grams ?? 340, quantity: l.quantity }))).grams;
  const box = get === "shipping" ? boxPrice(shop, grams) : null;
  const free = shop.freeShippingFrom !== null && coffee >= shop.freeShippingFrom;
  const exact = facts.exactPostage?.get(shop.id);
  const shipping =
    box === null || free
      ? cents(0)
      : exact === undefined
        ? box.price
        : postageFor(box.price, exact).customerPays;

  const today = localTime(now, shop.timeZone).day;
  const taxRateBps =
    taxRateOn(facts.taxRates, { region: shop.region, town: shop.town ?? "" }, "groceries", today) ?? 0;
  const tax = orderTax({
    coffee,
    paidByUs: cents(discount + points.cents),
    shipping,
    pickupOffered: shop.pickup,
    filedBy: shop.market.taxFiledBy,
    rateBps: taxRateBps,
  });
  const leavesOn = get === "shipping" ? leaves(shop, trip.roast?.boxesLeaveAt ?? null, today, facts) : null;

  return {
    ...priced,
    lines: trip.lines,
    roastOn: trip.roast?.roastOn ?? null,
    pickupFrom: get === "pickup" ? (trip.roast?.pickupFrom ?? opensNext(shop, now)) : null,
    leavesOn,
    arrives:
      leavesOn && box ? arrival(leavesOn, { min: box.daysMin, max: box.daysMax }, facts.mailHolidays) : null,
    shipping,
    untilFreeShipping:
      get === "shipping" && shop.freeShippingFrom !== null
        ? cents(Math.max(0, shop.freeShippingFrom - coffee))
        : null,
    tax,
    taxRateBps,
    postageIsTaxed: taxesPostage({ pickupOffered: shop.pickup }),
    total: cents(coffee - discount - points.cents + shipping + tax),
    cardFee: cents(0),
    grams,
  };
}

/**
 * The day on which a box leaves. `at`: when those of its roast do. null: its bags are in the shop already, and it goes on the next day on which
 * somebody is there and the mail comes.
 */
export function leaves(
  shop: MenuShop,
  at: Date | null,
  today: PlainDate,
  { mailHolidays }: Pick<PriceFacts, "mailHolidays">,
): PlainDate {
  if (at) return mailDayFrom(localTime(at, shop.timeZone).day, mailHolidays);
  const tomorrow = addDays(today, 1);
  const open = openDaysOf(shop);
  if (open.weekdays.length === 0) return nextWorkday(tomorrow, mailHolidays);
  // As far as the break is long. A shop that opens only on Sundays has somebody there for the mail on another day.
  for (let on = nextOpenDay(tomorrow, open), n = 0; n < 14; n++, on = nextOpenDay(addDays(on, 1), open))
    if (mailDayFrom(on, mailHolidays) === on) return on;
  return mailDayFrom(tomorrow, mailHolidays);
}

/** So long a shop has to put a ready bag aside after somebody has bought it. */
export const ASIDE_MINUTES = 60;

/**
 * When somebody can get a bag that is ready. Now, if the door stays open long enough to put it aside. In the last hour before it closes,
 * for the day or for a break, it is the next time it opens: we would promise it for an hour in which nobody is there anymore.
 */
export function opensNext(shop: MenuShop, now: Date): Date {
  const { day, minutes } = localTime(now, shop.timeZone);
  const open = openDaysOf(shop);
  if (open.weekdays.length === 0) return now;
  for (let on = nextOpenDay(day, open); ; on = nextOpenDay(addDays(on, 1), open)) {
    for (const h of windowsOn(shop, on)) {
      if (on > day || minutes < h.opens) return atLocal(on, h.opens, shop.timeZone);
      if (minutes <= h.closes - ASIDE_MINUTES) return now;
    }
  }
}

/** A bag that is in the shop already is set aside within the first open hour: one from the shelf, or one that the mail brought back. */
export const shelfPromise = (shop: MenuShop, since: Date): Date =>
  new Date(opensNext(shop, since).getTime() + ASIDE_MINUTES * 60_000);
