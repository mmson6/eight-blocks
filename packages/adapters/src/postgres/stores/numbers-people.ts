import { cents, type Numbers, type PlainDate, Refused, type Who } from "@eightblocks/core";
import { sql } from "kysely";
import type { Scoped } from "../actor";
import { asSystem } from "../roles";
import { mustWorkAt } from "./shops";

/** The customers a shop has told us about, and who may see its numbers. */
export function peopleRows(trx: Scoped, who: Who, now: () => Date) {
  return {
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
               count(o.id) filter (where o.amount_cents > 0)::int as orders, coalesce(sum(o.amount_cents), 0) as cents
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
  } satisfies Partial<Numbers>;
}
