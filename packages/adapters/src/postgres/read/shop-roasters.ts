import {
  addDays,
  boxPrice,
  canBeBought,
  closedDaysOf,
  firstOrderAt,
  forLists,
  hoursFromToday,
  type InList,
  inOrder,
  type MenuShop,
  milesBetween,
  NotFound,
  type Place,
  type PlainDate,
  readyNow,
  roastsFor,
  singleDaysOf,
  type Visitor,
  type Who,
} from "@eightblocks/core";
import type { Scoped } from "../actor";
import { customerOf } from "../customer";
import { listingHours, loadMenu, loadShops, minutesOf } from "../menu";
import { asSystem } from "../roles";
import { shoppingStore } from "../stores/shopping";
import { day, inPublic, iso, type Market, plain, type ShopBase, warningsOf } from "./shop-base";

// The roasters of a city, and the page of one of them.

export function roasterPages(base: ShopBase) {
  const {
    now,
    secrets,
    fileUrl,
    open,
    marketOf,
    marketName,
    areaOf,
    menuOf,
    listingsOf,
    lineOf,
    photoUrl,
    inRoasterOrder,
    bare,
    photo,
    look,
    card,
    sellerOf,
  } = base;
  return {
    roasters: (
      who: Who,
      q: {
        market: string;
        near?: string | undefined;
        q?: string | undefined;
        open?: string | undefined;
        pickup?: string | undefined;
        area?: string | undefined;
        from: number;
        count: number;
      },
    ) =>
      open(who, async (trx) => {
        const market = await marketOf(trx, q.market);
        const place = await areaOf(trx, market, q.near);
        const from = place?.at ?? null;
        const menu = await menuOf(trx, { market, from, who });
        const all = (await listingsOf(trx, market)).map((r) => lineOf(r, menu, from));
        const words = plain(q.q ?? "")
          .split(" ")
          .filter(Boolean);
        const found = inRoasterOrder(
          all.filter(
            (l) =>
              (!q.open || l.open) &&
              (!q.pickup || l.pickup) &&
              (!q.area || l.areaSlug === q.area) &&
              words.every((w) =>
                plain(`${l.name} ${l.area ?? ""}`)
                  .split(" ")
                  .some((x) => x.startsWith(w)),
              ),
          ),
          from,
        );
        return {
          market: { ...marketName(market), center: market.center },
          place: place && { slug: place.slug, name: place.name, at: place.at },
          total: found.length,
          open: all.filter((l) => l.open).length,
          inAll: all.length,
          roasters: found.slice(q.from, q.from + q.count).map(bare),
          pins: found.flatMap((l) =>
            l.at ? [{ slug: l.slug, name: l.name, at: l.at, open: l.open, nextRoast: l.nextRoast }] : [],
          ),
        };
      }),

    roaster: (who: Who, slug: string, near: string | undefined, seen: Visitor) =>
      open(who, async (trx) => {
        const l = await trx
          .selectFrom("listing as l")
          .leftJoin("roastery as r", "r.id", "l.roastery_id")
          .leftJoin("neighborhood as n", "n.id", "l.neighborhood_id")
          .innerJoin("market as m", "m.id", "l.market_id")
          .where("l.slug", "=", slug)
          .where("l.status", "not in", ["draft", "prepared", "removed"])
          .select([
            "l.id",
            "l.slug",
            "l.name",
            "l.street",
            "l.city",
            "l.region",
            "l.postal_code",
            "l.lat",
            "l.lng",
            "l.phone",
            "l.website_url",
            "l.instagram",
            "l.hours",
            "l.sells_online",
            "l.price_low_cents",
            "l.price_high_cents",
            "l.free_shipping_threshold_cents",
            "l.roast_note",
            "l.verified_on",
            "l.pickup_offered",
            "n.slug as area_slug",
            "n.name as area_name",
            "m.slug as market_slug",
            "m.timezone as market_zone",
            "r.id as roastery_id",
            "r.status as roastery_status",
            "r.story",
            "r.pause_reason",
            "r.claimed_at",
          ])
          .executeTakeFirst();
        if (!l) throw new NotFound("roaster");
        const market = await marketOf(trx, l.market_slug);
        const place = await areaOf(trx, market, near);
        const from = place?.at ?? null;
        const at = l.lat !== null && l.lng !== null ? { lat: l.lat, lng: l.lng } : null;
        const milesFrom = (to: Place | null) => (from && to ? milesBetween(from, to) : null);
        const isIn = l.roastery_id !== null && ["active", "paused"].includes(l.roastery_status ?? "");
        const shop =
          isIn && l.roastery_id ? (await loadShops(trx, now(), [l.roastery_id])).get(l.roastery_id) : null;
        const timeZone = shop?.timeZone ?? market.timezone;
        const photos = await trx
          .selectFrom("listing_photo")
          .select("url")
          .where("listing_id", "=", l.id)
          .orderBy("sort_order")
          .execute();
        const warnings = l.roastery_id ? await warningsOf(trx, l.roastery_id, timeZone, now()) : [];
        const menu = await menuOf(trx, { market, from, who });
        const others = (await listingsOf(trx, market))
          .filter((r) => r.id !== l.id)
          .map((r) => lineOf(r, menu, at ?? from))
          .filter((x) => x.open);

        return {
          slug: l.slug,
          name: l.name,
          market: marketName(market),
          timeZone,
          area: l.area_slug && l.area_name ? { slug: l.area_slug, name: l.area_name } : null,
          miles: milesFrom(at),
          at,
          street: l.street,
          town: l.city,
          region: l.region,
          postalCode: l.postal_code,
          phone: l.phone,
          website: l.website_url,
          photos: photos.map((p) => ({ url: photoUrl(p.url), alt: l.name })),
          warnings: warnings.map(inPublic),
          prices:
            l.price_low_cents !== null && l.price_high_cents !== null
              ? { from: l.price_low_cents, until: l.price_high_cents }
              : null,
          sellsOnline: l.sells_online,
          roastNote: l.roast_note,
          nearby: inRoasterOrder(others, at ?? from)
            .slice(0, 2)
            .map((x) => ({ ...bare(x), miles: milesFrom(x.at) })),
          ...(shop ? await ofAShop(trx, shop, l, { who, seen, from }) : await ofAListing(trx, l, market)),
        };
      }),
  };

  /** What the page of a shop shows that sells with us. */
  async function ofAShop(
    trx: Scoped,
    shop: MenuShop,
    l: { readonly story: string | null; readonly instagram: string | null } & {
      readonly pause_reason: string | null;
      readonly claimed_at: Date | null;
    },
    asks: { readonly who: Who; readonly seen: Visitor; readonly from: Place | null },
  ) {
    const { who, seen, from } = asks;
    // Its own coffees as they are now, so that somebody who has just changed one sees it here.
    const menu = (await loadMenu(trx, now(), { roasteryIds: [shop.id] }))
      .filter(canBeBought)
      .map((c) => forLists(c, from));
    const isFollowed = async (userId: string) =>
      (await trx
        .selectFrom("roastery_follow")
        .select("roastery_id")
        .where("roastery_id", "=", shop.id)
        .where("customer_id", "=", customerOf(userId))
        .executeTakeFirst()) !== undefined;
    return {
      kind: "shop" as "shop" | "listing",
      id: shop.id as string | null,
      story: l.story,
      instagram: l.instagram,
      confirmedOn: null as PlainDate | null,
      hours: hoursFromToday(shop, day(now(), shop.timeZone)),
      week: [...shop.hours],
      closedDays: closedDaysOf(shop),
      otherDays: singleDaysOf(shop),
      roastDays: await roastDaysOf(trx, shop.id),
      pickup: shop.pickup,
      pickupNote: shop.pickupNote,
      ships: shop.ships,
      shipsTo: [...shop.market.shipsTo],
      shippingCents: shop.ships ? (boxPrice(shop, 340)?.price ?? null) : null,
      freeShippingFromCents: shop.freeShippingFrom as number | null,
      open: shop.takesOrders && menu.length > 0,
      away: shop.takesOrders ? null : { until: shop.pausedUntil, why: l.pause_reason },
      firstOrderCents: await firstOrderAt(
        shoppingStore(trx, now, secrets),
        now(),
        { shop, coffees: menu },
        seen,
      ),
      since: l.claimed_at && day(l.claimed_at, shop.timeZone),
      following: who.kind === "user" ? await isFollowed(who.userId) : null,
      ready: readyNow(menu).map(card),
      fromRoasts: inOrder(menu.filter((c) => c.nextRoastOn !== null && c.readyRoastedOn === null)).map(card),
      plan: planOf(shop, menu),
      counterItems: await counterItemsOf(trx, shop.id),
      checkedOn: null as PlainDate | null,
      seller: await sellerOf(trx, shop.id),
    };
  }
  /** The same for a page on which nobody sells. Somebody can have said that it is theirs, and it takes no orders yet (Web 6.19). */
  async function ofAListing(
    trx: Scoped,
    l: { readonly roastery_id: string | null; readonly instagram: string | null; readonly hours: unknown } & {
      readonly pickup_offered: boolean | null;
      readonly free_shipping_threshold_cents: number | null;
      readonly verified_on: PlainDate | null;
    },
    market: Market,
  ): Promise<Awaited<ReturnType<typeof ofAShop>>> {
    const kept = l.roastery_id ? await keptPage(trx, l.roastery_id) : null;
    const hours = kept?.hours ?? listingHours(l.hours);
    return {
      kind: "listing",
      id: null,
      story: kept?.story ?? null,
      instagram: kept ? l.instagram : null,
      confirmedOn: kept && day(kept.since, market.timezone),
      hours,
      week: hours,
      closedDays: [],
      otherDays: [],
      roastDays: [],
      pickup: l.pickup_offered === true,
      pickupNote: null,
      ships: false,
      shipsTo: [],
      shippingCents: null,
      freeShippingFromCents: l.free_shipping_threshold_cents,
      open: false,
      away: null,
      firstOrderCents: null,
      since: null,
      following: null,
      ready: [],
      fromRoasts: [],
      plan: [],
      counterItems: [],
      checkedOn: l.verified_on,
      seller: { legalName: null, address: null, phone: null },
    };
  }

  async function roastDaysOf(trx: Scoped, roasteryId: string): Promise<number[]> {
    const rows = await trx
      .selectFrom("roast_schedule")
      .select("weekday")
      .where("roastery_id", "=", roasteryId)
      .execute();
    return [...new Set(rows.map((r) => r.weekday))].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));
  }

  /** Every roast of the next two weeks that still takes orders, with its coffees. */
  function planOf(shop: MenuShop, menu: readonly InList[]) {
    const until = addDays(day(now(), shop.timeZone), 14);
    const byRoast = new Map<
      string,
      { on: PlainDate; orderBy: string; pickupFrom: string; coffees: InList[] }
    >();
    for (const c of menu) {
      for (const r of roastsFor(c)) {
        if (r.roastOn > until) continue;
        const line = byRoast.get(r.id) ?? {
          on: r.roastOn,
          orderBy: iso(r.orderBy),
          pickupFrom: iso(r.pickupFrom),
          coffees: [],
        };
        line.coffees.push(c);
        byRoast.set(r.id, line);
      }
    }
    return [...byRoast.values()]
      .sort((a, b) => (a.orderBy < b.orderBy ? -1 : 1))
      .map((l) => ({
        ...l,
        coffees: l.coffees
          .sort((a, b) => a.place - b.place)
          .map((c) => ({ slug: c.slug, name: c.name, photo: photo(c), look: look(c) })),
      }));
  }

  async function counterItemsOf(trx: Scoped, roasteryId: string) {
    const rows = await trx
      .selectFrom("counter_item")
      .selectAll()
      .where("roastery_id", "=", roasteryId)
      .where("shown", "=", true)
      .orderBy("sort_order")
      .execute();
    return rows.map((r) => ({
      name: r.name,
      priceCents: r.price_cents,
      isFrom: r.is_from,
      photo: r.photo_key ? { url: fileUrl(r.photo_key), alt: r.name } : null,
    }));
  }
}

/** What the owner of a page without orders has written there. Nobody else sees that the shop is getting ready. */
async function keptPage(trx: Scoped, roasteryId: string) {
  return asSystem(trx, async () => {
    const r = await trx
      .selectFrom("roastery")
      .select(["story", "claimed_at"])
      .where("id", "=", roasteryId)
      .where("status", "in", ["page_only", "onboarding"])
      .executeTakeFirst();
    if (!r?.claimed_at) return null;
    const hours = await trx
      .selectFrom("pickup_window")
      .select(["weekday", "opens_local", "closes_local"])
      .where("roastery_id", "=", roasteryId)
      .orderBy("weekday")
      .orderBy("opens_local")
      .execute();
    return {
      story: r.story,
      since: r.claimed_at,
      hours: hours.map((h) => ({
        weekday: h.weekday,
        opens: minutesOf(h.opens_local),
        closes: minutesOf(h.closes_local),
      })),
    };
  });
}
