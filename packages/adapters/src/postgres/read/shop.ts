import {
  addDays,
  arrival,
  type BrewWay,
  bestDays,
  boxPrice,
  type Clock,
  canBeBought,
  closedDaysOf,
  closeInTaste,
  closestRoasts,
  type FlavorFamily,
  forLists,
  hoursFromToday,
  type InList,
  inOrder,
  isAllHeld,
  KNOWN_DAYS,
  latenessOf,
  localTime,
  type MenuCoffee,
  type MenuShop,
  mainSize,
  milesBetween,
  type NextRoast,
  NotFound,
  nextOpenDay,
  nextRoastOf,
  nextRoasts,
  OUR_TIME_ZONE,
  oneFromEach,
  openDaysOf,
  openLines,
  opensNext,
  openToday,
  type Place,
  type PlainDate,
  readyNow,
  readyOf,
  rhythmsFor,
  roastedOnOf,
  roastedThisWeek,
  runsOut,
  type Secrets,
  searchCoffees,
  singleDaysOf,
  stillArrives,
  tasteOfAName,
  WARNING_DAYS,
  type Who,
} from "@eightblocks/core";
import { type Selectable, sql } from "kysely";
import { type Scoped, withLook } from "../actor";
import { makeCityMenu } from "../city-menu";
import type { Database } from "../database";
import { loadShelf } from "../home-shelf";
import { looksOf, PLAIN } from "../looks";
import { listingHours, loadMenu, loadShops, minutesOf } from "../menu";
import { boxesOf, CUSTOMER_CHOOSES, heldBackIn, missingNow } from "../open-matters";
import { asSystem } from "../roles";
import type { DB } from "../schema";
import { stepsFrom } from "../stores/catalog";
import { loadOrders } from "../stores/orders";
import { shoppingStore } from "../stores/shopping";
import { makeTx } from "../unit";
import { readHomeShelf } from "./home-shelf";
import { tasteAnswers, tasteOf } from "./taste";

// What the pages of the shop show. Everything here is public, except the part for somebody who is signed in.

export interface ReadShopDeps {
  readonly database: Database;
  readonly clock: Clock;
  readonly secrets: Secrets;
  /** Where pictures lie. */
  readonly fileUrl: (key: string) => string;
  /** So long the menu of a city may be old. 0: never. */
  readonly keepMenuSeconds: number;
}

interface Market {
  readonly id: string;
  readonly slug: string;
  readonly name: string;
  /** The city in its middle. */
  readonly city: string;
  readonly timezone: string;
  readonly center: Place;
  readonly nearbyMiles: number;
}
interface Area {
  readonly id: string;
  readonly slug: string;
  readonly name: string;
  readonly kind: "city_area" | "suburb";
  readonly at: Place | null;
}

/** So long a coffee is new (App 2.6). */
const NEW_DAYS = 30;

/** Recipes that fit an answer to "How do you make coffee?". */
const WAYS: Readonly<Record<BrewWay, readonly string[]>> = {
  pour_over: ["v60", "chemex", "drip"],
  espresso: ["espresso"],
  french_press: ["french_press"],
  cold_brew: ["cold_brew"],
};

const day = (at: Date, zone: string): PlainDate => localTime(at, zone).day;
const iso = (at: Date): string => at.toISOString();

export function makeShopPages({ database: db, clock, secrets, fileUrl, keepMenuSeconds }: ReadShopDeps) {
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

  // ---- The first page ---------------------------------------------------------------------------

  return {
    /** Coffees by their ids, also those that nobody can buy anymore: for the photo and the color of a bag. */
    coffeesById: (ids: readonly string[]): Promise<ReadonlyMap<string, MenuCoffee>> =>
      open({ kind: "system" }, async (trx) => {
        const all = await loadMenu(trx, now(), { productIds: [...new Set(ids)], everything: true });
        return new Map(all.map((c) => [c.id, c]));
      }),
    status: () =>
      open({ kind: "visitor" }, async (trx) => {
        const all = await trx.selectFrom("market").selectAll().orderBy("created_at").execute();
        const markets = all.filter((m) => m.status !== "planned");
        const rows = await trx.selectFrom("switch").select(["key", "enabled", "value"]).execute();
        const get = (key: string) => rows.find((r) => r.key === key);
        return {
          moreCities: await moreCities(trx),
          markets: markets.map(inShort),
          first: markets.length === 0 && all[0] ? inShort(all[0]) : null,
          checkoutClosed: get("take_orders")?.enabled === false || get("take_payments")?.enabled === false,
          terms: await termsNow(trx),
          banner: get("banner")?.enabled ? (get("banner")?.value ?? null) : null,
          oldestApp: get("min_app_version")?.value ?? null,
          oldestRoasterApp: get("min_roaster_app_version")?.value ?? null,
        };
      }),

    /** Every page that a search engine may show (ARCHITECTURE.md, "Being found"). */
    addresses: () =>
      open({ kind: "visitor" }, async (trx) => {
        const markets = await trx
          .selectFrom("market")
          .select(["id", "slug"])
          .where("status", "=", "live")
          .orderBy("created_at")
          .execute();
        const found = [];
        for (const m of markets) {
          const listings = await trx
            .selectFrom("listing as l")
            .leftJoin("neighborhood as n", "n.id", "l.neighborhood_id")
            .select(["l.slug", "l.updated_at", "n.slug as area"])
            .where("l.market_id", "=", m.id)
            .where("l.status", "in", ["public_info", "roastery_confirmed", "orderable"])
            .orderBy("l.slug")
            .execute();
          const menu = (await cityMenu(trx, m.id)).filter(canBeBought);
          const changed = new Map(
            menu.length === 0
              ? []
              : (
                  await trx
                    .selectFrom("product")
                    .select(["id", "updated_at"])
                    .where(
                      "id",
                      "in",
                      menu.map((c) => c.id),
                    )
                    .execute()
                ).map((p) => [p.id, p.updated_at] as const),
          );
          found.push({
            slug: m.slug,
            areas: [...new Set(listings.flatMap((l) => l.area ?? []))].sort(),
            roasters: listings.map((l) => ({ slug: l.slug, changedAt: iso(l.updated_at) })),
            coffees: menu.map((c) => ({
              shop: c.shop.slug,
              slug: c.slug,
              changedAt: iso(changed.get(c.id) ?? now()),
            })),
          });
        }
        return { markets: found };
      }),

    home: (who: Who, q: { market?: string | undefined; near?: string | undefined }) =>
      open(who, async (trx) => {
        const market = await marketOf(trx, q.market);
        const place = await areaOf(trx, market, q.near);
        const from = place?.at ?? null;
        const menu = await menuOf(trx, { market, from, who });
        const today = day(now(), market.timezone);
        const all = (await listingsOf(trx, market)).map((r) => lineOf(r, menu, from));
        const mine = who.kind === "user" ? await knownShops(trx, who.userId) : new Set<string>();
        const lines = nextRoasts(menu);
        const own = lines.filter((l) => mine.has(l.shop.id)).slice(0, 3);
        const pickToday = readyNow(menu).filter((c) => c.shop.pickup && openToday(c.shop, now()) !== null);
        return {
          market: marketName(market),
          place: placeName(place),
          live: who.kind === "user" ? await liveOrder(trx, who.userId) : null,
          roasts: (own.length > 0 ? own : closestRoasts(lines, 3)).map(roastLine),
          ownRoasts: own.length > 0,
          again: who.kind === "user" ? await buyAgain(trx, who.userId, menu) : [],
          newFromTheirs: who.kind === "user" ? await newFromTheirs(trx, who.userId, mine, menu) : [],
          runsOut: who.kind === "user" ? await almostGone(trx, who.userId, menu) : null,
          taste: who.kind === "user" ? await forYourTaste(trx, who.userId, menu) : null,
          ready: pickToday.slice(0, 3).map(card),
          week: roastedThisWeek(menu, today).slice(0, 4).map(card),
          roasters: inRoasterOrder(all, from)
            .slice(0, from ? 4 : 3)
            .map(bare),
          roastersInAll: all.length,
          firstOrderCents: await firstOrderIn(trx, market.id),
        };
      }),

    /** Three coffees of a taste, each from another roaster (Web 12.4). */
    tasteMatches: (
      who: Who,
      q: { market: string; near?: string | undefined; family?: FlavorFamily | undefined },
    ) =>
      open(who, async (trx) => {
        const market = await marketOf(trx, q.market);
        const place = await areaOf(trx, market, q.near);
        const menu = await menuOf(trx, { market, from: place?.at ?? null, who });
        const fits = menu.filter((c) => c.kind === "coffee" && (!q.family || c.taste === q.family));
        return { market: marketName(market), coffees: oneFromEach(fits, 3).map(card), total: fits.length };
      }),

    /** "How it works" with one real bag: the next roast that takes orders (Web 11.1). */
    how: (slug: string | undefined) =>
      open({ kind: "visitor" }, async (trx) => {
        const market = await marketOf(trx, slug, true);
        const { shipping_regions } = await trx
          .selectFrom("market")
          .select("shipping_regions")
          .where("id", "=", market.id)
          .executeTakeFirstOrThrow();
        const next = (await menuOf(trx, { market, from: null, who: { kind: "visitor" } }))
          .flatMap((c) => {
            const roast = c.kind === "coffee" ? nextRoastOf(c) : null;
            return roast ? [{ c, roast }] : [];
          })
          .sort((a, b) => a.roast.orderBy.getTime() - b.roast.orderBy.getTime())[0];
        return {
          market: marketName(market),
          shipsTo: [...shipping_regions],
          firstOrderCents: await firstOrderIn(trx, market.id),
          example: next
            ? {
                name: next.c.name,
                slug: next.c.slug,
                shop: shopName(next.c.shop),
                timeZone: next.c.shop.timeZone,
                orderBy: iso(next.roast.orderBy),
                roastOn: next.roast.roastOn,
                pickupFrom: iso(next.roast.pickupFrom),
                pickup: next.c.shop.pickup,
                ships: next.c.shop.ships,
                best: bestDays(next.c, next.roast.roastOn),
              }
            : null,
        };
      }),

    /** What somebody has at home (App 6.1). */
    homeShelf: (userId: string) =>
      open({ kind: "user", userId }, (trx) =>
        readHomeShelf(trx, userId, { now, fileUrl, menuOf, card, howItComes, openUntil }),
      ),

    /** The roasters somebody follows, by their next roast (Web 4.6). */
    following: (userId: string) =>
      open({ kind: "user", userId }, async (trx) => {
        const market = await marketOf(trx, undefined);
        const rows = await trx
          .selectFrom("roastery_follow as f")
          .innerJoin("roastery as r", "r.id", "f.roastery_id")
          .innerJoin("market as m", "m.id", "r.market_id")
          .select((e) => [
            "r.id",
            "r.slug",
            "r.name",
            "r.takes_orders",
            "r.paused_until",
            "r.timezone",
            "m.slug as market",
            "m.id as market_id",
            "f.roast_days",
            "f.new_coffee",
            e
              .selectFrom("orders as o")
              .select((x) => x.fn.countAll<number>().as("n"))
              .whereRef("o.roastery_id", "=", "r.id")
              .where("o.user_id", "=", userId)
              .where("o.is_test", "=", false)
              .where("o.status", "not in", ["draft", "cancelled"])
              .as("orders"),
          ])
          .where("f.user_id", "=", userId)
          .where("r.status", "!=", "offboarded")
          .execute();
        const roasts = new Map<string, NextRoast>();
        /** The bag that is roasted next, or the first one on the menu. */
        const shown = new Map<string, MenuCoffee>();
        for (const id of new Set(rows.map((r) => r.market_id))) {
          const menu = (await cityMenu(trx, id)).filter(canBeBought);
          for (const c of menu) if (!shown.has(c.shop.id)) shown.set(c.shop.id, c);
          for (const r of nextRoasts(menu.map((c) => forLists(c, null)))) {
            roasts.set(r.shop.id, r);
            if (r.coffees[0]) shown.set(r.shop.id, r.coffees[0]);
          }
        }
        return {
          market: marketName(market),
          shops: rows
            .map((r) => {
              const next = roasts.get(r.id);
              const bag = shown.get(r.id);
              return {
                slug: r.slug,
                name: r.name,
                market: r.market,
                look: bag ? look(bag) : null,
                nextRoast: next ? { on: next.on, orderBy: iso(next.orderBy), timeZone: r.timezone } : null,
                away: r.takes_orders ? null : { until: r.paused_until },
                orders: Number(r.orders),
                about: { roastDays: r.roast_days, newCoffee: r.new_coffee },
              };
            })
            .sort(
              (a, b) =>
                (a.nextRoast?.orderBy ?? "9").localeCompare(b.nextRoast?.orderBy ?? "9") ||
                a.name.localeCompare(b.name, "en"),
            ),
        };
      }),

    coffees: (
      who: Who,
      q: {
        market: string;
        near?: string | undefined;
        when?: "ready" | "week" | undefined;
        taste?: string | undefined;
        miles?: number | undefined;
        decaf?: string | undefined;
        pickup?: string | undefined;
        from: number;
        count: number;
      },
    ) =>
      open(who, async (trx) => {
        const market = await marketOf(trx, q.market);
        const place = await areaOf(trx, market, q.near);
        const menu = await menuOf(trx, { market, from: place?.at ?? null, who });
        const kept = menu.filter(
          (c) =>
            (!q.taste || c.taste === q.taste) &&
            (!q.miles || (c.miles !== null && c.miles <= q.miles)) &&
            (!q.decaf || c.decaf) &&
            (!q.pickup || c.shop.pickup),
        );
        const found =
          q.when === "ready"
            ? readyNow(kept)
            : q.when === "week"
              ? roastedThisWeek(kept, day(now(), market.timezone))
              : inOrder(kept);
        return {
          market: marketName(market),
          place: placeName(place),
          total: found.length,
          shops: new Set(found.map((c) => c.shop.id)).size,
          coffees: found.slice(q.from, q.from + q.count).map(card),
        };
      }),

    // ---- One coffee -----------------------------------------------------------------------------

    coffee: (
      who: Who,
      shopSlug: string,
      coffeeSlug: string,
      near: string | undefined,
      email: string | null,
    ) =>
      open(who, async (trx) => {
        const row = await trx
          .selectFrom("product as p")
          .innerJoin("roastery as r", "r.id", "p.roastery_id")
          .where((e) => e.or([e("r.slug", "=", shopSlug), sql<boolean>`r.id::text = ${shopSlug}`]))
          .where("p.slug", "=", coffeeSlug)
          .where("p.status", "!=", "draft")
          .where("r.status", "in", ["active", "paused", "offboarded"])
          .select(["p.id", "r.market_id"])
          .executeTakeFirst();
        if (!row) throw new NotFound("coffee");
        const [menuCoffee] = await loadMenu(trx, now(), { productIds: [row.id] });
        if (!menuCoffee) throw new NotFound("coffee");
        const market = await marketOf(trx, menuCoffee.shop.market.slug);
        const place = await areaOf(trx, market, near);
        const from = place?.at ?? null;
        const c = forLists(menuCoffee, from);
        const { shop } = c;
        const today = day(now(), shop.timeZone);
        const warnings = await warningsOf(trx, shop.id, shop.timeZone, now());
        const menu = await menuOf(trx, { market, from, who, looksAt: shop.id });
        const others = inOrder(menu.filter((x) => x.id !== c.id));
        const here = others.filter((x) => x.shop.id === shop.id);

        const readyOn = readyOf(c);
        const roast = nextRoastOf(c);
        const full = c.roasts.find((r) => r.room !== null && r.room <= 0);
        const holidays = await shoppingStore(trx, now, secrets).mailHolidays(today);
        const box = boxPrice(shop, mainSize(c)?.grams ?? 340);
        const openDays = openDaysOf(shop);
        const leavesOn =
          openDays.weekdays.length > 0 ? nextOpenDay(addDays(today, 1), openDays) : addDays(today, 1);
        const doors = openToday(shop, now());
        const inside = opensNext(shop, now());

        return {
          id: c.id,
          slug: c.slug,
          name: c.name,
          market: marketName(market),
          shop: {
            ...shopName(shop),
            timeZone: shop.timeZone,
            miles: c.miles,
            hours: [...shop.hours],
            pickup: shop.pickup,
            ships: shop.ships,
            shipsTo: [...shop.market.shipsTo],
            open: shop.takesOrders,
            backOn: shop.pausedUntil,
          },
          taste: c.taste,
          roastLevel: c.roastLevel,
          notes: [...c.notes],
          description: c.description,
          origin: c.origin,
          producer: c.producer,
          process: c.process,
          variety: c.variety,
          grownAt: c.grownAt,
          decaf: c.decaf,
          organic: c.organic,
          ingredients: c.ingredients,
          allergens: c.allergens,
          photos: c.photos.map((p) => ({ url: fileUrl(p.key), alt: p.alt })),
          look: look(c),
          warnings: warnings.filter((x) => x.productId === c.id).map(inPublic),
          set: c.parts.map(({ slug, name, grams }) => ({ slug, name, grams })),
          sizes: c.sizes
            .filter((s) => s.available || s.shelf !== null)
            .map((s) => ({
              variantId: s.variantId,
              label: s.label,
              grams: s.grams,
              priceCents: s.price,
              grinds: [...s.grinds],
              ready: shop.takesOrders ? (s.shelf?.roastedOn ?? null) : null,
              fromRoast: s.available && roast !== null,
            })),
          problem:
            c.status !== "published" || shop.status === "offboarded"
              ? ("gone" as const)
              : !shop.takesOrders
                ? ("shop_away" as const)
                : c.saleState === "season_over" && readyOn === null
                  ? ("season_over" as const)
                  : readyOn === null && roast === null
                    ? ("sold_out" as const)
                    : null,
          ready:
            readyOn === null
              ? null
              : {
                  roastedOn: readyOn,
                  pickupFrom: shop.pickup ? iso(inside) : null,
                  pickupUntil: shop.pickup && doors && !doors.afterBreak ? iso(doors.until) : null,
                  best: bestDays(c, readyOn),
                  ships:
                    shop.ships && box
                      ? {
                          leavesOn,
                          arrives: arrival(leavesOn, { min: box.daysMin, max: box.daysMax }, holidays),
                        }
                      : null,
                },
          roast: roast && {
            on: roast.roastOn,
            orderBy: iso(roast.orderBy),
            pickupFrom: iso(roast.pickupFrom),
            best: bestDays(c, roast.roastOn),
            insteadOf: full && full.roastOn < roast.roastOn ? full.roastOn : null,
          },
          // Somebody who leaves in three weeks promises nothing for the weeks after that.
          regularly:
            shop.takesOrders &&
            (await makeTx(trx, who, clock, secrets).notices.lastOrderOn(shop.id)) === null &&
            c.saleState !== "season_over" &&
            c.sizes.some((s) => s.available) &&
            rhythmsFor(c.roasts, addDays(today, KNOWN_DAYS)).length > 0,
          shippingCents: shop.ships ? (box?.price ?? null) : null,
          freeShippingFromCents: shop.ships ? shop.freeShippingFrom : null,
          firstOrderCents: await firstOrderAt(trx, who, email, shop),
          brews: await brewsOf(trx, c.id, who),
          more: here.slice(0, 4).map(card),
          coffeesHere: here.length + (canBeBought(c) ? 1 : 0),
          similar: closeInTaste(
            c,
            others.filter((x) => x.shop.id !== shop.id || !canBeBought(c)),
          )
            .slice(0, 4)
            .map(card),
          seller: await sellerOf(trx, shop.id),
        };
      }),

    // ---- Roasteries -----------------------------------------------------------------------------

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

    roaster: (who: Who, slug: string, near: string | undefined, email: string | null) =>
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
        const menu = await menuOf(trx, { market, from, who });
        const joined = l.roastery_id !== null && ["active", "paused"].includes(l.roastery_status ?? "");
        const shop =
          joined && l.roastery_id
            ? (await loadShops(trx, now(), [l.roastery_id])).get(l.roastery_id)
            : undefined;
        // Somebody has said that the page is theirs, and it takes no orders yet (Web 6.19).
        const kept = l.roastery_id && !joined ? await keptPage(trx, l.roastery_id) : null;
        const usual = kept?.hours ?? listingHours(l.hours);
        // Its own coffees as they are now, so that somebody who has just changed one sees it here.
        const mine = shop
          ? (await loadMenu(trx, now(), { roasteryIds: [shop.id] }))
              .filter(canBeBought)
              .map((c) => forLists(c, from))
          : [];
        const at = l.lat !== null && l.lng !== null ? { lat: l.lat, lng: l.lng } : null;
        const photos = await trx
          .selectFrom("listing_photo")
          .select("url")
          .where("listing_id", "=", l.id)
          .orderBy("sort_order")
          .execute();
        const others = (await listingsOf(trx, market))
          .filter((r) => r.id !== l.id)
          .map((r) => lineOf(r, menu, at ?? from))
          .filter((x) => x.open);

        return {
          kind: shop ? ("shop" as const) : ("listing" as const),
          id: shop?.id ?? null,
          slug: l.slug,
          name: l.name,
          market: marketName(market),
          timeZone: shop?.timeZone ?? market.timezone,
          area: l.area_slug && l.area_name ? { slug: l.area_slug, name: l.area_name } : null,
          miles: from && at ? milesBetween(from, at) : null,
          at,
          street: l.street,
          town: l.city,
          region: l.region,
          postalCode: l.postal_code,
          phone: l.phone,
          website: l.website_url,
          story: shop ? l.story : (kept?.story ?? null),
          instagram: shop || kept ? l.instagram : null,
          confirmedOn: kept && day(kept.since, market.timezone),
          photos: photos.map((p) => ({ url: photoUrl(p.url), alt: l.name })),
          warnings: l.roastery_id
            ? (await warningsOf(trx, l.roastery_id, shop?.timeZone ?? market.timezone, now())).map(inPublic)
            : [],
          hours: shop ? hoursFromToday(shop, day(now(), shop.timeZone)) : usual,
          week: shop ? [...shop.hours] : usual,
          closedDays: shop ? closedDaysOf(shop) : [],
          otherDays: shop ? singleDaysOf(shop) : [],
          roastDays: shop ? await roastDaysOf(trx, shop.id) : [],
          pickup: shop ? shop.pickup : l.pickup_offered === true,
          pickupNote: shop?.pickupNote ?? null,
          ships: shop?.ships ?? false,
          shipsTo: [...(shop?.market.shipsTo ?? [])],
          shippingCents: shop?.ships ? (boxPrice(shop, 340)?.price ?? null) : null,
          freeShippingFromCents: shop ? shop.freeShippingFrom : l.free_shipping_threshold_cents,
          open: shop?.takesOrders === true && mine.length > 0,
          away: shop && !shop.takesOrders ? { until: shop.pausedUntil, why: l.pause_reason } : null,
          firstOrderCents: shop ? await firstOrderAt(trx, who, email, shop) : null,
          since: shop && l.claimed_at ? day(l.claimed_at, shop.timeZone) : null,
          following:
            shop && who.kind === "user"
              ? (await trx
                  .selectFrom("roastery_follow")
                  .select("roastery_id")
                  .where("roastery_id", "=", shop.id)
                  .where("user_id", "=", who.userId)
                  .executeTakeFirst()) !== undefined
              : null,
          ready: readyNow(mine).map(card),
          fromRoasts: inOrder(
            mine
              .filter((c) => c.readyRoastedOn === null || c.nextRoastOn !== null)
              .filter((c) => c.nextRoastOn !== null && c.readyRoastedOn === null),
          ).map(card),
          plan: shop?.takesOrders ? planOf(shop, mine) : [],
          counterItems: shop ? await counterItemsOf(trx, shop.id) : [],
          prices:
            l.price_low_cents !== null && l.price_high_cents !== null
              ? { from: l.price_low_cents, until: l.price_high_cents }
              : null,
          sellsOnline: l.sells_online,
          roastNote: l.roast_note,
          checkedOn: shop ? null : l.verified_on,
          nearby: inRoasterOrder(others, at ?? from)
            .slice(0, 2)
            .map((x) => ({ ...bare(x), miles: from && x.at ? milesBetween(from, x.at) : null })),
          seller: shop ? await sellerOf(trx, shop.id) : { legalName: null, address: null, phone: null },
        };
      }),

    // ---- Neighborhoods --------------------------------------------------------------------------

    area: (who: Who, marketSlug: string, slug: string) =>
      open(who, async (trx) => {
        const market = await marketOf(trx, marketSlug);
        const area = await areaOf(trx, market, slug);
        if (!area) throw new NotFound("area");
        const menu = await menuOf(trx, { market, from: area.at, who });
        const lines = (await listingsOf(trx, market)).map((r) => lineOf(r, menu, area.at));
        // In the neighborhood, or next to it.
        const here = inRoasterOrder(
          lines.filter((l) => l.areaSlug === area.slug || (l.miles !== null && l.miles <= 1.7)),
          area.at,
        );
        const shops = new Set(here.filter((l) => l.open).map((l) => l.slug));
        const coffees = menu.filter((c) => shops.has(c.shop.slug) && c.shop.pickup);
        const areas = await trx
          .selectFrom("neighborhood")
          .selectAll()
          .where("market_id", "=", market.id)
          .execute();
        return {
          market: marketName(market),
          area: { slug: area.slug, name: area.name, at: area.at, kind: area.kind },
          roasters: here.slice(0, 12).map(bare),
          open: here.filter((l) => l.open).length,
          pickupDays: [...new Set(coffees.flatMap((c) => c.shop.hours.map((h) => h.weekday)))].sort(
            (a, b) => ((a + 6) % 7) - ((b + 6) % 7),
          ),
          coffees: inOrder(coffees).slice(0, 4).map(card),
          around: areas
            .flatMap((a) => {
              if (a.slug === area.slug || a.center_lat === null || a.center_lng === null || !area.at)
                return [];
              const count = lines.filter((l) => l.areaSlug === a.slug).length;
              const miles = milesBetween(area.at, { lat: a.center_lat, lng: a.center_lng });
              return count > 0 ? [{ slug: a.slug, name: a.name, roasters: count, miles }] : [];
            })
            .sort((a, b) => a.miles - b.miles)
            .slice(0, 6)
            .map(({ miles: _, ...a }) => a),
        };
      }),

    /** The cities that somebody can choose, and which one is near a town or a ZIP code (Web 12.11). */
    cities: (typed: string | undefined) =>
      open({ kind: "visitor" }, (trx) =>
        asSystem(trx, async () => {
          const { rows } = await sql<{
            slug: string;
            name: string;
            status: "planned" | "live" | "paused";
            middle: string;
            lat: number;
            lng: number;
            nearby_miles: number;
            roasters: number;
            take_orders: number;
          }>`
            select m.slug, m.name, m.status, concat_ws(', ', coalesce(m.center_city, m.name), m.center_region) as middle,
              m.center_lat::float8 as lat, m.center_lng::float8 as lng, m.nearby_miles,
              (select count(*)::int from listing l where l.market_id = m.id
                 and l.status in ('public_info', 'roastery_confirmed', 'orderable')) as roasters,
              (select count(*)::int from roastery r where r.market_id = m.id and r.takes_orders) as take_orders
            from market m
            where m.status in ('live', 'paused') or m.announced_at is not null
            order by m.status = 'planned', m.created_at`.execute(trx);
          const cities = rows.map((m) => ({
            slug: m.slug,
            name: m.name,
            isOpen: m.status !== "planned",
            middle: m.middle,
            center: { lat: m.lat, lng: m.lng },
            nearbyMiles: m.nearby_miles,
            roasters: m.roasters,
            takeOrders: m.take_orders,
          }));
          const words = plain(typed ?? "");
          if (words.length < 2) return { cities, found: null };
          // A ZIP code, one of our neighborhoods, or a town: the first one that fits.
          const { rows: places } = await sql<{
            name: string;
            lat: number;
            lng: number;
            slug: string | null;
            area: string | null;
          }>`
            (select p.city || ', ' || p.region as name, p.lat::float8, p.lng::float8, n.slug, n.name as area, 0 as rank
             from postal_area p left join neighborhood n on n.id = p.neighborhood_id where p.postal_code = ${words})
            union all
            (select n.name, n.center_lat::float8, n.center_lng::float8, n.slug, n.name, 1
             from neighborhood n where n.center_lat is not null and lower(n.name) like ${`${words}%`} order by n.name limit 1)
            union all
            (select p.city || ', ' || p.region, avg(p.lat)::float8, avg(p.lng)::float8, null, null, 2
             from postal_area p where lower(p.city) like ${`${words}%`} or lower(p.city || ' ' || p.region) = ${words}
             group by p.city, p.region order by length(p.city), count(*) desc limit 1)
            order by rank limit 1`.execute(trx);
          const [place] = places;
          if (!place) return { cities, found: null };
          const at = { lat: place.lat, lng: place.lng };
          const far = cities
            .map((c) => ({ c, miles: milesBetween(c.center, at) }))
            .sort((a, b) => a.miles - b.miles);
          const near = far.find((x) => x.miles <= x.c.nearbyMiles);
          return {
            cities,
            found: {
              name: place.name,
              at,
              city: near?.c.slug ?? null,
              area: place.slug && place.area ? { slug: place.slug, name: place.area } : null,
              miles: Math.round(far.find((x) => x.c.isOpen)?.miles ?? 0),
            },
          };
        }),
      ),

    areas: (marketSlug: string, typed: string | undefined) =>
      open({ kind: "visitor" }, async (trx) => {
        const market = await marketOf(trx, marketSlug);
        const rows = await trx
          .selectFrom("neighborhood as n")
          .leftJoin("postal_area as p", "p.neighborhood_id", "n.id")
          .where("n.market_id", "=", market.id)
          .select(["n.slug", "n.name", "n.center_lat", "n.center_lng", "p.postal_code", "p.city"])
          .orderBy("n.name")
          .orderBy("p.postal_code")
          .execute();
        const areas = new Map<
          string,
          { slug: string; name: string; at: Place | null; town: string; zips: string[] }
        >();
        for (const r of rows) {
          const a = areas.get(r.slug) ?? {
            slug: r.slug,
            name: r.name,
            at:
              r.center_lat !== null && r.center_lng !== null
                ? { lat: r.center_lat, lng: r.center_lng }
                : null,
            town: r.city ?? market.name,
            zips: [],
          };
          if (r.postal_code) a.zips.push(r.postal_code);
          areas.set(r.slug, a);
        }
        const words = plain(typed ?? "");
        const fits = (a: { name: string; zips: string[]; town: string }) =>
          words === "" ||
          a.zips.some((z) => z.startsWith(words)) ||
          plain(a.name).startsWith(words) ||
          plain(a.name)
            .split(" ")
            .some((w) => w.startsWith(words));
        const found = [...areas.values()].filter(fits);
        // A ZIP that is known but belongs to no neighborhood of ours: a real place, too far away or not covered.
        const zip = /^\d{5}$/.test(words)
          ? await trx
              .selectFrom("postal_area")
              .selectAll()
              .where("postal_code", "=", words)
              .executeTakeFirst()
          : undefined;
        const miles = zip ? milesBetween(market.center, { lat: zip.lat, lng: zip.lng }) : 0;
        return {
          market: { ...marketName(market), center: market.center, nearbyMiles: market.nearbyMiles },
          areas: found,
          far:
            zip && found.length === 0
              ? { name: `${zip.city}, ${zip.region}`, at: { lat: zip.lat, lng: zip.lng }, miles }
              : null,
          moreCities: await moreCities(trx),
        };
      }),

    // ---- Search ---------------------------------------------------------------------------------

    search: (who: Who, q: { market: string; near?: string | undefined; q: string }) =>
      open(who, async (trx) => {
        const market = await marketOf(trx, q.market);
        const place = await areaOf(trx, market, q.near);
        const from = place?.at ?? null;
        const menu = await menuOf(trx, { market, from, who });
        const lines = inRoasterOrder(
          (await listingsOf(trx, market)).map((r) => lineOf(r, menu, from)),
          from,
        );
        const words = plain(q.q).split(" ").filter(Boolean);
        const coffees = searchCoffees(q.q, menu);
        const roasters =
          words.length === 0
            ? []
            : lines.filter((l) =>
                words.every((w) =>
                  plain(`${l.name} ${l.area ?? ""}`)
                    .split(" ")
                    .some((x) => x.startsWith(w)),
                ),
              );
        const wanted = coffees[0] ?? tasteOfAName(q.q);
        const rest = inOrder(menu.filter((c) => !coffees.includes(c)));
        const close = wanted ? closeInTaste(wanted, rest) : [];
        return {
          market: marketName(market),
          place: placeName(place),
          coffees: coffees.slice(0, 24).map(card),
          roasters: roasters.slice(0, 12).map(bare),
          sellers: lines
            .filter((l) => coffees.some((c) => c.shop.slug === l.slug) && !roasters.includes(l))
            .slice(0, 6)
            .map(bare),
          close: (close.length > 0 ? close : coffees.length > 0 ? [] : rest).slice(0, 4).map(card),
          taste: wanted?.flavorFamily ?? null,
          coffeesInAll: menu.length,
        };
      }),
  };

  // ---- Small readers ----------------------------------------------------------------------------

  /** Shops this person follows or has bought from. */
  async function knownShops(trx: Scoped, userId: string): Promise<Set<string>> {
    const followed = await trx
      .selectFrom("roastery_follow")
      .select("roastery_id")
      .where("user_id", "=", userId)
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

  async function liveOrder(trx: Scoped, userId: string) {
    const nearest = await trx
      .selectFrom("orders as o")
      .innerJoin("roastery as r", "r.id", "o.roastery_id")
      .leftJoin("roast as x", "x.id", "o.roast_id")
      .where("o.user_id", "=", userId)
      .where("o.is_test", "=", false)
      .where("o.status", "in", ["placed", "scheduled", "roasted", "ready", "shipped"])
      .select([
        "o.id",
        "o.number",
        "o.status",
        "o.fulfillment",
        "o.roast_date",
        "o.placed_at",
        "o.created_at",
        "o.hold_until",
        "o.arrives_from",
        "o.arrives_until",
        "o.leaves_on",
        sql<Date | null>`coalesce(o.ready_by, x.pickup_from)`.as("pickup_from"),
        "r.name",
        "r.timezone",
        CUSTOMER_CHOOSES.as("asks"),
      ])
      // What needs this person first: a question, then a bag that waits, then what comes next.
      .orderBy(sql`case when ${CUSTOMER_CHOOSES} then 0 when o.status = 'ready' then 1 else 2 end`)
      .orderBy(sql`coalesce(o.arrives_from, o.roast_date)`)
      .orderBy("o.created_at")
      .limit(5)
      .execute();
    const boxed = nearest.filter((x) => x.status === "shipped").map((x) => x.id);
    // They have another bag for it, or their money, so nobody waits for this box.
    const settled = (await loadOrders(trx, now(), boxed)).filter((x) => openLines(x.items).length === 0);
    const o = nearest.find((x) => x.asks || !settled.some((s) => s.id === x.id));
    if (!o) return null;
    const items = await trx
      .selectFrom("order_item as i")
      .innerJoin("product_variant as v", "v.id", "i.product_variant_id")
      .where("i.order_id", "=", o.id)
      .where("i.quantity", ">", 0)
      .select((e) => [
        "i.id",
        "i.name_snapshot",
        "i.roasted_on",
        e
          .selectFrom("product_photo as p")
          .select("p.file_key")
          .whereRef("p.product_id", "=", "v.product_id")
          .where("p.status", "=", "ready")
          .orderBy("p.sort_order")
          .limit(1)
          .as("photo"),
        "v.product_id",
      ])
      .orderBy("i.id")
      .execute();
    // A question names the coffee that it is about. Everything else names what they get: a bag of a stopped roast stays in the shop.
    const held = (await heldBackIn(trx, [o.id])).get(o.id) ?? [];
    const asked = o.asks ? [...held, ...(await missingNow(trx, o.id))] : [];
    const some = items.filter((i) => (o.asks ? asked.includes(i.id) : !held.includes(i.id)));
    const named = some.length > 0 ? some : items;
    const first = named[0];
    // Only from its roast day on, so that nobody else waits for this question.
    const isDue = o.roast_date === null || o.roast_date <= localTime(now(), o.timezone).day;
    const [whole] = isDue && !o.asks ? await loadOrders(trx, now(), [o.id]) : [];
    const isLate =
      whole !== undefined && latenessOf(whole, now()) !== "on_time" && !isAllHeld(whole.items, held);
    const box = o.status === "shipped" ? ((await boxesOf(trx, [o.id])).get(o.id) ?? null) : null;
    const looks = await looksOf(trx, first ? [first.product_id] : []);
    const { color, cut } = looks.get(first?.product_id ?? "") ?? PLAIN;
    return {
      number: o.number,
      shop: o.name,
      timeZone: o.timezone,
      coffee: first?.name_snapshot ?? "",
      more: named.length - 1,
      photo: first?.photo ? { url: fileUrl(first.photo), alt: first.name_snapshot } : null,
      look: { color, bag: bagUrl(cut) },
      get: o.fulfillment,
      state: o.asks
        ? ("asks" as const)
        : isLate
          ? ("late" as const)
          : o.status === "ready"
            ? ("ready" as const)
            : o.status === "shipped"
              ? ("on_the_way" as const)
              : o.status === "roasted" || first?.roasted_on
                ? ("roasted" as const)
                : ("roasts" as const),
      orderedOn: day(o.placed_at ?? o.created_at, o.timezone),
      roastOn: o.roast_date,
      pickupFrom: o.fulfillment === "pickup" ? o.pickup_from && iso(o.pickup_from) : null,
      holdUntil: o.hold_until,
      arrives: stillArrives(
        {
          status: o.status,
          leavesOn: o.leaves_on,
          arrives:
            o.arrives_from && o.arrives_until ? { from: o.arrives_from, until: o.arrives_until } : null,
          roastedOn: roastedOnOf(items.map((i) => ({ roastedOn: i.roasted_on }))),
        },
        o.timezone,
        now(),
      ),
      box,
      today: localTime(now(), o.timezone).day,
    };
  }

  /** Four coffees of the taste somebody likes best (Web 12.5). */
  async function forYourTaste(trx: Scoped, userId: string, menu: readonly InList[]) {
    const { taste } = await tasteOf(trx, userId, now());
    if (!taste) return null;
    const coffees = inOrder(menu.filter((c) => c.taste === taste.family)).slice(0, 4);
    return coffees.length > 0 ? { ...taste, coffees: coffees.map(card) } : null;
  }

  async function howItComes(trx: Scoped, today: PlainDate) {
    return { now: now(), holidays: await shoppingStore(trx, now, secrets).mailHolidays(today) };
  }

  /** "Your Guatemala Huehuetenango runs out around Sat, Apr 17" (Web 12.5). */
  async function almostGone(trx: Scoped, userId: string, menu: readonly InList[]) {
    const shelf = await loadShelf(trx, userId, now());
    if (shelf.had.length === 0 || shelf.onItsWay) return null;
    const out = runsOut({ ...shelf, menu, how: await howItComes(trx, shelf.today) });
    if (!out) return null;
    return {
      name: out.last.name,
      on: out.on,
      same: out.same,
      coffee: card(out.next),
      timeZone: out.next.shop.timeZone,
      get: out.get,
      openUntil: out.get === "pickup" ? openUntil(out.next) : null,
    };
  }
  /** A bag of it is ready, and somebody is behind the counter until then. */
  function openUntil(c: InList): string | null {
    const door = c.readyRoastedOn ? openToday(c.shop, now()) : null;
    return door && !door.afterBreak ? iso(door.until) : null;
  }

  /** The last coffees somebody had, if they can be bought again. */
  async function buyAgain(trx: Scoped, userId: string, menu: readonly InList[]) {
    const { rows } = await sql<{ product_id: string; bought_on: PlainDate }>`
      select v.product_id, max(coalesce(o.placed_at, o.created_at))::date as bought_on
      from orders o
      join order_item i on i.order_id = o.id
      join product_variant v on v.id = i.product_variant_id
      left join taste_answer t on t.order_item_id = i.id
      where o.user_id = ${userId} and o.status in ('fulfilled', 'expired') and not o.is_test and not o.is_gift and i.quantity > 0
      group by 1
      having not coalesce(bool_or(t.again = false), false)
      order by 2 desc
      limit 12`.execute(trx);
    return rows
      .flatMap((r) => {
        const c = menu.find((x) => x.id === r.product_id);
        return c ? [{ coffee: card(c), boughtOn: r.bought_on }] : [];
      })
      .slice(0, 2);
  }

  async function newFromTheirs(
    trx: Scoped,
    userId: string,
    shops: ReadonlySet<string>,
    menu: readonly InList[],
  ) {
    const theirs = menu.filter((c) => c.kind === "coffee" && shops.has(c.shop.id));
    if (theirs.length === 0) return [];
    const { rows } = await sql<{ id: string }>`
      select p.id from product p
      where p.id = any(${theirs.map((c) => c.id)}::uuid[])
        and p.published_at > ${new Date(now().getTime() - NEW_DAYS * 86_400_000)}
        and not exists (select 1 from order_item i
                        join orders o on o.id = i.order_id
                        join product_variant v on v.id = i.product_variant_id
                        where v.product_id = p.id and o.user_id = ${userId} and o.status <> 'draft')
      order by p.published_at desc, p.id
      limit 8`.execute(trx);
    return rows.flatMap((r) => theirs.filter((c) => c.id === r.id).map(card));
  }

  /** From when our terms count, and what comes next (Web 11.9). The first ones have no row. */
  async function termsNow(trx: Scoped) {
    const today = localTime(now(), OUR_TIME_ZONE).day;
    const rows = await trx
      .selectFrom("terms_change")
      .select(["starts_on", "changes"])
      .orderBy("starts_on", "desc")
      .limit(3)
      .execute();
    const coming = rows.find((r) => r.starts_on > today);
    return {
      since: rows.find((r) => r.starts_on <= today)?.starts_on ?? null,
      coming: coming ? { on: coming.starts_on as string, changes: coming.changes } : null,
    };
  }

  /** What a first order takes off in this city, for everybody who reads about it. */
  async function firstOrderIn(trx: Scoped, marketId: string): Promise<number | null> {
    const store = shoppingStore(trx, now, secrets);
    if (await store.isOff("first_order_discount")) return null;
    return (await store.discountRules([marketId], now())).get(marketId)?.amount ?? null;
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

  async function brewsOf(trx: Scoped, productId: string, who: Who) {
    const rows = await trx
      .selectFrom("brew_recipe")
      .selectAll()
      .where("product_id", "=", productId)
      .orderBy(sql`case method when 'v60' then 0 when 'espresso' then 1 when 'drip' then 2 else 3 end`)
      .execute();
    // Whoever told us how they make coffee sees that one first.
    const brew = who.kind === "user" ? (await tasteAnswers(trx, who.userId)).brew : null;
    const mine = (method: string) => (brew !== null && WAYS[brew].includes(method) ? 0 : 1);
    return [...rows]
      .sort((a, b) => mine(a.method) - mine(b.method))
      .map((r) => ({
        method: r.method,
        coffeeGrams: Number(r.coffee_g),
        waterGrams: r.water_g,
        waterCelsius: r.water_c === null ? null : Number(r.water_c),
        grind: r.grind,
        steps: [...stepsFrom(r.steps)],
      }));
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
      for (const r of c.roasts) {
        if (r.roastOn > until || (r.room !== null && r.room <= 0) || c.saleState !== "on_sale") continue;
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

/** What nobody should drink, for so many days after people were told (docs/PROBLEMS.md, part 4). */
async function warningsOf(trx: Scoped, shopId: string, timeZone: string, now: Date) {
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
const inPublic = (w: Awaited<ReturnType<typeof warningsOf>>[number]) => ({
  id: w.id,
  coffee: w.coffee,
  roastedOn: w.roastedOn,
});

/** "Tarrazú" is found by "tarrazu". */
const inShort = (m: Selectable<DB["market"]>) => ({
  slug: m.slug,
  name: m.name,
  city: m.center_city ?? m.name,
  region: m.center_region ?? m.shipping_regions[0] ?? "",
  promises: {
    holdDays: m.pickup_hold_days,
    closedDays: m.shop_closed_extra_days,
    readyDays: m.ready_sale_days,
    lateDays: m.parcel_late_days,
    reportDays: m.report_days,
    shopHours: m.shop_answer_hours,
    answerHours: m.support_answer_hours,
  },
});

/** There is something to choose: a second city is open, or opens soon (Web 12.11). */
async function moreCities(trx: Scoped): Promise<boolean> {
  const { n } = await trx
    .selectFrom("market")
    .select((e) => e.fn.countAll<number>().as("n"))
    .where((e) => e.or([e("status", "in", ["live", "paused"]), e("announced_at", "is not", null)]))
    .executeTakeFirstOrThrow();
  return Number(n) > 1;
}

const plain = (text: string): string =>
  text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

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
