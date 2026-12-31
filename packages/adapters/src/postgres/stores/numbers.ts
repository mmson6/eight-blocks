import {
  ChangedMeanwhile,
  type CostKind,
  cents,
  type FileMemory,
  type FileOrder,
  firstOfMonth,
  localTime,
  NotFound,
  type Numbers,
  type PlainDate,
  Refused,
  type SalesPlace,
  type Sheet,
  type Who,
} from "@eightblocks/core";
import { type Insertable, sql, type Updateable } from "kysely";
import type { Scoped } from "../actor";
import { itBegins } from "../roast-plan";
import { asSystem } from "../roles";
import type { DB } from "../schema";
import { customersOf } from "./connections";
import { readDesk, readNumbersShop, readPeople, readReaders, receiptOf } from "./numbers-desk";
import { readFacts } from "./numbers-facts";
import { mustWorkAt } from "./shops";
import { cutOutTyped } from "./typed-days";

function* inParts<T>(list: readonly T[], size: number): Generator<readonly T[]> {
  for (let i = 0; i < list.length; i += size) yield list.slice(i, i + size);
}

/**
 * The owner's numbers. Every row is read and written as the person who asks. There is no `asSystem` around any of
 * these tables: the role of our own code has no right on them (docs/NUMBERS.md, part 5).
 */
export function numberStore(trx: Scoped, who: Who, now: () => Date): Numbers {
  const one = (result: { numUpdatedRows?: bigint; numDeletedRows?: bigint }, what: string) => {
    if ((result.numUpdatedRows ?? result.numDeletedRows ?? 0n) === 0n) throw new NotFound(what);
  };
  /** A row with an id is changed, one without is new. */
  async function save<
    T extends
      | "supplier"
      | "green_lot"
      | "green_purchase"
      | "regular_cost"
      | "expense"
      | "wholesale_customer"
      | "plan_event"
      | "timeline_note",
  >(
    table: T,
    shopId: string,
    id: string | null,
    set: Updateable<DB[T]>,
    first: Partial<Insertable<DB[T]>>,
  ): Promise<string> {
    await mustWorkAt(trx, who, shopId, "manager");
    // All of them have these two columns, so one of them may stand for the others.
    const same = table as "supplier";
    if (id) {
      const done = await trx
        .updateTable(same)
        .set(set as never)
        .where("id", "=", id)
        .where("roastery_id", "=", shopId)
        .executeTakeFirst();
      one(done, table);
      return id;
    }
    const row = await trx
      .insertInto(same)
      .values({ roastery_id: shopId, ...set, ...first } as never)
      .returning("id")
      .executeTakeFirstOrThrow();
    return row.id;
  }
  async function forget(
    table:
      | "green_purchase"
      | "regular_cost"
      | "expense"
      | "wholesale_customer"
      | "plan_event"
      | "timeline_note",
    shopId: string,
    id: string,
  ): Promise<void> {
    await mustWorkAt(trx, who, shopId, "manager");
    one(
      await trx.deleteFrom(table).where("id", "=", id).where("roastery_id", "=", shopId).executeTakeFirst(),
      table,
    );
  }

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
               extract(hour from o.sold_at at time zone ${timeZone})::int as hour, sum(greatest(l.quantity, 0))::int as bags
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
        tax: number;
      }>`
        select month, filed_by, sum(coffee)::int as coffee, sum(tax)::int as tax from (
          select to_char(a.ordered_on, 'YYYY-MM') as month, a.tax_filed_by as filed_by, a.subtotal_cents as coffee, a.tax_cents as tax
          from app_order_amounts(${shopId}, ${from}, ${until}, 'paid') a
          union all
          select to_char(f.on_day, 'YYYY-MM'), f.tax_filed_by, -f.coffee_cents, -f.tax_cents
          from app_order_refunds(${shopId}, ${from}, ${until}, 'paid') f
        ) x group by 1, 2 order by 1`.execute(trx);
      return rows.map((r) => ({
        month: r.month,
        filedBy: r.filed_by,
        coffee: cents(r.coffee),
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
          select i.roast_id, part.coffee, sum(part.grams * i.quantity)::int as grams
          from order_item i
          join orders o on o.id = i.order_id
          join product_variant v on v.id = i.product_variant_id
          cross join lateral (
            select v.product_id::text as coffee, coalesce(i.grams, v.grams, 0) as grams where i.made_of is null
            union all
            select m ->> 'productId', (m ->> 'grams')::int from jsonb_array_elements(coalesce(i.made_of, '[]')) m
          ) part
          where i.roast_id in (${sql.join(ids)}) and o.status not in ('draft', 'cancelled', 'refunded') and not o.is_test
          group by 1, 2`.execute(trx);
        const extra = await trx
          .selectFrom("roast_extra_line")
          .select(["roast_id", "product_id", "place", "grams"])
          .where("roast_id", "in", ids)
          .execute();
        const { rows: business } = await sql<{ roast_id: string; coffee: string; grams: number }>`
          select o.roast_id, l.product_id::text as coffee, sum(l.bags * l.grams)::int as grams
          from wholesale_order_line l join wholesale_order o on o.id = l.order_id
          where o.roast_id in (${sql.join(ids)}) and o.status in ('placed', 'out') and l.product_id is not null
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

    async start(shopId, at) {
      await mustWorkAt(trx, who, shopId, "manager");
      await trx
        .insertInto("numbers_setting")
        .values({ roastery_id: shopId, started_at: at, updated_at: at })
        .onConflict((c) => c.doNothing())
        .execute();
    },

    async setting(shopId, set, at) {
      await mustWorkAt(trx, who, shopId, "manager");
      const change: Updateable<DB["numbers_setting"]> = {
        updated_at: at,
        ...(set.startDone ? { start_done_at: at } : {}),
        ...(set.cashFloor === undefined ? {} : { cash_floor_cents: set.cashFloor }),
        ...(set.incomeTaxBps === undefined ? {} : { income_tax_bps: set.incomeTaxBps }),
        ...(set.salesTaxEvery === undefined ? {} : { sales_tax_every: set.salesTaxEvery }),
        ...(set.wholesaleLb === undefined ? {} : { wholesale_lb_cents: set.wholesaleLb }),
        ...(set.wholesaleBagLb === undefined ? {} : { wholesale_bag_lb: set.wholesaleBagLb }),
        ...(set.wholesaleBag === undefined ? {} : { wholesale_bag_cents: set.wholesaleBag }),
        ...(set.sellsDrinks === undefined ? {} : { sells_drinks_too: set.sellsDrinks }),
        ...(set.drinksCostBps === undefined ? {} : { drinks_cost_bps: set.drinksCostBps }),
      };
      await trx
        .insertInto("numbers_setting")
        .values({ roastery_id: shopId, started_at: at, ...change } as Insertable<DB["numbers_setting"]>)
        .onConflict((c) => c.column("roastery_id").doUpdateSet(change))
        .execute();
    },

    async rate(shopId, place, rate, at) {
      await mustWorkAt(trx, who, shopId, "manager");
      const set = {
        card_rate_bps: rate.rateBps,
        card_fixed_cents: rate.fixed,
        box_cents: rate.box,
        free_postage_cents: rate.freePostage,
        updated_at: at,
      };
      await trx
        .insertInto("place_rate")
        .values({ roastery_id: shopId, place, ...set })
        .onConflict((c) => c.columns(["roastery_id", "place"]).doUpdateSet(set))
        .execute();
    },

    async loss(shopId, coffeeId, lossBps, from, at) {
      const set = { loss_bps: lossBps, comes_from: from, updated_at: at };
      await trx
        .insertInto("coffee_loss")
        .values({ product_id: coffeeId, roastery_id: shopId, ...set })
        .onConflict((c) => c.column("product_id").doUpdateSet(set))
        .execute();
    },

    async price(shopId, lotId, centsPerLb, on, by, at) {
      await mustWorkAt(trx, who, shopId, "manager");
      const last = await trx
        .selectFrom("green_purchase")
        .select(["id", "pounds"])
        .where("green_lot_id", "=", lotId)
        .where("roastery_id", "=", shopId)
        .orderBy(sql`arrived_on desc nulls last`)
        .orderBy("created_at", "desc")
        .executeTakeFirst();
      // Typed over: a price that stood alone takes the new one. An invoice stays what it was.
      if (last && Number(last.pounds) === 0) {
        await trx
          .updateTable("green_purchase")
          .set({ cents_per_lb: centsPerLb, added_by: by })
          .where("id", "=", last.id)
          .execute();
        return;
      }
      await trx
        .insertInto("green_purchase")
        .values({
          roastery_id: shopId,
          green_lot_id: lotId,
          pounds: 0,
          cents_per_lb: centsPerLb,
          arrived_on: on,
          added_by: by,
          created_at: at,
        })
        .execute();
    },

    async packaging(shopId, sizeId, amount, at) {
      await mustWorkAt(trx, who, shopId, "manager");
      const set = { packaging_cents: amount, updated_at: at };
      await trx
        .insertInto("bag_cost")
        .values({ product_variant_id: sizeId, roastery_id: shopId, ...set })
        .onConflict((c) => c.column("product_variant_id").doUpdateSet(set))
        .execute();
    },

    async total(shopId, t, by, at) {
      await mustWorkAt(trx, who, shopId, "manager");
      await cutOutTyped(trx, shopId, t.place, t.what, t.from, t.until);
      await trx
        .insertInto("sales_total")
        .values({
          roastery_id: shopId,
          place: t.place,
          what: t.what,
          starts_on: t.from,
          ends_on: t.until,
          amount_cents: t.amount,
          typed_by: by,
          updated_at: at,
        })
        .execute();
    },
    async forgetTotals(shopId, place, what, from, until) {
      await mustWorkAt(trx, who, shopId, "manager");
      await cutOutTyped(trx, shopId, place, what, from, until);
    },

    async balance(shopId, on, amount, by) {
      await mustWorkAt(trx, who, shopId, "manager");
      const set = { amount_cents: amount, typed_by: by };
      await trx
        .insertInto("bank_balance")
        .values({ roastery_id: shopId, on_date: on, ...set })
        .onConflict((c) => c.columns(["roastery_id", "on_date"]).doUpdateSet(set))
        .execute();
    },

    async notSold(shopId, row, by, at) {
      await mustWorkAt(trx, who, shopId);
      await trx
        .insertInto("coffee_not_sold")
        .values({
          roastery_id: shopId,
          product_id: row.coffeeId,
          on_date: row.on,
          pounds: row.pounds,
          because: row.because,
          added_by: by,
          created_at: at,
        })
        .execute();
    },

    saveSupplier: (shopId, s, at) =>
      save(
        "supplier",
        shopId,
        s.id,
        { name: s.name, contact: s.contact, email: s.email, lead_days: s.leadDays, pay_when: s.payWhen },
        { created_at: at },
      ),
    saveLot: (shopId, l, at) =>
      save(
        "green_lot",
        shopId,
        l.id,
        {
          supplier_id: l.supplierId,
          name: l.name,
          lot_code: l.code,
          harvest: l.harvest,
          bag_lb: l.bagLb,
          safety_days: l.safetyDays,
          is_last: l.isLast,
          closed_on: l.closed ? localTime(at, "UTC").day : null,
        },
        { created_at: at },
      ),

    async madeOf(shopId, coffeeId, parts) {
      await mustWorkAt(trx, who, shopId, "manager");
      await trx
        .deleteFrom("coffee_made_of")
        .where("product_id", "=", coffeeId)
        .where("roastery_id", "=", shopId)
        .execute();
      if (parts.length === 0) return;
      await trx
        .insertInto("coffee_made_of")
        .values(
          parts.map((p) => ({
            product_id: coffeeId,
            green_lot_id: p.lotId,
            roastery_id: shopId,
            share_bps: p.shareBps,
          })),
        )
        .execute();
    },

    buy: (shopId, b, by, at) =>
      save(
        "green_purchase",
        shopId,
        b.id,
        {
          green_lot_id: b.lotId,
          pounds: b.pounds,
          cents_per_lb: b.centsPerLb,
          ordered_on: b.orderedOn,
          expected_on: b.expectedOn,
          arrived_on: b.arrivedOn,
          ...(b.receiptId ? { receipt_id: b.receiptId } : {}),
          // Whoever types what it cost has all of it.
          needs_price: false,
          ...(b.corrected ? { corrected_at: at, corrected_by: by } : {}),
        },
        { added_by: by, created_at: at },
      ),
    forgetPurchase: (shopId, id) => forget("green_purchase", shopId, id),

    async count(shopId, counts, by, at) {
      await mustWorkAt(trx, who, shopId);
      if (counts.length === 0) return;
      await trx
        .insertInto("green_count")
        .values(
          counts.map((c) => ({
            roastery_id: shopId,
            green_lot_id: c.lotId,
            counted_at: at,
            pounds: c.pounds,
            books_pounds: c.books,
            counted_by: by,
          })),
        )
        .execute();
    },
    async countShelf(shopId, on, counts, by) {
      await mustWorkAt(trx, who, shopId);
      for (const c of counts) {
        await trx
          .insertInto("roasted_count")
          .values({
            roastery_id: shopId,
            product_variant_id: c.sizeId,
            counted_on: on,
            bags: c.bags,
            counted_by: by,
          })
          .onConflict((x) =>
            x.columns(["product_variant_id", "counted_on"]).doUpdateSet({ bags: c.bags, counted_by: by }),
          )
          .execute();
      }
    },

    async addBatch(shopId, b, by, at) {
      await mustWorkAt(trx, who, shopId);
      // Weighed only afterwards, in one go. A file brings roasts of last year, and nobody changes those anymore.
      if (b.roastId && !b.externalId)
        await itBegins(trx, shopId, { roastId: b.roastId, coffeeId: b.coffeeId }, at);
      const row = await trx
        .insertInto("roast_batch")
        .values({
          roastery_id: shopId,
          product_id: b.coffeeId,
          roast_id: b.roastId,
          batch_number: b.number,
          roasted_at: b.at,
          green_lb: b.greenLb,
          roasted_lb: b.roastedLb,
          note: b.note,
          comes_from: b.externalId ? "file" : "typed",
          external_id: b.externalId,
          weighed_by: by,
          created_at: at,
        })
        // The same batch of the same roast, or the same line of a file.
        .onConflict((c) => c.doNothing())
        .returning("id")
        .executeTakeFirst();
      return row?.id ?? null;
    },
    async noteBatch(shopId, id, note) {
      one(
        await trx
          .updateTable("roast_batch")
          .set({ note })
          .where("id", "=", id)
          .where("roastery_id", "=", shopId)
          .executeTakeFirst(),
        "batch",
      );
    },

    async correctBatch(shopId, id, { greenLb, roastedLb, because, note }, by, at) {
      const isOther = greenLb !== undefined || roastedLb !== undefined;
      one(
        await trx
          .updateTable("roast_batch")
          .set((e) => ({
            ...(note === undefined ? {} : { note }),
            ...(because === undefined ? {} : { because, got_away: because === "got_away" }),
            ...(greenLb === undefined ? {} : { green_lb: greenLb }),
            ...(roastedLb === undefined ? {} : { roasted_lb: roastedLb }),
            ...(isOther
              ? {
                  was_green_lb: e.fn.coalesce("was_green_lb", "green_lb"),
                  was_roasted_lb: e.fn.coalesce("was_roasted_lb", "roasted_lb"),
                  corrected_at: at,
                  corrected_by: by,
                }
              : {}),
          }))
          .where("id", "=", id)
          .where("roastery_id", "=", shopId)
          .executeTakeFirst(),
        "batch",
      );
    },
    async batchIn(shopId, { roastId, coffeeId, number }) {
      const b = await trx
        .selectFrom("roast_batch")
        .select(["id", "green_lb", "roasted_lb"])
        .where("roastery_id", "=", shopId)
        .where("roast_id", "=", roastId)
        .where("product_id", "=", coffeeId)
        .where("batch_number", "=", number)
        .executeTakeFirst();
      return b ? { id: b.id, greenLb: Number(b.green_lb), roastedLb: Number(b.roasted_lb) } : null;
    },

    async greenOnItsWay(shopId) {
      const { rows } = await sql<{
        id: string;
        lot_id: string;
        name: string;
        pounds: string;
        bag_lb: string;
        ordered_on: PlainDate | null;
        expected_on: PlainDate | null;
        from_whom: string | null;
      }>`select * from app_green_on_its_way(${shopId})`.execute(trx);
      return rows.map((g) => ({
        id: g.id,
        lotId: g.lot_id,
        name: g.name,
        pounds: Number(g.pounds),
        bagLb: Number(g.bag_lb),
        orderedOn: g.ordered_on,
        expectedOn: g.expected_on,
        from: g.from_whom,
      }));
    },
    async greenIsHere(shopId, { purchaseId, lotId, name, pounds, on }, by, at) {
      await mustWorkAt(trx, who, shopId);
      const { rows } = await sql<{ purchase_id: string; lot_name: string }>`
        select * from app_green_is_here(${shopId}, ${purchaseId}::uuid, ${lotId}::uuid, ${name}, ${pounds}::numeric, ${on}::date,
                                        ${by}, ${at}::timestamptz)`.execute(trx);
      return rows[0] ? { id: rows[0].purchase_id, name: rows[0].lot_name } : null;
    },

    saveRegular: (shopId, r, at) =>
      save(
        "regular_cost",
        shopId,
        r.id,
        {
          name: r.name,
          category: r.category,
          amount_cents: r.amount,
          every: r.every,
          next_on: r.nextOn,
          starts_on: r.startsOn,
          ended_on: r.endedOn,
        },
        { created_at: at },
      ),
    forgetRegular: (shopId, id) => forget("regular_cost", shopId, id),

    async saveExpense(shopId, e, by, at) {
      const id = await save(
        "expense",
        shopId,
        e.id,
        {
          paid_on: e.paidOn,
          paid_to: e.paidTo,
          category: e.category,
          amount_cents: e.amount,
          note: e.note,
          lasts_years: e.lastsYears,
          regular_cost_id: e.regularId,
          receipt_id: e.receiptId,
        },
        { added_by: by, created_at: at },
      );
      await trx
        .insertInto("payee_memory")
        .values({ roastery_id: shopId, paid_to: e.paidTo, category: e.category })
        .onConflict((c) => c.columns(["roastery_id", "paid_to"]).doUpdateSet({ category: e.category }))
        .execute();
      return id;
    },
    forgetExpense: (shopId, id) => forget("expense", shopId, id),

    async soldUntil(shopId, day, { here, own }) {
      const { rows } = await sql<{ place: SalesPlace; cents: string }>`
        select place, cents from app_sold_until(${shopId}, ${day}::date, ${here}::timestamptz, ${own}::timestamptz)`.execute(
        trx,
      );
      const of = (place: SalesPlace) => cents(Number(rows.find((r) => r.place === place)?.cents ?? 0));
      return {
        eightblocks: of("eightblocks"),
        website: of("website"),
        counter: of("counter"),
        wholesale: of("wholesale"),
      };
    },

    async payees(shopId) {
      const rows = await trx
        .selectFrom("payee_memory")
        .select(["paid_to", "category"])
        .where("roastery_id", "=", shopId)
        .execute();
      return new Map(rows.map((r) => [r.paid_to.toLowerCase(), r.category as CostKind]));
    },

    async addReceipt(shopId, r, at) {
      // An invoice that was forwarded comes in through the job, everything else through a person of the shop.
      if (who.kind !== "numbers") await mustWorkAt(trx, who, shopId, "manager");
      const id = crypto.randomUUID();
      await trx
        .insertInto("receipt")
        .values({
          id,
          roastery_id: shopId,
          file_key: r.fileKey,
          came_by: r.cameBy,
          from_whom: r.from,
          was_read: JSON.stringify(r.words),
          keep_until: r.keepUntil,
          created_at: at,
        })
        .execute();
      return id;
    },
    async papersSince(shopId, since) {
      const row = await trx
        .selectFrom("receipt")
        .select((e) => e.fn.countAll<string>().as("count"))
        .where("roastery_id", "=", shopId)
        .where("came_by", "=", "email")
        .where("created_at", ">", since)
        .executeTakeFirstOrThrow();
      return Number(row.count);
    },
    async receipt(shopId, id) {
      const row = await trx
        .selectFrom("receipt")
        .selectAll()
        .where("id", "=", id)
        .where("roastery_id", "=", shopId)
        .executeTakeFirst();
      if (!row) throw new NotFound("receipt");
      const zone = await trx
        .selectFrom("roastery")
        .select("timezone")
        .where("id", "=", shopId)
        .executeTakeFirstOrThrow();
      return { ...receiptOf(row, zone.timezone), status: row.status };
    },
    async useReceipt(shopId, id, as) {
      await mustWorkAt(trx, who, shopId, "manager");
      one(
        await trx
          .updateTable("receipt")
          .set({ status: as })
          .where("id", "=", id)
          .where("roastery_id", "=", shopId)
          .executeTakeFirst(),
        "receipt",
      );
    },

    saveBuyer: (shopId, b, at) =>
      save(
        "wholesale_customer",
        shopId,
        b.id,
        {
          name: b.name,
          email: b.email,
          sells_it_on: b.sellsItOn,
          resale_certificate: b.certificate,
          certificate_from: b.certificateFrom,
          ...(b.fileKey ? { certificate_key: b.fileKey } : {}),
        },
        { created_at: at },
      ),
    forgetBuyer: (shopId, id) => forget("wholesale_customer", shopId, id),
    async buyerPaper(shopId, id) {
      const row = await trx
        .selectFrom("wholesale_customer")
        .select("certificate_key")
        .where("id", "=", id)
        .where("roastery_id", "=", shopId)
        .executeTakeFirst();
      if (!row) throw new NotFound("buyer");
      return row.certificate_key;
    },
    async bought(shopId, buyerId, period, amount, by) {
      await mustWorkAt(trx, who, shopId, "manager");
      const set = { amount_cents: amount, typed_by: by };
      await trx
        .insertInto("wholesale_taxed")
        .values({ wholesale_customer_id: buyerId, roastery_id: shopId, period_start: period, ...set })
        .onConflict((c) => c.columns(["wholesale_customer_id", "period_start"]).doUpdateSet(set))
        .execute();
    },
    async file(shopId, f) {
      await mustWorkAt(trx, who, shopId, "manager");
      const set = {
        period_end: f.until,
        due_on: f.dueOn,
        sheet: JSON.stringify(f.sheet),
        filed_on: f.filedOn,
        paid_cents: f.paid,
        confirmation: f.confirmation,
      };
      await trx
        .insertInto("tax_filing")
        .values({ roastery_id: shopId, period_start: f.from, ...set })
        .onConflict((c) => c.columns(["roastery_id", "period_start"]).doUpdateSet(set))
        .execute();
    },
    async aside(shopId, a, by, at) {
      await mustWorkAt(trx, who, shopId, "manager");
      await trx
        .insertInto("tax_aside")
        .values({
          roastery_id: shopId,
          kind: a.kind,
          on_date: a.on,
          amount_cents: a.amount,
          for_due_date: a.forDue,
          added_by: by,
          created_at: at,
        })
        .execute();
    },
    async year(shopId, year, set) {
      await mustWorkAt(trx, who, shopId, "manager");
      const change = {
        ...(set.miles === undefined ? {} : { miles: set.miles }),
        ...(set.homeOffice === undefined ? {} : { home_office_sqft: set.homeOffice }),
      };
      if (Object.keys(change).length === 0) return;
      await trx
        .insertInto("tax_year")
        .values({ roastery_id: shopId, year, ...change })
        .onConflict((c) => c.columns(["roastery_id", "year"]).doUpdateSet(change))
        .execute();
    },

    saveEvent: (shopId, e, by, at) =>
      save(
        "plan_event",
        shopId,
        e.id,
        {
          name: e.name,
          starts_on: e.from,
          ends_on: e.until,
          again: e.again,
          extra_bags: e.extraBags,
          product_id: e.coffeeId,
        },
        { added_by: by, created_at: at },
      ),
    forgetEvent: (shopId, id) => forget("plan_event", shopId, id),
    saveNote: (shopId, n, by, at) =>
      save(
        "timeline_note",
        shopId,
        n.id,
        { on_date: n.on, about: n.about, body: n.body, every_year: n.everyYear },
        { added_by: by, created_at: at },
      ),
    forgetNote: (shopId, id) => forget("timeline_note", shopId, id),

    async setGoal(shopId, goal, at) {
      await mustWorkAt(trx, who, shopId, "manager");
      await trx
        .updateTable("goal")
        .set({ ended_at: at })
        .where("roastery_id", "=", shopId)
        .where("ended_at", "is", null)
        .execute();
      if (!goal) return;
      await trx
        .insertInto("goal")
        .values({ roastery_id: shopId, amount_cents: goal.amount, by_date: goal.by, created_at: at })
        .execute();
    },
    async monthNote(shopId, month, note, at) {
      await mustWorkAt(trx, who, shopId, "manager");
      const set = { went_well: note.wentWell, to_change: note.toChange, updated_at: at };
      await trx
        .insertInto("month_note")
        .values({ roastery_id: shopId, month: firstOfMonth(month), ...set })
        .onConflict((c) => c.columns(["roastery_id", "month"]).doUpdateSet(set))
        .execute();
    },

    async answerStep(shopId, step, answer, at) {
      await mustWorkAt(trx, who, shopId, "manager");
      const set = {
        answer: answer?.as ?? null,
        answered_at: answer ? at : null,
        show_again_on: answer?.showAgainOn ?? null,
      };
      await trx
        .insertInto("review_step")
        .values({
          roastery_id: shopId,
          week_start: step.week,
          kind: step.kind,
          about: step.about,
          due_on: step.due,
          detail: "{}",
          ...set,
        })
        .onConflict((c) => c.columns(["roastery_id", "week_start", "kind", "about"]).doUpdateSet(set))
        .execute();
      // The same thing may have been answered in a week before. Taking it back takes that back, too.
      if (!answer) {
        await trx
          .updateTable("review_step")
          .set(set)
          .where("roastery_id", "=", shopId)
          .where("kind", "=", step.kind)
          .where("about", "=", step.about)
          .where("answer", "is not", null)
          .execute();
      }
    },

    async openedReview(shopId, week, at) {
      await trx
        .updateTable("weekly_review")
        .set({ opened_at: at })
        .where("roastery_id", "=", shopId)
        .where("week_start", "=", week)
        .where("opened_at", "is", null)
        .execute();
    },

    async keepFile(shopId, f, by, at) {
      await mustWorkAt(trx, who, shopId, "manager");
      const row = await trx
        .insertInto("business_file")
        .values({
          roastery_id: shopId,
          kind: f.kind,
          place: f.place,
          source: f.source,
          name: f.name,
          sheet: JSON.stringify(f.sheet),
          sent_by: by,
          sent_at: at,
        })
        .returning("id")
        .executeTakeFirstOrThrow();
      return row.id;
    },
    async openFile(shopId, id) {
      const row = await trx
        .selectFrom("business_file as f")
        .innerJoin("roastery as r", "r.id", "f.roastery_id")
        .select([
          "f.id",
          "f.kind",
          "f.place",
          "f.source",
          "f.name",
          "f.sheet",
          "f.sent_at",
          "f.brought",
          "f.connection_id",
          "r.timezone",
        ])
        .where("f.id", "=", id)
        .where("f.roastery_id", "=", shopId)
        .executeTakeFirst();
      if (!row) throw new NotFound("file");
      const pulled =
        row.connection_id && row.sheet
          ? { connectionId: row.connection_id, orders: (row.sheet as { orders?: FileOrder[] }).orders ?? [] }
          : null;
      return {
        id: row.id,
        kind: row.kind,
        place: row.place,
        source: row.source,
        name: row.name,
        on: localTime(row.sent_at, row.timezone).day,
        sheet: pulled ? { columns: [], rows: [] } : (row.sheet as unknown as Sheet | null),
        brought: row.brought,
        pulled,
      };
    },
    async dropFile(shopId, id) {
      await mustWorkAt(trx, who, shopId, "manager");
      await trx
        .deleteFrom("business_file")
        .where("id", "=", id)
        .where("roastery_id", "=", shopId)
        .where("done_at", "is", null)
        .execute();
    },
    async fileMemory(shopId, kind, source) {
      const row = await trx
        .selectFrom("import_memory")
        .select(["columns", "names"])
        .where("roastery_id", "=", shopId)
        .where("kind", "=", kind)
        .where("source", "=", source)
        .executeTakeFirst();
      return {
        columns: (row?.columns ?? {}) as FileMemory["columns"],
        names: (row?.names ?? {}) as unknown as FileMemory["names"],
      };
    },
    async rememberFile(shopId, kind, source, memory, at) {
      await mustWorkAt(trx, who, shopId, "manager");
      const set = {
        columns: JSON.stringify(memory.columns),
        names: JSON.stringify(memory.names),
        updated_at: at,
      };
      await trx
        .insertInto("import_memory")
        .values({ roastery_id: shopId, kind, source, ...set })
        .onConflict((c) => c.columns(["roastery_id", "kind", "source"]).doUpdateSet(set))
        .execute();
    },
    async hereAlready(shopId, of, ids) {
      const here = new Set<string>();
      for (let i = 0; i < ids.length; i += 5000) {
        const some = ids.slice(i, i + 5000);
        const rows =
          of === "batches"
            ? await trx
                .selectFrom("roast_batch")
                .select("external_id")
                .where("roastery_id", "=", shopId)
                .where("external_id", "in", some)
                .execute()
            : await trx
                .selectFrom("imported_order")
                .select("external_id")
                .where("roastery_id", "=", shopId)
                .where("place", "=", of.place)
                .where("external_id", "in", some)
                .execute();
        for (const r of rows) if (r.external_id) here.add(r.external_id);
      }
      return here;
    },
    async bringOrders(shopId, fileId, place, orders, at) {
      await mustWorkAt(trx, who, shopId, "manager");
      const people = await customersOf(trx, shopId, orders, at);
      let brought = 0;
      for (const some of inParts(orders, 1000)) {
        const rows = await trx
          .insertInto("imported_order")
          .values(
            some.map((o) => ({
              roastery_id: shopId,
              place,
              external_id: o.id,
              sold_at: o.at,
              amount_cents: o.cents,
              own_customer_id: o.person ? (people.get(o.person.email) ?? null) : null,
              mailed: o.mailed,
              free_postage: o.freePostage,
              business_file_id: fileId,
              created_at: at,
            })),
          )
          // Sending the same file twice never counts twice.
          .onConflict((c) => c.columns(["roastery_id", "place", "external_id"]).doNothing())
          .returning(["id", "external_id"])
          .execute();
        brought += rows.length;
        const ids = new Map(rows.map((r) => [r.external_id, r.id]));
        const lines = some.flatMap((o) => {
          const id = ids.get(o.id);
          return id
            ? o.lines.map((l) => ({
                imported_order_id: id,
                roastery_id: shopId,
                product_id: l.coffeeId,
                name: l.name.slice(0, 300),
                what: l.what,
                grams: l.grams,
                quantity: l.quantity,
                amount_cents: l.cents,
              }))
            : [];
        });
        for (const part of inParts(lines, 2000)) {
          await trx.insertInto("imported_order_line").values(part).execute();
        }
      }
      return brought;
    },
    async finishFile(shopId, id, o, at) {
      await mustWorkAt(trx, who, shopId, "manager");
      const row = await trx
        .updateTable("business_file")
        .set({ sheet: null, brought: o.brought, covers_from: o.from, covers_until: o.until, done_at: at })
        .where("id", "=", id)
        .where("roastery_id", "=", shopId)
        .where("done_at", "is", null)
        .returning(["kind", "place"])
        .executeTakeFirst();
      if (!row) throw new ChangedMeanwhile("file");
      if (row.kind !== "sales" || !row.place || !o.from || !o.until) return;
      // One day has one number. The file knows more than what was typed, but only about what is in it.
      for (const what of o.about) await cutOutTyped(trx, shopId, row.place, what, o.from, o.until);
    },

    async started() {
      const { rows } = await sql<{
        id: string;
        timezone: string;
        reviewed: PlainDate | null;
        changed_at: Date | null;
      }>`
        select r.id, r.timezone, (select max(w.week_start) from weekly_review w where w.roastery_id = r.id) as reviewed,
               greatest((select max(t.updated_at) from sales_total t where t.roastery_id = r.id),
                        (select max(f.done_at) from business_file f where f.roastery_id = r.id)) as changed_at
        from numbers_setting s join roastery r on r.id = s.roastery_id
        where r.status <> 'offboarded'
        order by r.id`.execute(trx);
      return rows.map((r) => ({
        id: r.id,
        timeZone: r.timezone,
        reviewed: r.reviewed,
        changedAt: r.changed_at,
      }));
    },
    async snapshot(shopId, week) {
      const row = await trx
        .selectFrom("weekly_review")
        .select(["edition", "prepared_at", "numbers"])
        .where("roastery_id", "=", shopId)
        .where("week_start", "=", week)
        .orderBy("edition", "desc")
        .executeTakeFirst();
      return row ? { edition: row.edition, preparedAt: row.prepared_at, numbers: row.numbers } : null;
    },
    async saveSnapshot(shopId, r, at) {
      await trx
        .insertInto("weekly_review")
        .values({
          roastery_id: shopId,
          week_start: r.week,
          edition: r.edition,
          numbers: JSON.stringify(r.numbers),
          missing: [...r.missing],
          prepared_at: at,
        })
        .onConflict((c) => c.doNothing())
        .execute();
    },
    async tell(kind, shopId, about, at) {
      await trx
        .insertInto("outbox")
        .values({ kind, payload: JSON.stringify({ roastery_id: shopId, ...about }), available_at: at })
        .execute();
    },
    async tidyFiles(before) {
      const done = await trx
        .deleteFrom("business_file")
        .where("done_at", "is", null)
        // What a connected store has handed in comes only once. It waits as long as it has to.
        .where("connection_id", "is", null)
        .where("sent_at", "<", before)
        .executeTakeFirst();
      return Number(done.numDeletedRows);
    },
    async tidyPapers(today, at) {
      const { rows } = await sql<{ gone: number }>`
        select forget_old_papers(${today}::date, ${at}::timestamptz) as gone`.execute(trx);
      return rows[0]?.gone ?? 0;
    },

    async ownCustomers(shopId, timeZone) {
      await mustWorkAt(trx, who, shopId, "manager");
      const { rows } = await sql<{
        name: string | null;
        email: string;
        may_write: boolean;
        first_on: PlainDate | null;
        last_on: PlainDate | null;
        orders: number;
        cents: number;
      }>`
        select c.name, c.email::text, c.may_write, min((o.sold_at at time zone ${timeZone})::date) as first_on,
               max((o.sold_at at time zone ${timeZone})::date) as last_on,
               count(o.id) filter (where o.amount_cents > 0)::int as orders, coalesce(sum(o.amount_cents), 0)::int as cents
        from own_customer c left join imported_order o on o.own_customer_id = c.id
        where c.roastery_id = ${shopId}
        group by c.id order by max(o.sold_at) desc nulls last, c.email`.execute(trx);
      return rows.map((r) => ({
        name: r.name,
        email: r.email,
        mayWrite: r.may_write,
        firstOn: r.first_on,
        lastOn: r.last_on,
        orders: r.orders,
        cents: cents(r.cents),
      }));
    },
    async sellsHere(shopId, timeZone) {
      await mustWorkAt(trx, who, shopId, "numbers");
      return asSystem(trx, async () => {
        const { rows: orders } = await sql<{
          number: string;
          ordered_on: PlainDate;
          out_on: PlainDate | null;
          get: "pickup" | "shipping";
          status: string;
          coffee: string | null;
          price: number;
          commission: number;
          card_fee: number;
          tax: number;
          paid_on: PlainDate | null;
        }>`
          select o.number, (o.placed_at at time zone ${timeZone})::date as ordered_on,
                 (t.released_at at time zone ${timeZone})::date as out_on, o.fulfillment as get, o.status,
                 (select string_agg(i.name_snapshot || ', ' || i.size_snapshot
                                    || case when i.quantity + i.left_out_bags > 1 then ' × ' || i.quantity + i.left_out_bags else '' end,
                                    '; ' order by i.id)
                    from order_item i where i.order_id = o.id) as coffee,
                 o.subtotal_cents as price, o.fee_cents as commission, coalesce(t.card_fee_cents, 0) as card_fee,
                 o.tax_cents as tax, p.arrives_on as paid_on
          from orders o
          left join order_transfer t on t.order_id = o.id
          left join payout p on p.id = t.payout_id and p.status in ('sent', 'paid')
          where o.roastery_id = ${shopId} and not o.is_test and o.placed_at is not null
          order by o.placed_at, o.number`.execute(trx);
        const { rows: payouts } = await sql<{
          kind: "sales" | "sales_tax";
          from: PlainDate;
          until: PlainDate;
          amount: number;
          arrives_on: PlainDate;
          status: "planned" | "sent" | "paid" | "failed";
        }>`
          select p.kind, p.period_start as "from", p.period_end as "until", p.amount_cents as amount, p.arrives_on, p.status
          from payout p join roastery r on r.id = p.roastery_id
          where r.id = ${shopId} and (p.stripe_account_id is null or p.stripe_account_id = r.stripe_account_id)
          order by p.period_start, p.kind, p.created_at`.execute(trx);
        const { rows: coffees } = await sql<{
          name: string;
          size: string;
          price: number;
          on_sale: boolean;
          notes: string[];
          origin: string | null;
          producer: string | null;
          process: string | null;
          variety: string | null;
        }>`
          select c.name, v.size_label as size, v.price_cents as price,
                 (c.status = 'published' and c.sale_state <> 'season_over' and v.available) as on_sale,
                 c.tasting_notes as notes, c.origin, c.producer, c.process, c.variety
          from product c join product_variant v on v.product_id = c.id
          where c.roastery_id = ${shopId}
          order by c.sort_order, c.name, v.sort_order`.execute(trx);
        return {
          orders: orders.map((o) => ({
            number: o.number,
            orderedOn: o.ordered_on,
            outOn: o.out_on,
            get: o.get,
            status: o.status,
            coffee: o.coffee ?? "",
            price: cents(o.price),
            commission: cents(o.commission),
            cardFee: cents(o.card_fee),
            tax: cents(o.tax),
            paidOn: o.paid_on,
          })),
          payouts: payouts.map((p) => ({
            kind: p.kind,
            from: p.from,
            until: p.until,
            amount: cents(p.amount),
            arrivesOn: p.arrives_on,
            status: p.status,
          })),
          coffees: coffees.map((c) => ({
            name: c.name,
            size: c.size,
            price: cents(c.price),
            isOnSale: c.on_sale,
            notes: c.notes,
            origin: c.origin,
            producer: c.producer,
            process: c.process,
            variety: c.variety,
          })),
        };
      });
    },
    async regular(shopId, person) {
      const { rows } = await sql<{
        own_customer_id: string | null;
        user_id: string | null;
        email: string;
        name: string | null;
      }>`select * from app_regular(${shopId}, ${person})`.execute(trx);
      const [r] = rows;
      return r ? { ownCustomerId: r.own_customer_id, userId: r.user_id, email: r.email, name: r.name } : null;
    },
    async writeToRegular(shopId, to, m, by, at) {
      await mustWorkAt(trx, who, shopId, "manager");
      try {
        const row = await trx
          .insertInto("regular_message")
          .values({
            roastery_id: shopId,
            own_customer_id: to.ownCustomerId,
            user_id: to.ownCustomerId ? null : to.userId,
            email_hash: to.emailHash,
            body: m.body,
            with_usual_order: m.withUsual,
            sent_by: by,
            sent_at: at,
          })
          .returning("id")
          .executeTakeFirstOrThrow();
        return row.id;
      } catch (error) {
        const said = error instanceof Error ? error.message : "";
        if (said.includes("said stop"))
          throw new Refused("not_yours", { why: "said_stop" }, { cause: error });
        if (said.includes("90 days"))
          throw new Refused("too_often", { why: "ninety_days" }, { cause: error });
        if (said.includes("never allowed"))
          throw new Refused("not_yours", { why: "never_asked" }, { cause: error });
        throw error;
      }
    },

    async letIn(shopId) {
      const row = await trx
        .selectFrom("support_access")
        .select("until_at")
        .where("roastery_id", "=", shopId)
        .where("revoked_at", "is", null)
        .where("until_at", ">", now())
        .orderBy("until_at", "desc")
        .executeTakeFirst();
      return row ? { until: row.until_at } : null;
    },
    async allow(shopId, by, until) {
      await mustWorkAt(trx, who, shopId, "owner");
      await trx
        .insertInto("support_access")
        .values({ roastery_id: shopId, granted_by: by, granted_at: now(), until_at: until })
        .execute();
    },
    async shutOut(shopId, at) {
      await mustWorkAt(trx, who, shopId, "owner");
      await trx
        .updateTable("support_access")
        .set({ revoked_at: at })
        .where("roastery_id", "=", shopId)
        .where("revoked_at", "is", null)
        .execute();
    },
    async wants(shopId) {
      const rows = await trx
        .selectFrom("feature_interest")
        .select("feature")
        .where("roastery_id", "=", shopId)
        .execute();
      return rows.map((r) => r.feature);
    },
    async calendar(shopId, userId, tokenHash, at) {
      await mustWorkAt(trx, who, shopId, "numbers");
      await trx
        .updateTable("calendar_feed")
        .set({ revoked_at: at })
        .where("roastery_id", "=", shopId)
        .where("user_id", "=", userId)
        .where("revoked_at", "is", null)
        .execute();
      await trx
        .insertInto("calendar_feed")
        .values({ roastery_id: shopId, user_id: userId, token_hash: tokenHash, created_at: at })
        .execute();
    },
    async calendarOf(tokenHash) {
      const { rows } = await sql<{ roastery_id: string; user_id: string }>`
        select * from calendar_of(${tokenHash})`.execute(trx);
      return rows[0] ? { shopId: rows[0].roastery_id, userId: rows[0].user_id } : null;
    },
  };
}
