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
 * included. Orders that were paid back later count, as they do on the form. So do bills of businesses that were paid here
 * (docs/WHOLESALE.md), each roaster with its own part.
 */
export async function customersPaid(
  trx: Scoped,
  which: RawBuilder<unknown>,
  { from, until }: { readonly from: Date; readonly until: Date },
): Promise<PaidInAMonth[]> {
  const { rows } = await sql<PaidInAMonth>`
    with paid as (
      select o.roastery_id, o.placed_at as at, o.total_cents as gross, o.tax_cents as tax
      from orders o
      where not o.is_test and o.status <> 'draft' and o.replaces_order_id is null
        and o.placed_at >= ${from} and o.placed_at < ${until}
      union all
      select p.roastery_id, b.paid_at, p.coffee_cents + p.tax_cents, p.tax_cents
      from wholesale_bill_part p join wholesale_bill b on b.id = p.bill_id
      where b.status = 'paid' and b.paid_at >= ${from} and b.paid_at < ${until}
    )
    select r.id as "shopId", coalesce(l.region, '') as region, to_char(o.at at time zone r.timezone, 'YYYY-MM') as month,
           sum(o.gross)::int as gross, sum(o.tax)::int as tax, count(*)::int as payments
    from paid o
    join roastery r on r.id = o.roastery_id
    left join listing l on l.roastery_id = r.id
    where ${which}
    group by 1, 2, 3`.execute(trx);
  return rows;
}
