import {
  addDays,
  type Clock,
  canBeBought,
  forLists,
  type InList,
  localTime,
  type MenuCoffee,
  type MenuShop,
  mainSize,
  milesBetween,
  type NextRoast,
  NotFound,
  nextRoastOf,
  nextRoasts,
  type Place,
  type PlainDate,
  type Secrets,
  WARNING_DAYS,
  type Who,
} from "@eightblocks/core";
import { type Scoped, withLook } from "../actor";
import { makeCityMenu } from "../city-menu";
import { customerOf } from "../customer";
import type { Database } from "../database";
import { asSystem } from "../roles";
import { shoppingStore } from "../stores/shopping";

// What the pages of the shop show. Everything here is public, except the part for somebody who is signed in.
// This file holds what several of them need; each kind of page has a file of its own beside it.

export interface ReadShopDeps {
  readonly database: Database;
  readonly clock: Clock;
  readonly secrets: Secrets;
  /** Where pictures lie. */
  readonly fileUrl: (key: string) => string;
  /** So long the menu of a city may be old. 0: never. */
  readonly keepMenuSeconds: number;
}

export interface Market {
  readonly id: string;
  readonly slug: string;
  readonly name: string;
  /** The city in its middle. */
  readonly city: string;
  readonly timezone: string;
  readonly center: Place;
  readonly nearbyMiles: number;
}
export interface Area {
  readonly id: string;
  readonly slug: string;
  readonly name: string;
  readonly kind: "city_area" | "suburb";
  readonly at: Place | null;
}

export const day = (at: Date, zone: string): PlainDate => localTime(at, zone).day;
export const iso = (at: Date): string => at.toISOString();

export type ShopBase = ReturnType<typeof makeShopBase>;
export function makeShopBase({ database: db, clock, secrets, fileUrl, keepMenuSeconds }: ReadShopDeps) {
  const now = () => clock.now();
  const cityMenu = makeCityMenu({ clock, seconds: keepMenuSeconds });
  const open = <T>(who: Who, work: (trx: Scoped) => Promise<T>): Promise<T> =>
    withLook(db, who, (trx) => asSystem(trx, () => work(trx)));

  // ---- What several pages need ------------------------------------------------------------------

  async function marketOf(
    trx: Scoped,
    slug: string | undefined,
    /** How we work can be read before the first city opens. */
    alsoBefore = false,
  ): Promise<Market> {
    const all = await trx.selectFrom("market").selectAll().orderBy("created_at").execute();
    const open = all.filter((x) => x.status !== "planned");
    const m = (open.length === 0 && alsoBefore ? all.slice(0, 1) : open).find(
      (x) => !slug || x.slug === slug,
    );
    if (!m) throw new NotFound("market");
    return {
      id: m.id,
      slug: m.slug,
      name: m.name,
      city: m.center_city ?? m.name,
      timezone: m.timezone,
      center: { lat: m.center_lat, lng: m.center_lng },
      nearbyMiles: m.nearby_miles,
    };
  }
  const marketName = (m: Market) => ({
    slug: m.slug,
    name: m.name,
    city: m.city,
    today: day(now(), m.timezone),
  });

  async function areaOf(trx: Scoped, market: Market, slug: string | undefined): Promise<Area | null> {
    if (!slug) return null;
    const a = await trx
      .selectFrom("neighborhood")
      .selectAll()
      .where("market_id", "=", market.id)
      .where("slug", "=", slug)
      .executeTakeFirst();
    return a
      ? {
          id: a.id,
          slug: a.slug,
          name: a.name,
          kind: a.kind,
          at:
            a.center_lat !== null && a.center_lng !== null ? { lat: a.center_lat, lng: a.center_lng } : null,
        }
      : null;
  }
  const placeName = (a: Area | null) => a && { slug: a.slug, name: a.name };

  /**
   * All coffees of a city that can be bought now. Those of a shop that broke its promises for three months in a row are only
   * there for people who know it, and on its own page (`looksAt`; Web 13.3).
   */
  async function menuOf(
    trx: Scoped,
    {
      market,
      from,
      who,
      looksAt,
    }: { market: Pick<Market, "id">; from: Place | null; who: Who; looksAt?: string },
  ): Promise<InList[]> {
    const menu = (await cityMenu(trx, market.id)).filter(canBeBought);
    const isHidden = (c: MenuCoffee) => c.shop.stands === "hidden" && c.shop.id !== looksAt;
    const known =
      who.kind === "user" && menu.some(isHidden) ? await knownShops(trx, who.userId) : new Set<string>();
    return menu.filter((c) => !isHidden(c) || known.has(c.shop.id)).map((c) => forLists(c, from));
  }

  const photo = (c: MenuCoffee) =>
    c.photos[0] ? { url: fileUrl(c.photos[0].key), alt: c.photos[0].alt } : null;
  const bagUrl = (key: string | null | undefined) => (key ? fileUrl(key) : null);
  const look = (c: MenuCoffee) => ({ color: c.color, bag: bagUrl(c.photos[0]?.cut) });
  const shopName = (s: MenuShop) => ({
    id: s.id,
    slug: s.slug,
    name: s.name,
    neighborhood: s.neighborhood?.name ?? null,
  });

  const card = (c: InList) => {
    const roast = nextRoastOf(c);
    return {
      id: c.id,
      slug: c.slug,
      name: c.name,
      shop: shopName(c.shop),
      taste: c.taste,
      decaf: c.decaf,
      notes: [...c.notes],
      photo: photo(c),
      look: look(c),
      priceCents: mainSize(c)?.price ?? 0,
      miles: c.miles,
      ready: c.readyRoastedOn,
      roast: roast && { on: roast.roastOn, orderBy: iso(roast.orderBy) },
    };
  };
  const roastLine = (r: NextRoast) => ({
    shop: shopName(r.shop),
    miles: r.miles,
    timeZone: r.shop.timeZone,
    on: r.on,
    orderBy: iso(r.orderBy),
    coffees: r.coffees.map((c) => c.name),
    photos: r.coffees.flatMap((c) => photo(c) ?? []).slice(0, 2),
    look: r.coffees[0] ? look(r.coffees[0]) : { color: "straw" as const, bag: null },
  });

  type RoasterRow = Awaited<ReturnType<typeof listingsOf>>[number];

  async function listingsOf(trx: Scoped, market: Market) {
    return trx
      .selectFrom("listing as l")
      .leftJoin("roastery as r", "r.id", "l.roastery_id")
      .leftJoin("neighborhood as n", "n.id", "l.neighborhood_id")
      .where("l.market_id", "=", market.id)
      .where("l.status", "not in", ["draft", "prepared", "removed"])
      .select((e) => [
        "l.id",
        "l.slug",
        "l.name",
        "l.city",
        "l.lat",
        "l.lng",
        "l.price_low_cents",
        "l.price_high_cents",
        "l.sells_online",
        "l.pickup_offered",
        "l.verified_on",
        "n.slug as area_slug",
        "n.name as area_name",
        "r.id as roastery_id",
        "r.status as roastery_status",
        "r.takes_orders",
        "r.paused_until",
        "r.pickup_enabled",
        e
          .selectFrom("listing_photo as p")
          .select("p.url")
          .whereRef("p.listing_id", "=", "l.id")
          .orderBy("p.sort_order")
          .limit(1)
          .as("photo"),
      ])
      .execute();
  }

  const lineOf = (r: RoasterRow, menu: readonly InList[], from: Place | null) => {
    const mine = r.roastery_id ? menu.filter((c) => c.shop.id === r.roastery_id) : [];
    const at = r.lat !== null && r.lng !== null ? { lat: r.lat, lng: r.lng } : null;
    const next = nextRoasts(mine)[0];
    const joined = r.roastery_status === "active" || r.roastery_status === "paused";
    const shown = next?.coffees[0] ?? mine[0];
    return {
      slug: r.slug,
      name: r.name,
      area: r.area_name ?? r.city,
      miles: from && at ? milesBetween(from, at) : null,
      at,
      open: r.takes_orders === true && mine.length > 0,
      away: joined && r.takes_orders !== true ? { until: r.paused_until } : null,
      pickup: joined ? r.pickup_enabled === true : r.pickup_offered === true,
      nextRoast: next?.on ?? null,
      nextOrderBy: next?.orderBy ?? null,
      ready: mine.filter((c) => c.readyRoastedOn !== null).length,
      coffees: mine.length,
      photo: r.photo ? { url: photoUrl(r.photo), alt: r.name } : null,
      look: shown ? look(shown) : null,
      prices:
        r.price_low_cents !== null && r.price_high_cents !== null
          ? { from: r.price_low_cents, until: r.price_high_cents }
          : null,
      sellsOnline: r.sells_online,
      checkedOn: joined ? null : r.verified_on,
      areaSlug: r.area_slug,
    };
  };
  type Line = ReturnType<typeof lineOf>;
  /** A picture of our own lies with our files, one with permission may lie elsewhere. */
  const photoUrl = (url: string) => (/^https?:/.test(url) ? url : fileUrl(url));

  /** With a place the closest first. Without one who takes orders here, by the next roast. */
  const inRoasterOrder = (lines: readonly Line[], from: Place | null): Line[] =>
    [...lines].sort((a, b) => {
      if (from) return (a.miles ?? 9e9) - (b.miles ?? 9e9);
      if (a.open !== b.open) return a.open ? -1 : 1;
      const next = (a.nextOrderBy?.getTime() ?? 9e15) - (b.nextOrderBy?.getTime() ?? 9e15);
      return next !== 0 ? next : a.name.localeCompare(b.name, "en");
    });
  const bare = ({ nextOrderBy: _, areaSlug: __, ...line }: Line) => line;

  /** Shops this person follows or has bought from. */
  async function knownShops(trx: Scoped, userId: string): Promise<Set<string>> {
    const followed = await trx
      .selectFrom("roastery_follow")
      .select("roastery_id")
      .where("customer_id", "=", customerOf(userId))
      .execute();
    const bought = await trx
      .selectFrom("orders")
      .select("roastery_id")
      .distinct()
      .where("user_id", "=", userId)
      .where("status", "not in", ["draft", "cancelled", "refunded"])
      .where("is_test", "=", false)
      .execute();
    return new Set([...followed, ...bought].map((r) => r.roastery_id));
  }

  /** The $3.00 stand on the page only for somebody who would get them. */
  async function firstOrderAt(
    trx: Scoped,
    who: Who,
    email: string | null,
    shop: MenuShop,
  ): Promise<number | null> {
    const store = shoppingStore(trx, now, secrets);
    if (await store.isOff("first_order_discount")) return null;
    const rule = (await store.discountRules([shop.market.id], now())).get(shop.market.id);
    if (!rule || rule.amount === null) return null;
    if (who.kind === "user") {
      const known = (await store.history([shop.id], { userId: who.userId, email }, {})).get(shop.id);
      if (known?.ordered || known?.hadDiscount) return null;
      if (rule.onlyOurCustomers && known?.broughtBy === "roastery") return null;
    }
    return rule.amount;
  }

  async function sellerOf(trx: Scoped, roasteryId: string) {
    const r = await trx
      .selectFrom("roastery as r")
      .leftJoin("listing as l", "l.roastery_id", "r.id")
      .where("r.id", "=", roasteryId)
      .select(["r.legal_name", "r.legal_address", "l.phone"])
      .executeTakeFirst();
    return { legalName: r?.legal_name ?? null, address: r?.legal_address ?? null, phone: r?.phone ?? null };
  }

  return {
    ...{ now, clock, secrets, fileUrl, open, cityMenu },
    ...{
      marketOf,
      marketName,
      areaOf,
      placeName,
      menuOf,
      listingsOf,
      lineOf,
      photoUrl,
      inRoasterOrder,
      bare,
    },
    ...{ photo, bagUrl, look, shopName, card, roastLine, firstOrderAt, sellerOf, knownShops },
  };
}

/** What nobody should drink, for so many days after people were told (docs/PROBLEMS.md, part 4). */
export async function warningsOf(trx: Scoped, shopId: string, timeZone: string, now: Date) {
  const rows = await trx
    .selectFrom("batch_stop as s")
    .innerJoin("product as p", "p.id", "s.product_id")
    .select(["s.id", "s.product_id", "s.roasted_on", "s.told_at", "p.name"])
    .where("s.roastery_id", "=", shopId)
    .where("s.kind", "=", "safety")
    .where("s.reopened_at", "is", null)
    .where("s.told_at", "is not", null)
    .orderBy("s.told_at", "desc")
    .execute();
  const since = addDays(day(now, timeZone), -WARNING_DAYS);
  return rows
    .filter((s) => s.told_at !== null && day(s.told_at, timeZone) >= since)
    .map((s) => ({ id: s.id, productId: s.product_id, coffee: s.name, roastedOn: s.roasted_on }));
}
export const inPublic = (w: Awaited<ReturnType<typeof warningsOf>>[number]) => ({
  id: w.id,
  coffee: w.coffee,
  roastedOn: w.roastedOn,
});

/** There is something to choose: a second city is open, or opens soon (Web 12.11). */
export async function moreCities(trx: Scoped): Promise<boolean> {
  const { n } = await trx
    .selectFrom("market")
    .select((e) => e.fn.countAll<number>().as("n"))
    .where((e) => e.or([e("status", "in", ["live", "paused"]), e("announced_at", "is not", null)]))
    .executeTakeFirstOrThrow();
  return Number(n) > 1;
}

/** "Tarrazú" is found by "tarrazu". */
export const plain = (text: string): string =>
  text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
