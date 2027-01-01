import {
  bestDays,
  canBeBought,
  closestRoasts,
  type FlavorFamily,
  forLists,
  type InList,
  inOrder,
  isAllHeld,
  latenessOf,
  localTime,
  type MenuCoffee,
  type NextRoast,
  nextRoastOf,
  nextRoasts,
  OUR_TIME_ZONE,
  oneFromEach,
  openLines,
  openToday,
  type PlainDate,
  readyNow,
  roastedOnOf,
  roastedThisWeek,
  runsOut,
  stillArrives,
  type Who,
} from "@eightblocks/core";
import { type Selectable, sql } from "kysely";
import type { Scoped } from "../actor";
import { loadShelf } from "../home-shelf";
import { looksOf, PLAIN } from "../looks";
import { loadMenu } from "../menu";
import { boxesOf, CUSTOMER_CHOOSES, heldBackIn, missingNow } from "../open-matters";
import type { DB } from "../schema";
import { loadOrders } from "../stores/orders";
import { shoppingStore } from "../stores/shopping";
import { readHomeShelf } from "./home-shelf";
import { day, iso, moreCities, type ShopBase } from "./shop-base";
import { tasteOf } from "./taste";

// The first page of a city, its lists of coffees, and what somebody follows or has at home.

/** So long a coffee is new (App 2.6). */
const NEW_DAYS = 30;
export function homePages(base: ShopBase) {
  const {
    now,
    secrets,
    fileUrl,
    open,
    cityMenu,
    marketOf,
    marketName,
    areaOf,
    placeName,
    menuOf,
    listingsOf,
    lineOf,
    inRoasterOrder,
    bare,
    bagUrl,
    look,
    shopName,
    card,
    roastLine,
    knownShops,
  } = base;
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
  };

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
}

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
