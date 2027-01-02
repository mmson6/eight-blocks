import { cents, localTime, type Numbers, type PlainDate, type Who } from "@eightblocks/core";
import { sql } from "kysely";
import type { Scoped } from "../actor";
import { asSystem } from "../roles";
import { readDesk, readNumbersShop, readPeople, readReaders } from "./numbers-desk";
import { readFacts } from "./numbers-facts";
import { mustWorkAt } from "./shops";

/** What the numbers of an owner are made of: the facts, and what was sold, paid, tasted and is still to be roasted. */
export function readNumbers(trx: Scoped, who: Who, now: () => Date) {
  return {
    facts: (shopId, today, timeZone, far) =>
      readFacts(trx, { shopId, today, timeZone, ...(far ? { far } : {}) }),

    shop: (shopId) => readNumbersShop(trx, who, shopId, now()),

    desk: (shopId, timeZone, far) => readDesk(trx, shopId, timeZone, localTime(now(), timeZone).day, far),

    readers: (shopId) => readReaders(trx, shopId),

    people: (shopId, since, timeZone) => readPeople(trx, who, shopId, since, timeZone),

    async hours(shopId, from, until, timeZone) {
      const { rows } = await sql<{ weekday: number; hour: number; bags: number }>`
        select extract(dow from o.sold_at at time zone ${timeZone})::int as weekday,
               extract(hour from o.sold_at at time zone ${timeZone})::int as hour, sum(greatest(l.quantity, 0)) as bags
        from imported_order o join imported_order_line l on l.imported_order_id = o.id
        where o.roastery_id = ${shopId} and o.place = 'counter' and l.what = 'coffee'
          and (o.sold_at at time zone ${timeZone})::date between ${from} and ${until}
          -- Midnight to the second: the file said only the day.
          and (o.sold_at at time zone ${timeZone})::time <> time '00:00'
        group by 1, 2`.execute(trx);
      return rows;
    },

    async taste(shopId) {
      const { rows } = await sql<{
        product_id: string;
        answers: number;
        again: number;
        too_sour: number;
        too_bitter: number;
        too_dark: number;
        too_light: number;
        tasted_old: number;
      }>`select * from app_taste_totals(${shopId})`.execute(trx);
      return rows.map((r) => ({
        coffeeId: r.product_id,
        answers: r.answers,
        again: r.again,
        tooSour: r.too_sour,
        tooBitter: r.too_bitter,
        tooDark: r.too_dark,
        tooLight: r.too_light,
        tastedOld: r.tasted_old,
      }));
    },

    async hereOrders(shopId, since, until) {
      const { rows } = await sql<{
        on: PlainDate;
        acquisition: "platform" | "roastery";
        order_seq: "first" | "repeat";
        coffee: number;
        fee: number;
        person: string;
      }>`
        select a.handed_over_on as "on", a.acquisition, a.order_seq, a.subtotal_cents as coffee,
               coalesce(a.fee_cents, 0) as fee, p.person
        from app_order_amounts(${shopId}, ${since}, ${until}) a
        join app_order_people(${shopId}, ${since}) p on p.order_id = a.order_id
        where not a.new_bag
        order by 1, a.number`.execute(trx);
      return rows.map((r) => ({
        on: r.on,
        by: r.acquisition === "roastery" ? "own" : r.order_seq === "first" ? "first" : "again",
        coffee: cents(r.coffee),
        commission: cents(r.fee),
        person: r.person,
      }));
    },

    async paidHere(shopId, from, until) {
      const { rows } = await sql<{
        month: string;
        filed_by: "roastery" | "eightblocks";
        coffee: number;
        postage: number;
        tax: number;
      }>`
        select month, filed_by, sum(coffee) as coffee, sum(postage) as postage, sum(tax) as tax from (
          select to_char(a.ordered_on, 'YYYY-MM') as month, a.tax_filed_by as filed_by, a.subtotal_cents as coffee,
                 a.taxed_postage_cents as postage, a.tax_cents as tax
          from app_order_amounts(${shopId}, ${from}, ${until}, 'paid') a
          union all
          select to_char(f.on_day, 'YYYY-MM'), f.tax_filed_by, -f.coffee_cents, -f.taxed_postage_cents, -f.tax_cents
          from app_order_refunds(${shopId}, ${from}, ${until}, 'paid') f
        ) x group by 1, 2 order by 1`.execute(trx);
      return rows.map((r) => ({
        month: r.month,
        filedBy: r.filed_by,
        coffee: cents(r.coffee),
        taxedPostage: cents(r.postage),
        tax: cents(r.tax),
      }));
    },

    async soldDays(shopId, place, from, until, timeZone) {
      const { rows } = await sql<{ on: PlainDate }>`
        select distinct (o.sold_at at time zone ${timeZone})::date as "on" from imported_order o
        where o.roastery_id = ${shopId} and o.place = ${place}
          and (o.sold_at at time zone ${timeZone})::date between ${from} and ${until}
        order by 1`.execute(trx);
      return rows.map((r) => r.on);
    },

    async reviews(shopId) {
      const { rows } = await sql<{ week: PlainDate; edition: number; kept: number; prepared_at: Date }>`
        select distinct on (week_start) week_start as week, edition, (numbers ->> 'kept')::int as kept, prepared_at
        from weekly_review where roastery_id = ${shopId} order by week_start, edition desc`.execute(trx);
      return rows.map((r) => ({
        week: r.week,
        edition: r.edition,
        kept: cents(r.kept),
        preparedAt: r.prepared_at,
      }));
    },

    async roastsAhead(shopId, from) {
      if (who.kind !== "numbers")
        await mustWorkAt(trx, who, shopId, who.kind === "support" ? "numbers" : "member");
      // Which coffees are in a roast and how heavy they are says nothing about anybody's money.
      return asSystem(trx, async () => {
        const roasts = await trx
          .selectFrom("roast")
          .select(["id", "roast_on", "roast_schedule_id"])
          .where("roastery_id", "=", shopId)
          .where("roast_on", ">=", from)
          .where("status", "<>", "cancelled")
          .orderBy("roast_on")
          .execute();
        if (roasts.length === 0) return [];
        const ids = roasts.map((r) => r.id);
        const { rows: ordered } = await sql<{ roast_id: string; coffee: string; grams: number }>`
          select i.roast_id, part.coffee, sum(part.grams * i.quantity) as grams
          from order_item i
          join orders o on o.id = i.order_id
          join product_variant v on v.id = i.product_variant_id
          cross join lateral (
            select v.product_id::text as coffee, coalesce(i.grams, v.grams, 0) as grams where i.made_of is null
            union all
            select m ->> 'product_id', (m ->> 'grams')::int from jsonb_array_elements(coalesce(i.made_of, '[]')) m
          ) part
          where i.roast_id = any (${ids}::uuid[]) and o.status not in ('draft', 'cancelled', 'refunded') and not o.is_test
          group by 1, 2`.execute(trx);
        const extra = await trx
          .selectFrom("roast_extra_line")
          .select(["roast_id", "product_id", "place", "grams"])
          .where("roast_id", "in", ids)
          .execute();
        const { rows: business } = await sql<{ roast_id: string; coffee: string; grams: number }>`
          select coalesce(l.made_in, o.roast_id) as roast_id, l.product_id::text as coffee, sum(l.bags * l.grams) as grams
          from wholesale_order_line l join wholesale_order o on o.id = l.order_id
          where (o.roast_id = any (${ids}::uuid[]) or l.made_in = any (${ids}::uuid[])) and o.status in ('placed', 'out')
            and l.product_id is not null
          group by 1, 2`.execute(trx);
        const days = await trx
          .selectFrom("product_roast_day as d")
          .innerJoin("product as p", "p.id", "d.product_id")
          .select(["d.product_id", "d.roast_schedule_id"])
          .where("p.roastery_id", "=", shopId)
          .where("p.status", "=", "published")
          .execute();
        const only = await trx
          .selectFrom("roast_product")
          .select(["roast_id", "product_id"])
          .where("roast_id", "in", ids)
          .execute();
        return roasts.map((r) => {
          const mine = new Set([
            ...only.filter((x) => x.roast_id === r.id).map((x) => x.product_id),
            ...(only.some((x) => x.roast_id === r.id)
              ? []
              : days.filter((d) => d.roast_schedule_id === r.roast_schedule_id).map((d) => d.product_id)),
            ...ordered.filter((o) => o.roast_id === r.id).map((o) => o.coffee),
            ...extra.filter((x) => x.roast_id === r.id).map((x) => x.product_id),
            ...business.filter((x) => x.roast_id === r.id).map((x) => x.coffee),
          ]);
          const typed = (id: string, place: string) =>
            extra.reduce(
              (n, x) => n + (x.roast_id === r.id && x.product_id === id && x.place === place ? x.grams : 0),
              0,
            );
          return {
            id: r.id,
            on: r.roast_on,
            coffees: [...mine].map((id) => ({
              coffeeId: id,
              here: ordered.find((o) => o.roast_id === r.id && o.coffee === id)?.grams ?? 0,
              website: typed(id, "website"),
              wholesale:
                typed(id, "wholesale") +
                (business.find((x) => x.roast_id === r.id && x.coffee === id)?.grams ?? 0),
              shelf: typed(id, "shelf"),
            })),
          };
        });
      });
    },
  } satisfies Partial<Numbers>;
}
