import {
  addDays,
  type BatchFacts,
  type CoffeeFacts,
  type CostKind,
  type CoveredDays,
  cents,
  costInTime,
  type Facts,
  type FarBack,
  type HereRow,
  LOSS_OF_LEVEL_BPS,
  type LotFacts,
  localTime,
  mondayOf,
  type OrdersRow,
  type OtherRow,
  type OwnPlace,
  type PlaceRate,
  type PlainDate,
  type SalesPlace,
  type SoldRow,
  type TypedTotal,
  USUAL_CARD_RATE,
} from "@eightblocks/core";
import { sql } from "kysely";
import type { Scoped } from "../actor";

// Everything the book of a shop is opened from (core, business/book.ts). Read as the person who asks, or as the nightly
// job: whoever may not see these numbers gets empty lists from the database (docs/NUMBERS.md, part 5).

/** Two years and a season, so that every week has the same week a year before beside it. */
const DAYS_BACK = 7 * 118;
/** So many weeks we know day by day: twelve can be turned back to, and "eight weeks" before the oldest of them. */
const WEEKS_BY_DAY = 21;

export interface FactsOf {
  readonly shopId: string;
  readonly today: PlainDate;
  readonly timeZone: string;
  readonly far?: FarBack;
}

/** The day itself, or for older rows the first day of the part of its week that lies in its month. */
const bucket = (day: ReturnType<typeof sql>, dailyFrom: PlainDate) => sql<PlainDate>`
  case when ${day} >= ${dailyFrom}::date then ${day}
       else greatest(date_trunc('week', ${day}::timestamp), date_trunc('month', ${day}::timestamp))::date end`;

export async function readFacts(trx: Scoped, { shopId, today, timeZone, far }: FactsOf): Promise<Facts> {
  const usual = mondayOf(addDays(today, -DAYS_BACK));
  const since = far && far.since < usual ? mondayOf(far.since) : usual;
  const dailyFrom = far?.byDay ? since : mondayOf(addDays(today, -7 * WEEKS_BY_DAY));
  const until = addDays(today, 1);
  const soldOn = sql`(o.sold_at at time zone ${timeZone})::date`;

  // ---- their own places, from files
  const lines = await sql<{
    on: PlainDate;
    place: OwnPlace;
    what: "coffee" | "drinks_and_food" | "goods";
    product_id: string | null;
    grams: number | null;
    bags: string;
    cents: string;
  }>`
    select ${bucket(soldOn, dailyFrom)} as "on", o.place, l.what, l.product_id, l.grams,
           sum(greatest(l.quantity, 0)) as bags, sum(l.amount_cents) as cents
    from imported_order o join imported_order_line l on l.imported_order_id = o.id
    where o.roastery_id = ${shopId} and o.sold_at >= ${since}::date
    group by 1, 2, 3, 4, 5`.execute(trx);
  const orders = await sql<{
    on: PlainDate;
    place: OwnPlace;
    orders: string;
    mailed: string;
    free: string;
  }>`
    select ${bucket(soldOn, dailyFrom)} as "on", o.place, count(*) as orders,
           count(*) filter (where o.mailed) as mailed, count(*) filter (where o.free_postage) as free
    from imported_order o
    where o.roastery_id = ${shopId} and o.sold_at >= ${since}::date and o.amount_cents > 0
    group by 1, 2`.execute(trx);
  const covered = await trx
    .selectFrom("business_file")
    .select(["place", "covers_from", "covers_until"])
    .where("roastery_id", "=", shopId)
    .where("kind", "=", "sales")
    .where("done_at", "is not", null)
    .where("covers_until", ">=", since)
    .execute();
  const typed = await trx
    .selectFrom("sales_total")
    .select(["place", "what", "starts_on", "ends_on", "amount_cents", "bags"])
    .where("roastery_id", "=", shopId)
    .where("ends_on", ">=", since)
    .execute();

  // ---- Eight Blocks, on the day it was handed over
  const day = sql`b.on_day`;
  const here = await sql<{
    on: PlainDate;
    product_id: string;
    grams: number;
    bags: string;
    cents: string;
    new_bag: boolean;
  }>`
    select ${bucket(day, dailyFrom)} as "on", b.product_id, b.grams, b.new_bag, sum(b.quantity) as bags,
           sum(b.quantity * b.unit_price_cents) as cents
    from app_order_bags(${shopId}, ${since}, ${until}) b
    group by 1, 2, 3, 4`.execute(trx);
  const money = await sql<{ on: PlainDate; orders: string; fees: string; postage: string }>`
    select ${bucket(sql`a.handed_over_on`, dailyFrom)} as "on", count(*) filter (where not a.new_bag) as orders,
           sum(coalesce(a.fee_cents, 0) + coalesce(a.card_fee_cents, 0)) as fees,
           sum(coalesce(a.postage_cents, 0)) as postage
    from app_order_amounts(${shopId}, ${since}, ${until}) a
    group by 1`.execute(trx);
  const back = await sql<{ on: PlainDate; coffee: string; fees: string; postage: string }>`
    select ${bucket(sql`f.on_day`, dailyFrom)} as "on", sum(f.coffee_cents) as coffee, sum(f.postage_on_shop_cents) as postage,
           sum(coalesce(f.fee_back_cents, 0) + coalesce(f.card_fee_back_cents, 0)) as fees
    from app_order_refunds(${shopId}, ${since}, ${until}) f
    group by 1`.execute(trx);

  // ---- cafés and offices that order here, on the day it went out
  const business = await sql<{
    on: PlainDate;
    product_id: string | null;
    grams: number | null;
    bags: string;
    cents: string;
  }>`
    select ${bucket(sql`b.on_day`, dailyFrom)} as "on", b.product_id, b.grams, sum(b.bags) as bags, sum(b.cents) as cents
    from app_wholesale_out(${shopId}, ${since}, ${until}) b
    group by 1, 2, 3`.execute(trx);
  const delivered = await sql<{ on: PlainDate; orders: string }>`
    select ${bucket(sql`b.on_day`, dailyFrom)} as "on", count(distinct b.order_id) as orders
    from app_wholesale_out(${shopId}, ${since}, ${until}) b where b.bags > 0
    group by 1`.execute(trx);
  const taken = await sql<{ on: PlainDate; cents: string }>`
    select ${bucket(sql`f.on_day`, dailyFrom)} as "on", sum(f.cents) as cents
    from app_wholesale_fees(${shopId}, ${since}, ${until}) f
    group by 1`.execute(trx);

  // ---- coffees, what is in them, what a bag costs
  const coffees = await readCoffees(trx, shopId);
  const lots = await readLots(trx, shopId, timeZone);
  const batches = await trx
    .selectFrom("roast_batch")
    .select(["product_id", "roasted_at", "green_lb", "roasted_lb", "got_away"])
    .where("roastery_id", "=", shopId)
    .execute();
  const notSold = await trx
    .selectFrom("coffee_not_sold")
    .select(["on_date", "product_id", "pounds"])
    .where("roastery_id", "=", shopId)
    .execute();
  const rates = await trx.selectFrom("place_rate").selectAll().where("roastery_id", "=", shopId).execute();
  const setting = await trx
    .selectFrom("numbers_setting")
    .selectAll()
    .where("roastery_id", "=", shopId)
    .executeTakeFirst();

  // ---- what the shop costs
  const regular = await trx
    .selectFrom("regular_cost")
    .select(["id", "name", "category", "amount_cents", "every", "starts_on", "ended_on"])
    .where("roastery_id", "=", shopId)
    .execute();
  const paid = await trx
    .selectFrom("expense")
    .select(["paid_on", "category", "amount_cents", "lasts_years", "regular_cost_id"])
    .where("roastery_id", "=", shopId)
    .orderBy("paid_on")
    .execute();

  const rateAt = (place: "counter" | "website"): PlaceRate => {
    const r = rates.find((x) => x.place === place);
    return r
      ? {
          rateBps: r.card_rate_bps,
          fixed: cents(r.card_fixed_cents),
          box: cents(r.box_cents),
          freePostage: cents(r.free_postage_cents),
        }
      : { ...USUAL_CARD_RATE[place], box: cents(0), freePostage: cents(0) };
  };
  const other = lines.rows.flatMap((r): OtherRow[] =>
    r.what === "coffee" ? [] : [{ on: r.on, place: r.place, what: r.what, cents: cents(Number(r.cents)) }],
  );
  return {
    today,
    dailyFrom,
    sold: [
      ...lines.rows.flatMap((r): SoldRow[] =>
        r.what === "coffee"
          ? [
              {
                on: r.on,
                place: r.place,
                coffeeId: r.product_id,
                grams: r.grams,
                bags: Number(r.bags),
                cents: cents(Number(r.cents)),
              },
            ]
          : [],
      ),
      ...here.rows.map(
        (r): SoldRow => ({
          on: r.on,
          place: "eightblocks" satisfies SalesPlace,
          coffeeId: r.product_id,
          grams: r.grams,
          bags: Number(r.bags),
          cents: cents(Number(r.cents)),
          ...(r.new_bag ? { isNewBag: true } : {}),
        }),
      ),
      ...business.rows.map(
        (r): SoldRow => ({
          on: r.on,
          place: "wholesale",
          coffeeId: r.product_id,
          grams: r.grams,
          bags: Number(r.bags),
          cents: cents(Number(r.cents)),
          fromHere: true,
        }),
      ),
    ],
    orders: [
      ...orders.rows.map(
        (r): OrdersRow => ({
          on: r.on,
          place: r.place,
          orders: Number(r.orders),
          mailed: Number(r.mailed),
          freePostage: Number(r.free),
        }),
      ),
      ...delivered.rows.map(
        (r): OrdersRow => ({
          on: r.on,
          place: "wholesale",
          orders: Number(r.orders),
          mailed: 0,
          freePostage: 0,
        }),
      ),
    ],
    businessFees: taken.rows.map((r) => ({ on: r.on, cents: cents(Number(r.cents)) })),
    here: [
      ...money.rows.map(
        (r): HereRow => ({
          on: r.on,
          orders: Number(r.orders),
          fees: cents(Number(r.fees)),
          postage: cents(Number(r.postage)),
          refunded: cents(0),
        }),
      ),
      ...back.rows.map(
        (r): HereRow => ({
          on: r.on,
          orders: 0,
          fees: cents(-Number(r.fees)),
          postage: cents(Number(r.postage)),
          refunded: cents(Number(r.coffee)),
        }),
      ),
    ],
    typed: typed.flatMap((t): TypedTotal[] =>
      t.place === "other"
        ? []
        : [
            {
              place: t.place,
              what: t.what,
              from: t.starts_on,
              until: t.ends_on,
              cents: cents(t.amount_cents),
              bags: t.bags,
            },
          ],
    ),
    other,
    covered: covered.flatMap((c): CoveredDays[] =>
      c.place && c.covers_from && c.covers_until
        ? [{ place: c.place, from: c.covers_from, until: c.covers_until }]
        : [],
    ),
    notSold: notSold.map((r) => ({ on: r.on_date, coffeeId: r.product_id, pounds: Number(r.pounds) })),
    coffees,
    lots,
    batches: batches.map(
      (b): BatchFacts => ({
        on: localTime(b.roasted_at, timeZone).day,
        coffeeId: b.product_id,
        greenLb: Number(b.green_lb),
        roastedLb: Number(b.roasted_lb),
        gotAway: b.got_away,
      }),
    ),
    rates: { counter: rateAt("counter"), website: rateAt("website") },
    wholesale: {
      centsPerLb: setting?.wholesale_lb_cents ? cents(setting.wholesale_lb_cents) : null,
      bagLb: Number(setting?.wholesale_bag_lb ?? 5),
      packaging: setting?.wholesale_bag_cents == null ? null : cents(setting.wholesale_bag_cents),
    },
    drinks: { sells: setting?.sells_drinks_too ?? false, costBps: setting?.drinks_cost_bps ?? 3000 },
    regular: regular
      // Their own pay is no cost of the shop. It is in the plan for the bank.
      .filter((r) => !["owner_pay", "loan_payback", "sales_tax", "income_tax"].includes(r.category))
      .flatMap((r) =>
        costInTime(
          {
            name: r.name,
            every: r.every,
            amountCents: cents(r.amount_cents),
            startsOn: r.starts_on,
            endsOn: r.ended_on,
          },
          paid
            .filter((p) => p.regular_cost_id === r.id && p.paid_on <= today)
            .map((p) => ({ on: p.paid_on, cents: cents(p.amount_cents) })),
        ),
      ),
    payments: paid
      .filter((p) => p.paid_on <= today)
      .map((p) => ({
        kind: p.category as CostKind,
        amountCents: cents(p.amount_cents),
        paidOn: p.paid_on,
        isRegular: p.regular_cost_id !== null,
        lastsYears: p.lasts_years,
      })),
  };
}

export async function readCoffees(trx: Scoped, shopId: string): Promise<CoffeeFacts[]> {
  const coffees = await trx
    .selectFrom("product")
    .select(["id", "name", "kind", "status", "sale_state", "roast_level"])
    .where("roastery_id", "=", shopId)
    .orderBy("sort_order")
    .orderBy("created_at")
    .execute();
  const sizes = await trx
    .selectFrom("product_variant as v")
    .innerJoin("product as p", "p.id", "v.product_id")
    .leftJoin("bag_cost as b", "b.product_variant_id", "v.id")
    .select([
      "v.id",
      "v.product_id",
      "v.size_label",
      "v.grams",
      "v.price_cents",
      "v.available",
      "b.packaging_cents",
    ])
    .where("p.roastery_id", "=", shopId)
    .orderBy("v.grams")
    .execute();
  const madeOf = await trx
    .selectFrom("coffee_made_of")
    .select(["product_id", "green_lot_id", "share_bps"])
    .where("roastery_id", "=", shopId)
    .orderBy("share_bps", "desc")
    .execute();
  const losses = await trx
    .selectFrom("coffee_loss")
    .select(["product_id", "loss_bps", "comes_from"])
    .where("roastery_id", "=", shopId)
    .execute();
  const parts = await trx
    .selectFrom("product_set_item as i")
    .innerJoin("product as p", "p.id", "i.set_id")
    .select(["i.set_id", "i.product_id", "i.grams"])
    .where("p.roastery_id", "=", shopId)
    .orderBy("i.sort_order")
    .execute();
  return coffees.map((c): CoffeeFacts => {
    const loss = losses.find((l) => l.product_id === c.id);
    return {
      id: c.id,
      name: c.name,
      roast: c.roast_level,
      onSale: c.status === "published" && c.sale_state === "on_sale",
      lossBps: loss?.loss_bps ?? LOSS_OF_LEVEL_BPS[c.roast_level ?? "medium"],
      lossFrom: loss?.comes_from ?? "usual",
      madeOf: madeOf
        .filter((m) => m.product_id === c.id)
        .map((m) => ({ lotId: m.green_lot_id, shareBps: m.share_bps })),
      sizes: sizes
        .filter((s) => s.product_id === c.id && s.grams !== null)
        .map((s) => ({
          id: s.id,
          label: s.size_label,
          grams: s.grams as number,
          price: cents(s.price_cents),
          packaging: s.packaging_cents === null ? null : cents(s.packaging_cents),
          onSale: s.available,
        })),
      parts:
        c.kind === "set"
          ? parts.filter((p) => p.set_id === c.id).map((p) => ({ coffeeId: p.product_id, grams: p.grams }))
          : [],
    };
  });
}

export async function readLots(trx: Scoped, shopId: string, timeZone: string): Promise<LotFacts[]> {
  const lots = await trx
    .selectFrom("green_lot")
    .select(["id", "name"])
    .where("roastery_id", "=", shopId)
    .orderBy("created_at")
    .execute();
  const arrived = await trx
    .selectFrom("green_purchase")
    .select(["green_lot_id", "pounds", "cents_per_lb", "arrived_on"])
    .where("roastery_id", "=", shopId)
    .where("arrived_on", "is not", null)
    // It is there, and nobody has typed what it cost. It counts from then on.
    .where("cents_per_lb", ">", 0)
    .execute();
  const counts = await trx
    .selectFrom("green_count")
    .select(["green_lot_id", "pounds", "counted_at"])
    .where("roastery_id", "=", shopId)
    .execute();
  return lots.map((l) => ({
    id: l.id,
    name: l.name,
    arrived: arrived
      .filter((a) => a.green_lot_id === l.id)
      .map((a) => ({
        pounds: Number(a.pounds),
        centsPerLb: cents(a.cents_per_lb),
        arrivedOn: a.arrived_on as PlainDate,
      })),
    counts: counts
      .filter((c) => c.green_lot_id === l.id)
      .map((c) => ({ on: localTime(c.counted_at, timeZone).day, pounds: Number(c.pounds) })),
  }));
}
