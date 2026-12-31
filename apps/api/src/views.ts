import type { App } from "@eightblocks/backend";
import type { Bag, CoffeeLook, LeftOut, Photo, ShopBrief } from "@eightblocks/contracts";
import {
  closedDaysOf,
  hoursFromToday,
  isGivenUp,
  localTime,
  type MenuCoffee,
  type MenuShop,
  type OrderRecord,
  type PricedBag,
  singleDaysOf,
} from "@eightblocks/core";

// From what the code knows to what a page may see. Fees, room in a roast and card fingerprints stop here.

export const iso = (at: Date): string => at.toISOString();
export const isoOrNull = (at: Date | null): string | null => at?.toISOString() ?? null;

export const photoOf = (app: App, coffee: Pick<MenuCoffee, "photos"> | null): Photo | null => {
  const first = coffee?.photos[0];
  return first ? { url: `${app.config.filesUrl}/${first.key}`, alt: first.alt } : null;
};

/** A coffee that is not sold anymore has no menu. It stands on a plain field then, with a drawn bag. */
export const lookOf = (app: App, coffee: Pick<MenuCoffee, "photos" | "color"> | null): CoffeeLook => {
  const cut = coffee?.photos[0]?.cut;
  return { color: coffee?.color ?? "straw", bag: cut ? `${app.config.filesUrl}/${cut}` : null };
};

export const leftOutView = (order: Pick<OrderRecord, "without">): LeftOut[] =>
  order.without.map((i) => ({
    id: i.id,
    name: i.name,
    size: i.size,
    quantity: i.bags,
    cents: i.price * i.bags,
  }));

/** Nobody waits for any of it anymore: another bag comes instead, or the money. With the money back for all of it, it is refunded, and not only over. */
export const isReplaced = (o: OrderRecord, now: Date): boolean =>
  o.neverLeft === true || (o.neverCame === true && o.status === "fulfilled") || isGivenUp(o, now);

export const shopBrief = (shop: MenuShop, now: Date): ShopBrief => ({
  id: shop.id,
  slug: shop.slug,
  name: shop.name,
  market: shop.market.slug,
  neighborhood: shop.neighborhood?.name ?? null,
  street: shop.street,
  town: shop.town,
  region: shop.region,
  address: [shop.street, shop.town === shop.market.city ? null : shop.town].filter(Boolean).join(", "),
  timeZone: shop.timeZone,
  hours: hoursFromToday(shop, localTime(now, shop.timeZone).day),
  week: [...shop.hours],
  closedDays: closedDaysOf(shop),
  otherDays: singleDaysOf(shop),
});

export function bagView(app: App, bag: PricedBag): Bag {
  const now = app.clock.now();
  const shops = [...new Map(bag.orders.map((o) => [o.shop.id, o.shop])).values()];
  const zone = shops[0]?.timeZone ?? bag.lines.find((l) => l.coffee)?.coffee?.shop.timeZone ?? "UTC";
  const sum = (pick: (o: PricedBag["orders"][number]) => number) =>
    bag.orders.reduce((n, o) => n + pick(o), 0);
  const coffeeCents = sum((o) => o.coffee);
  const discountCents = sum((o) => o.discount);
  const pointsCents = sum((o) => o.points.cents);
  const shippingCents = sum((o) => o.shipping);
  const taxCents = sum((o) => o.tax);
  return {
    today: localTime(now, zone).day,
    lines: bag.lines.map((l) => ({
      variantId: l.wish.variantId,
      name: l.coffee?.name ?? "",
      coffeeSlug: l.coffee?.slug ?? null,
      shopId: l.coffee?.shop.id ?? null,
      seller: l.coffee && {
        name: l.coffee.shop.name,
        slug: l.coffee.shop.slug,
        backOn: l.coffee.shop.takesOrders ? null : l.coffee.shop.pausedUntil,
      },
      size: l.size?.label ?? "",
      grams: l.size?.grams ?? null,
      grind: l.grind,
      grinds: [...(l.size?.grinds ?? [])],
      quantity: l.quantity,
      from: l.wish.from,
      priceCents: l.price,
      photo: photoOf(app, l.coffee),
      look: lookOf(app, l.coffee),
      day: l.take === null ? null : l.take.from === "shelf" ? l.take.roastedOn : l.take.roast.roastOn,
      problem: l.problem,
      instead: l.instead?.roastOn ?? null,
      otherSize: l.otherSize && {
        variantId: l.otherSize.variantId,
        size: l.otherSize.label,
        priceCents: l.otherSize.price,
      },
      changed: [...l.changed],
    })),
    shops: shops.map((shop) => {
      const orders = bag.orders.filter((o) => o.shop.id === shop.id);
      const days = new Set(
        orders.flatMap((o) => o.lines.map((l) => (l.take.from === "shelf" ? "" : l.take.roast.roastOn))),
      );
      return {
        shop: shopBrief(shop, now),
        offers: [
          ...(shop.pickup ? (["pickup"] as const) : []),
          ...(shop.ships ? (["shipping"] as const) : []),
        ],
        get: orders[0]?.get ?? "pickup",
        trips: orders.length > 1 ? ("two" as const) : ("one" as const),
        twoDates: days.size > 1,
        orders: orders.map((o) => ({
          part: o.part,
          get: o.get,
          variantIds: o.lines.map((l) => l.wish.variantId),
          roastOn: o.roastOn,
          orderBy: isoOrNull(o.trip.changeUntil),
          pickupFrom: isoOrNull(o.pickupFrom),
          leavesOn: o.leavesOn,
          arrives: o.arrives,
          coffeeCents: o.coffee,
          discountCents: o.discount,
          points: o.points.points,
          pointsCents: o.points.cents,
          shippingCents: o.shipping,
          untilFreeShippingCents: o.untilFreeShipping,
          taxCents: o.tax,
          totalCents: o.total,
        })),
      };
    }),
    coffeeCents,
    discountCents,
    shippingCents,
    taxCents,
    beforeTaxCents: coffeeCents - discountCents - pointsCents + shippingCents,
    totalCents: bag.total,
    points: bag.points && {
      have: bag.points.have,
      canUse: bag.points.points,
      offCents: bag.points.cents,
      used: bag.points.used,
      earns: sum((o) => o.points.brings),
      earnsCents: bag.points.each * sum((o) => o.points.brings),
    },
  };
}
