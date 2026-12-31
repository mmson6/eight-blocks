import {
  addDays,
  type CompanyKind,
  daysLate,
  localTime,
  OUR_TIME_ZONE,
  type PlainDate,
  stopsOrders,
} from "@eightblocks/core";
import { sql } from "kysely";
import { withLook } from "../actor";
import { asSystem } from "../roles";
import type { OursPageDeps } from "./ours-day";

/** What stands on a bill for each roaster: what went out, less what was taken off, with the tax. */
export const ON_BILLS = sql`(
  select o.bill_id, o.roastery_id, o.coffee_cents + o.tax_cents as cents from wholesale_order o where o.bill_id is not null
  union all
  select k.bill_id, k.roastery_id, -k.coffee_cents - k.tax_cents from wholesale_credit k where k.bill_id is not null
)`;

/** Businesses that buy coffee, for us (docs/WHOLESALE.md): who has not paid our invoice, and how to reach them. */
export function makeOursBusinessPages({ database, clock }: OursPageDeps) {
  return {
    list: () =>
      withLook(database, { kind: "system" }, (trx) =>
        asSystem(trx, async () => {
          const at = clock.now();
          const today = localTime(at, OUR_TIME_ZONE).day;
          const since = addDays(today, -30);
          // What was taken off an invoice later counts on that day, as in the numbers of the shops (`app_wholesale_out`).
          const { rows: month } = await sql<{ coffee: number; fee: number; orders: number }>`
            select coalesce(sum(coffee), 0)::int as coffee, coalesce(sum(fee), 0)::int as fee, sum(orders)::int as orders
            from (select coffee_cents as coffee, fee_cents as fee, 1 as orders
                    from wholesale_order where status = 'out' and kind <> 'sample' and out_at >= ${since}::date
                  union all
                  select -coffee_cents, -fee_cents, 0 from wholesale_credit where given_at >= ${since}::date) x`.execute(
            trx,
          );
          const { rows: bills } = await sql<{
            number: string;
            company: string;
            email: string;
            phone: string | null;
            due_on: PlainDate;
            status: "due" | "on_its_way";
            timezone: string;
            came_back: boolean;
            shops: { name: string; cents: number }[];
          }>`
            select b.number, c.name as company, c.email::text as email, c.phone, b.due_on::text as due_on, b.status, m.timezone,
              -- Its money moved back once. The books name the invoice.
              exists (select 1 from journal_entry j where j.kind = 'dispute' and j.memo = b.number) as came_back,
              (select coalesce(jsonb_agg(jsonb_build_object('name', x.name, 'cents', x.cents) order by x.name), '[]')
               from (select r.name, sum(l.cents)::int as cents from ${ON_BILLS} l join roastery r on r.id = l.roastery_id
                     where l.bill_id = b.id group by r.name) x) as shops
            from wholesale_bill b join company c on c.id = b.company_id join market m on m.id = c.market_id
            where b.roastery_id is null and b.status in ('due', 'on_its_way')
            order by b.due_on, b.number`.execute(trx);
          const { rows: companies } = await sql<{
            slug: string;
            name: string;
            kind: CompanyKind;
            city: string;
            email: string;
            phone: string | null;
            since: PlainDate;
            shops: string[];
            asked: number;
            last_out: PlainDate | null;
            coffee: number;
          }>`
            select c.slug, c.name, c.kind, c.city, c.email::text as email, c.phone,
              (c.created_at at time zone m.timezone)::date::text as since,
              (select coalesce(array_agg(r.name order by r.name), '{}') from wholesale_account a
                 join roastery r on r.id = a.roastery_id where a.company_id = c.id and a.status = 'open') as shops,
              (select count(*)::int from wholesale_account a where a.company_id = c.id and a.status = 'asked') as asked,
              (select max((o.out_at at time zone m.timezone)::date)::text from wholesale_order o
                 where o.company_id = c.id and o.status = 'out') as last_out,
              ((select coalesce(sum(o.coffee_cents), 0) from wholesale_order o
                  where o.company_id = c.id and o.status = 'out' and o.out_at >= ${since}::date)
               - (select coalesce(sum(k.coffee_cents), 0) from wholesale_credit k
                  where k.company_id = c.id and k.given_at >= ${since}::date))::int as coffee
            from company c join market m on m.id = c.market_id
            order by coffee desc, lower(c.name)`.execute(trx);
          return {
            today,
            month: {
              coffeeCents: month[0]?.coffee ?? 0,
              feeCents: month[0]?.fee ?? 0,
              orders: month[0]?.orders ?? 0,
            },
            unpaid: bills.map((b) => {
              const late = daysLate({ status: b.status, dueOn: b.due_on }, localTime(at, b.timezone).day);
              return {
                number: b.number,
                company: { name: b.company, email: b.email, phone: b.phone },
                cents: b.shops.reduce((n, s) => n + s.cents, 0),
                dueOn: b.due_on,
                daysLate: late,
                status: b.status,
                stopsOrders: stopsOrders(late),
                cameBack: b.came_back,
                shops: b.shops,
              };
            }),
            businesses: companies.map((c) => ({
              id: c.slug,
              name: c.name,
              kind: c.kind,
              city: c.city,
              email: c.email,
              phone: c.phone,
              since: c.since,
              shops: c.shops,
              asked: c.asked,
              lastOutOn: c.last_out,
              coffeeCents: c.coffee,
            })),
          };
        }),
      ),
  };
}
