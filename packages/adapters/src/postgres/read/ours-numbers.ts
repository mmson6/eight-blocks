import {
  AGAIN_LOOKS_BACK_DAYS,
  AGAIN_WITHIN_DAYS,
  addDays,
  atLocal,
  LARGEST_OVER_DAYS,
  LAST_DAYS,
  localTime,
  milesBetween,
  NEAR_MILES,
  OUR_TIME_ZONE,
  ordersSay,
  type PlainDate,
  shareSays,
  wholeWeeks,
} from "@eightblocks/core";
import { type RawBuilder, sql } from "kysely";
import { type Scoped, withLook } from "../actor";
import { asSystem } from "../roles";
import { type OursPageDeps, PROMISES } from "./ours-day";

// Whether Eight Blocks works, in a few numbers (Web 10.29). Only counts, and only of what went through us: orders, regular orders and
// promises. The rules are in packages/core/src/quality/how-it-goes.ts.

/** An order that somebody paid for. A new bag for a broken one is none, and neither is a test. */
const ORDERS = sql`(
  select o.id, o.roastery_id, o.fulfillment, o.ship_to ->> 'postalCode' as postal_code, o.subtotal_cents,
         c.paid_at, coalesce(c.user_id, lower(c.guest_email::text)) as person, r.market_id
  from orders o join checkout c on c.id = o.checkout_id join roastery r on r.id = o.roastery_id
  where not o.is_test and o.replaces_order_id is null and o.status not in ('draft', 'cancelled') and c.paid_at is not null
)`;

export function makeOursNumberPages({ database, clock }: OursPageDeps) {
  const rowsOf = async <T>(trx: Scoped, query: RawBuilder<T>): Promise<T[]> =>
    (await query.execute(trx)).rows;

  return {
    /** `city`: only the shops there. Whoever has bought in two cities is one person in each. */
    howItGoes: (city: string | null) =>
      withLook(database, { kind: "system" }, (trx) =>
        asSystem(trx, async () => {
          const now = clock.now();
          const today = localTime(now, OUR_TIME_ZONE).day;
          const cities = await rowsOf(
            trx,
            sql<{ slug: string; name: string }>`
              select m.slug, m.name from market m
              where exists (select 1 from roastery r where r.market_id = m.id) order by m.name`,
          );
          const here = city ? sql`x.market_id = (select id from market where slug = ${city})` : sql`true`;
          const midnight = (day: PlainDate) => atLocal(day, 0, OUR_TIME_ZONE);
          const daysAgo = (days: number) => midnight(addDays(today, -days));

          const shown = wholeWeeks(today);
          const counted = await rowsOf(
            trx,
            sql<{ week: PlainDate; orders: number; coffee: number; people: number }>`
              with all_orders as materialized (select x.person, x.paid_at, x.subtotal_cents from ${ORDERS} x where ${here}),
              first as (select person, min(paid_at) as at from all_orders group by person)
              select date_trunc('week', a.paid_at at time zone ${OUR_TIME_ZONE})::date::text as week, count(*)::int as orders,
                sum(a.subtotal_cents)::int as coffee,
                count(distinct a.person) filter (where a.paid_at = f.at)::int as people
              from all_orders a join first f on f.person = a.person
              where a.paid_at >= ${midnight(shown[0]?.from ?? today)} group by 1`,
          );
          const weeks = shown.map(({ from, until }) => {
            const n = counted.find((c) => c.week === from);
            return {
              from,
              until,
              orders: n?.orders ?? 0,
              coffeeCents: n?.coffee ?? 0,
              newCustomers: n?.people ?? 0,
            };
          });

          // Their first order is long enough ago that the sixty days are over for everybody.
          const [again] = await rowsOf(
            trx,
            sql<{ part: number; of: number }>`
              with first as (select x.person, min(x.paid_at) as at from ${ORDERS} x where ${here} group by x.person)
              select count(*)::int as "of", count(*) filter (where exists (
                select 1 from ${ORDERS} x where ${here} and x.person = f.person and x.paid_at > f.at
                  and x.paid_at <= f.at + ${`${AGAIN_WITHIN_DAYS} days`}::interval))::int as part
              from first f where f.at >= ${daysAgo(AGAIN_LOOKS_BACK_DAYS)} and f.at < ${daysAgo(AGAIN_WITHIN_DAYS)}`,
          );

          // Where somebody lives who picks up we do not know. Whoever came to the counter was near enough.
          const [picked] = await rowsOf(
            trx,
            sql<{ n: number }>`
              select count(*)::int as n from ${ORDERS} x
              where ${here} and x.fulfillment = 'pickup' and x.paid_at >= ${daysAgo(LAST_DAYS)}`,
          );
          const boxes = await rowsOf(
            trx,
            sql<{ n: number; lat: number; lng: number; shop_lat: number; shop_lng: number }>`
              select count(*)::int as n, a.lat::float8 as lat, a.lng::float8 as lng, l.lat::float8 as shop_lat,
                l.lng::float8 as shop_lng
              from ${ORDERS} x
              join postal_area a on a.postal_code = left(x.postal_code, 5)
              join listing l on l.roastery_id = x.roastery_id
              where ${here} and x.fulfillment = 'shipping' and x.paid_at >= ${daysAgo(LAST_DAYS)} and l.lat is not null
              group by a.lat, a.lng, l.lat, l.lng`,
          );
          const nearBoxes = boxes
            .filter(
              (b) =>
                milesBetween({ lat: b.lat, lng: b.lng }, { lat: b.shop_lat, lng: b.shop_lng }) <= NEAR_MILES,
            )
            .reduce((n, b) => n + b.n, 0);

          const [kept] = await rowsOf(
            trx,
            sql<{ part: number; of: number }>`
              select count(*)::int as "of", count(*) filter (where p.kept_at <= p.due)::int as part
              from ${PROMISES} p join roastery x on x.id = p.roastery_id
              where ${here} and p.due > ${daysAgo(LAST_DAYS)} and p.due <= ${now}`,
          );
          const since = daysAgo(LAST_DAYS);
          const [stops] = await rowsOf(
            trx,
            sql<{ part: number; of: number }>`
              select count(*)::int as "of", count(*) filter (where s.stopped_at is not null)::int as part
              from subscription s join roastery x on x.id = s.roastery_id
              where ${here} and s.agreed_at <= ${since} and (s.stopped_at is null or s.stopped_at > ${since})`,
          );
          const shops = await rowsOf(
            trx,
            sql<{ name: string; n: number }>`
              select r.name, count(*)::int as n from ${ORDERS} x join roastery r on r.id = x.roastery_id
              where ${here} and x.paid_at >= ${daysAgo(LARGEST_OVER_DAYS)} group by r.id, r.name order by n desc, r.name`,
          );
          const all = shops.reduce((n, s) => n + s.n, 0);
          const pickups = picked?.n ?? 0;
          return {
            today,
            cities,
            weeks,
            orders: ordersSay(weeks.map((w) => w.orders)),
            shares: {
              again: shareSays("again", again?.part ?? 0, again?.of ?? 0),
              nearby_pickup: shareSays("nearby_pickup", pickups, pickups + nearBoxes),
              on_time: shareSays("on_time", kept?.part ?? 0, kept?.of ?? 0),
              stops: shareSays("stops", stops?.part ?? 0, stops?.of ?? 0),
              // One shop alone always has everything, and that says nothing.
              largest_shop:
                shops.length < 2
                  ? shareSays("largest_shop", 0, 0)
                  : shareSays("largest_shop", shops[0]?.n ?? 0, all),
            },
            largestShop: shops.length < 2 ? null : (shops[0]?.name ?? null),
          };
        }),
      ),
  };
}
