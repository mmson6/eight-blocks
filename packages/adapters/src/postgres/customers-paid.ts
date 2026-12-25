import { type RawBuilder, sql } from "kysely";
import type { Scoped } from "./actor";

export interface PaidInAMonth {
  readonly shopId: string;
  readonly region: string;
  /** "2027-04", at the shop. */
  readonly month: string;
  readonly gross: number;
  readonly tax: number;
  readonly payments: number;
}

/**
 * What customers paid a shop before any fee, by the month in which they paid: the number on a 1099-K, with our discounts
 * included. Orders that were paid back later count, as they do on the form.
 */
export async function customersPaid(
  trx: Scoped,
  which: RawBuilder<unknown>,
  { from, until }: { readonly from: Date; readonly until: Date },
): Promise<PaidInAMonth[]> {
  const { rows } = await sql<PaidInAMonth>`
    select r.id as "shopId", coalesce(l.region, '') as region,
           to_char(o.placed_at at time zone r.timezone, 'YYYY-MM') as month,
           sum(o.total_cents)::int as gross, sum(o.tax_cents)::int as tax, count(*)::int as payments
    from orders o
    join roastery r on r.id = o.roastery_id
    left join listing l on l.roastery_id = r.id
    where ${which} and not o.is_test and o.status <> 'draft' and o.replaces_order_id is null
      and o.placed_at >= ${from} and o.placed_at < ${until}
    group by 1, 2, 3`.execute(trx);
  return rows;
}
