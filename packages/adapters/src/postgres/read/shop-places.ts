import {
  closeInTaste,
  inOrder,
  milesBetween,
  NotFound,
  type Place,
  searchCoffees,
  tasteOfAName,
  type Who,
} from "@eightblocks/core";
import { sql } from "kysely";
import { asSystem } from "../roles";
import { moreCities, plain, type ShopBase } from "./shop-base";

// Neighborhoods, cities, and the search.

export function placePages(base: ShopBase) {
  const {
    open,
    marketOf,
    marketName,
    areaOf,
    placeName,
    menuOf,
    listingsOf,
    lineOf,
    inRoasterOrder,
    bare,
    card,
  } = base;
  return {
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
}
