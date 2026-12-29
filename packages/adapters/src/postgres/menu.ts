import {
  addDays,
  type CoffeeColor,
  cents,
  colorOf,
  grouped,
  localTime,
  type MenuCoffee,
  type MenuShop,
  type MenuSize,
  type OpenRoast,
  type PlainDate,
} from "@eightblocks/core";
import { sql } from "kysely";
import type { Scoped } from "./actor";
import { speaking } from "./roles";

/** Which part of the menu. Without a filter for a coffee only what can be shown in a shop comes back. */
export interface MenuFilter {
  readonly marketId?: string;
  readonly roasteryIds?: readonly string[];
  readonly productIds?: readonly string[];
  readonly variantIds?: readonly string[];
  /** Also drafts and archived coffees, for the team's own pages. */
  readonly everything?: boolean;
  /** The place that this regular order keeps in a roast counts as free. */
  readonly withoutRegular?: string;
}

export const minutesOf = (time: string): number => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));

/** Hours of a listing without a shop are kept as [{ weekday, opens: "08:00", closes: "15:00" }]. */
export function listingHours(raw: unknown): { weekday: number; opens: number; closes: number }[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((h) =>
    h && typeof h.weekday === "number" && typeof h.opens === "string" && typeof h.closes === "string"
      ? [{ weekday: h.weekday, opens: minutesOf(h.opens), closes: minutesOf(h.closes) }]
      : [],
  );
}

/**
 * Reads what the shops sell now, in five queries. It runs as `eb_system`, because how much room a roast has
 * is worked out from other people's orders. The API passes on that a roast is full, never how full it is.
 */
export async function loadMenu(trx: Scoped, now: Date, filter: MenuFilter): Promise<MenuCoffee[]> {
  let products = trx.selectFrom("product as p").selectAll("p");
  if (filter.variantIds) {
    if (filter.variantIds.length === 0) return [];
    products = products.where("p.id", "in", (q) =>
      q
        .selectFrom("product_variant")
        .select("product_id")
        .where("id", "in", [...(filter.variantIds ?? [])]),
    );
  }
  if (filter.productIds) {
    if (filter.productIds.length === 0) return [];
    products = products.where("p.id", "in", [...filter.productIds]);
  }
  if (filter.roasteryIds) products = products.where("p.roastery_id", "in", [...filter.roasteryIds]);
  if (filter.marketId) {
    const market = filter.marketId;
    products = products.where("p.roastery_id", "in", (q) =>
      q
        .selectFrom("roastery")
        .select("id")
        .where("market_id", "=", market)
        .where("status", "in", ["active", "paused"]),
    );
  }
  if (!filter.everything && !filter.variantIds && !filter.productIds) {
    products = products.where("p.status", "=", "published");
  }
  const coffees = await products.orderBy("p.sort_order").orderBy("p.created_at").execute();
  if (coffees.length === 0) return [];
  const ids = coffees.map((c) => c.id);

  const shops = await loadShops(trx, now, [...new Set(coffees.map((c) => c.roastery_id))]);
  const sizes = await trx
    .selectFrom("product_variant")
    .select([
      "id",
      "product_id",
      "size_label",
      "grams",
      "price_cents",
      "available",
      "grinds",
      "ready_quantity",
      "ready_roasted_on",
    ])
    .where("product_id", "in", ids)
    .orderBy("sort_order")
    .orderBy("price_cents")
    .execute();
  const roasts = await openRoasts(trx, now, ids, filter.withoutRegular ?? null);
  const sets = coffees.filter((c) => c.kind === "set").map((c) => c.id);
  const parts =
    sets.length === 0
      ? []
      : await trx
          .selectFrom("product_set_item as i")
          .innerJoin("product as p", "p.id", "i.product_id")
          .select(["i.set_id", "i.grams", "p.id", "p.slug", "p.name", "p.status", "p.sale_state"])
          .where("i.set_id", "in", sets)
          .orderBy("i.sort_order")
          .execute();
  const photos = await trx
    .selectFrom("product_photo")
    .select(["product_id", "file_key", "alt", "cut_key"])
    .where("product_id", "in", [...new Set([...ids, ...parts.map((p) => p.id)])])
    .where("status", "=", "ready")
    .orderBy("sort_order")
    .execute();
  const photosBy = grouped(photos, (p) => p.product_id);
  const sizesBy = grouped(sizes, (s) => s.product_id);
  const partsBy = grouped(parts, (p) => p.set_id);
  const todayAt = new Map<string, PlainDate>();
  for (const { timeZone } of shops.values()) {
    if (!todayAt.has(timeZone)) todayAt.set(timeZone, localTime(now, timeZone).day);
  }
  const photosOf = (id: string) =>
    (photosBy.get(id) ?? []).map((p) => ({ key: p.file_key, alt: p.alt, cut: p.cut_key }));

  return coffees.map((c): MenuCoffee => {
    const shop = shops.get(c.roastery_id);
    if (!shop) throw new Error(`Coffee ${c.id} has no shop`);
    const today = todayAt.get(shop.timeZone) ?? localTime(now, shop.timeZone).day;
    const oldest = addDays(today, -shop.market.readySaleDays);
    const inside = partsBy.get(c.id) ?? [];
    const lastDay = c.on_sale_until;
    const sellable = (day: PlainDate) =>
      (c.on_sale_from === null || day >= c.on_sale_from) && (lastDay === null || day <= lastDay);
    return {
      id: c.id,
      slug: c.slug,
      name: c.name,
      kind: c.kind,
      shop,
      status: c.status,
      // A set can be had as long as all of its coffees can.
      saleState:
        c.sale_state === "on_sale" &&
        inside.some((p) => p.status !== "published" || p.sale_state !== "on_sale")
          ? "sold_out"
          : c.sale_state,
      parts: inside.map((p) => ({ coffeeId: p.id, slug: p.slug, name: p.name, grams: p.grams })),
      taste: c.flavor_family,
      roastLevel: c.roast_level,
      notes: c.tasting_notes,
      origin: c.origin,
      producer: c.producer,
      process: c.process,
      variety: c.variety,
      grownAt: c.grown_at,
      description: c.description,
      decaf: c.is_decaf,
      organic: c.is_organic,
      flavored: c.is_flavored,
      ingredients: c.ingredients,
      allergens: c.allergens,
      best:
        c.best_from_day !== null && c.best_until_day !== null
          ? { from: c.best_from_day, until: c.best_until_day }
          : null,
      place: c.sort_order,
      // A set without a picture of its own shows its bags.
      color: colorOf({
        chosen: c.color as CoffeeColor | null,
        decaf: c.is_decaf,
        notes: c.tasting_notes,
        taste: c.flavor_family,
      }),
      photos: photosBy.has(c.id) ? photosOf(c.id) : inside.flatMap((p) => photosOf(p.id).slice(0, 1)),
      sizes: (sizesBy.get(c.id) ?? []).map(
        (s): MenuSize => ({
          variantId: s.id,
          label: s.size_label,
          grams: s.grams,
          price: cents(s.price_cents),
          available: s.available,
          grinds: s.grinds,
          shelf:
            s.ready_quantity > 0 && s.ready_roasted_on !== null && s.ready_roasted_on >= oldest
              ? { bags: s.ready_quantity, roastedOn: s.ready_roasted_on }
              : null,
        }),
      ),
      roasts: (roasts.get(c.id) ?? []).filter((r) => sellable(r.roastOn)),
      lastDay,
    };
  });
}

/** A page asks for its shop in several places. As long as nothing can change, once is enough for each role. */
const keptShops = new WeakMap<Scoped, Map<string, MenuShop>>();

export async function loadShops(
  trx: Scoped,
  now: Date,
  roasteryIds: readonly string[],
): Promise<ReadonlyMap<string, MenuShop>> {
  const at = speaking(trx);
  if (!at?.onlyLooks) return readShops(trx, now, roasteryIds);
  const kept = keptShops.get(trx) ?? new Map<string, MenuShop>();
  keptShops.set(trx, kept);
  const { role } = at;
  const missing = roasteryIds.filter((id) => !kept.has(`${role} ${id}`));
  for (const [id, shop] of await readShops(trx, now, missing)) kept.set(`${role} ${id}`, shop);
  return new Map(
    roasteryIds.flatMap((id): [string, MenuShop][] => {
      const shop = kept.get(`${role} ${id}`);
      return shop ? [[id, shop]] : [];
    }),
  );
}

async function readShops(
  trx: Scoped,
  now: Date,
  roasteryIds: readonly string[],
): Promise<ReadonlyMap<string, MenuShop>> {
  if (roasteryIds.length === 0) return new Map();
  const ids = [...roasteryIds];
  const rows = await trx
    .selectFrom("roastery as r")
    .innerJoin("market as m", "m.id", "r.market_id")
    .leftJoin("listing as l", "l.roastery_id", "r.id")
    .leftJoin("neighborhood as n", "n.id", "l.neighborhood_id")
    .leftJoin("shop_standing as t", "t.roastery_id", "r.id")
    .where("r.id", "in", ids)
    .select([
      "t.stands",
      "r.id",
      "r.slug",
      "r.name",
      "r.status",
      "r.takes_orders",
      "r.paused_until",
      "r.timezone",
      "r.pickup_enabled",
      "r.pickup_note",
      "r.ships",
      "r.roasts_late",
      "r.rings_here",
      "r.mail_comes_at",
      "r.free_shipping_threshold_cents",
      "m.id as market_id",
      "m.slug as market_slug",
      "m.name as market_name",
      "m.center_city",
      "m.currency",
      "m.shipping_regions",
      "m.pickup_hold_days",
      "m.shop_closed_extra_days",
      "m.support_answer_hours",
      "m.ready_sale_days",
      "m.tax_filed_by",
      "m.shop_answer_hours",
      "m.parcel_late_days",
      "m.report_days",
      "m.auto_approve_cents",
      "m.person_from_reports",
      "m.batch_from_reports",
      "l.phone",
      "l.street",
      "l.city",
      "l.region",
      "l.postal_code",
      "l.lat",
      "l.lng",
      "n.slug as neighborhood_slug",
      "n.name as neighborhood_name",
    ])
    .execute();
  const hours = await trx
    .selectFrom("pickup_window")
    .select(["roastery_id", "weekday", "opens_local", "closes_local"])
    .where("roastery_id", "in", ids)
    .orderBy("weekday")
    .orderBy("opens_local")
    .execute();
  const closed = await trx
    .selectFrom("closure")
    .select(["roastery_id", "starts_on", "ends_on"])
    .where("roastery_id", "in", ids)
    .where("ends_on", ">=", localTime(new Date(now.getTime() - 14 * 86_400_000), "UTC").day)
    .execute();
  const others = await trx
    .selectFrom("other_day")
    .select(["roastery_id", "day", "is_closed", "opens", "closes", "note"])
    .where("roastery_id", "in", ids)
    .where("day", ">=", localTime(new Date(now.getTime() - 2 * 86_400_000), "UTC").day)
    .orderBy("day")
    .execute();
  const postage = await trx
    .selectFrom("shipping_estimate")
    .select(["roastery_id", "up_to_grams", "price_cents", "days_min", "days_max"])
    .where("roastery_id", "in", ids)
    .orderBy("up_to_grams")
    .execute();
  const boxes = await trx.selectFrom("shop_box").selectAll().where("roastery_id", "in", ids).execute();
  const hoursBy = grouped(hours, (h) => h.roastery_id);
  const closedBy = grouped(closed, (c) => c.roastery_id);
  const othersBy = grouped(others, (o) => o.roastery_id);
  const postageBy = grouped(postage, (p) => p.roastery_id);
  const boxesBy = grouped(boxes, (b) => b.roastery_id);

  return new Map(
    rows.map((r): [string, MenuShop] => [
      r.id,
      {
        id: r.id,
        slug: r.slug,
        name: r.name,
        status: r.status,
        phone: r.phone,
        takesOrders: r.takes_orders ?? false,
        pausedUntil: r.paused_until,
        timeZone: r.timezone,
        market: {
          id: r.market_id,
          slug: r.market_slug,
          name: r.market_name,
          city: r.center_city,
          currency: r.currency,
          shipsTo: r.shipping_regions,
          holdDays: r.pickup_hold_days,
          closedExtraDays: r.shop_closed_extra_days,
          readySaleDays: r.ready_sale_days,
          taxFiledBy: r.tax_filed_by,
          shopAnswerHours: r.shop_answer_hours,
          parcelLateDays: r.parcel_late_days,
          reportDays: r.report_days,
          autoApproveCents: r.auto_approve_cents,
          personFromReports: r.person_from_reports,
          batchFromReports: r.batch_from_reports,
          answerHours: r.support_answer_hours,
        },
        neighborhood:
          r.neighborhood_slug && r.neighborhood_name
            ? { slug: r.neighborhood_slug, name: r.neighborhood_name }
            : null,
        street: r.street,
        town: r.city,
        region: r.region ?? r.shipping_regions[0] ?? "",
        postalCode: r.postal_code,
        at: r.lat !== null && r.lng !== null ? { lat: r.lat, lng: r.lng } : null,
        pickup: r.pickup_enabled,
        pickupNote: r.pickup_note,
        ships: r.ships,
        freeShippingFrom:
          r.free_shipping_threshold_cents === null ? null : cents(r.free_shipping_threshold_cents),
        hours: (hoursBy.get(r.id) ?? []).map((h) => ({
          weekday: h.weekday,
          opens: minutesOf(h.opens_local),
          closes: minutesOf(h.closes_local),
        })),
        daysOff: (closedBy.get(r.id) ?? []).flatMap((c) => daysFrom(c.starts_on, c.ends_on)),
        otherDays: (othersBy.get(r.id) ?? []).map((o) => ({
          day: o.day,
          isClosed: o.is_closed,
          opens: o.opens,
          closes: o.closes,
          note: o.note,
        })),
        postage: (postageBy.get(r.id) ?? []).map((p) => ({
          upToGrams: p.up_to_grams,
          price: cents(p.price_cents),
          daysMin: p.days_min,
          daysMax: p.days_max,
        })),
        boxes: (boxesBy.get(r.id) ?? []).map((b) => ({
          upToGrams: b.up_to_grams,
          length: b.length_in,
          width: b.width_in,
          height: b.height_in,
        })),
        roastsLate: r.roasts_late,
        ringsHere: r.rings_here,
        mailComesAt: r.mail_comes_at,
        stands: r.stands ?? "with_others",
      },
    ]),
  );
}

function daysFrom(from: PlainDate, until: PlainDate): PlainDate[] {
  const days: PlainDate[] = [];
  for (let on = from; on <= until && days.length < 400; on = addDays(on, 1)) days.push(on);
  return days;
}

/** The roasts that still take orders, for each coffee, and how many bags of it still fit into each. */
async function openRoasts(
  trx: Scoped,
  now: Date,
  productIds: readonly string[],
  withoutRegular: string | null,
): Promise<ReadonlyMap<string, OpenRoast[]>> {
  const { rows } = await sql<{
    product_id: string;
    id: string;
    roast_on: PlainDate;
    cutoff_at: Date;
    pickup_from: Date;
    boxes_leave_at: Date | null;
    room: number | null;
  }>`
    with these as (
      select p.id as product_id, p.max_bags_per_roast, r.*
      from product p
      join roast r on r.roastery_id = p.roastery_id and r.status = 'open' and r.cutoff_at > ${now}
      where p.id = any (${[...productIds]}::uuid[])
        and case when r.is_extra
              then exists (select 1 from roast_product x where x.roast_id = r.id and x.product_id = p.id)
              else exists (select 1 from product_roast_day d
                           where d.product_id = p.id and d.roast_schedule_id = r.roast_schedule_id)
            end
        -- "Sold out, only for this roast": also for a set with that coffee in it.
        and not exists (select 1 from roast_without w where w.roast_id = r.id
                          and (w.product_id = p.id
                               or exists (select 1 from product_set_item s where s.set_id = p.id and s.product_id = w.product_id)))
    ),
    taken as (
      select roast_id, product_id, sum(quantity)::int as bags
      from (
        select i.roast_id, v.product_id, i.quantity
        from orders o
        join order_item i on i.order_id = o.id
        join product_variant v on v.id = i.product_variant_id
        where i.roast_id in (select id from these) and o.status in ('placed', 'scheduled') and not o.is_test
        union all
        -- Whoever gets it regularly keeps a place in the roast before it is charged.
        select t.roast_id, v.product_id, s.quantity
        from subscription_turn t
        join subscription s on s.id = t.subscription_id and s.status = 'active'
        join product_variant v on v.id = s.product_variant_id
        where t.roast_id in (select id from these) and t.status in ('planned', 'set_aside', 'card_failed')
          and s.id is distinct from ${withoutRegular}::uuid
      ) all_bags
      group by 1, 2
    )
    select t.product_id, t.id, t.roast_on, t.cutoff_at, t.pickup_from, t.boxes_leave_at,
           least(
             t.max_bags - coalesce((select sum(bags) from taken where roast_id = t.id), 0),
             t.max_bags_per_roast - coalesce((select bags from taken
                                              where roast_id = t.id and product_id = t.product_id), 0)
           )::int as room
    from these t
    order by t.roast_on`.execute(trx);

  const found = new Map<string, OpenRoast[]>();
  for (const r of rows) {
    const list = found.get(r.product_id) ?? [];
    list.push({
      id: r.id,
      roastOn: r.roast_on,
      orderBy: r.cutoff_at,
      pickupFrom: r.pickup_from,
      boxesLeaveAt: r.boxes_leave_at ?? r.pickup_from,
      room: r.room,
    });
    found.set(r.product_id, list);
  }
  return found;
}
