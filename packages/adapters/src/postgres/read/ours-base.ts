import { type Clock, OUR_TIME_ZONE, type Secrets } from "@eightblocks/core";
import { type RawBuilder, sql } from "kysely";
import { type Scoped, withLook } from "../actor";
import type { Database } from "../database";
import { asSystem } from "../roles";

// What all of our own pages (Web group 10) begin with. They are asked by one of us, so the database answers as the system.

export interface OursPageDeps {
  readonly database: Database;
  readonly clock: Clock;
  readonly secrets: Secrets;
}

export const oursBase = ({ database, clock }: Pick<OursPageDeps, "database" | "clock">) => ({
  read: <T>(work: (trx: Scoped, at: Date) => Promise<T>): Promise<T> =>
    withLook(database, { kind: "system" }, (trx) => asSystem(trx, () => work(trx, clock.now()))),
  rowsOf: async <T>(trx: Scoped, query: RawBuilder<T>): Promise<T[]> => (await query.execute(trx)).rows,
  oneOf: async <T>(trx: Scoped, query: RawBuilder<T>): Promise<T> => (await query.execute(trx)).rows[0] as T,
  /** Our day begins with the day of the first city. */
  zoneOf: async (trx: Scoped): Promise<string> =>
    (await trx.selectFrom("market").select("timezone").orderBy("created_at").limit(1).executeTakeFirst())
      ?.timezone ?? OUR_TIME_ZONE,
});

/** A paid order with its promise, and when the promise was kept: ready on the shelf, or with the mail. */
export const PROMISES = sql`(
  select o.id, o.roastery_id, o.number, o.status, o.fulfillment, o.placed_at,
         case when o.fulfillment = 'pickup' then rr.pickup_from
              else (o.leaves_on + 1)::timestamp at time zone r.timezone end as due,
         e.at as kept_at,
         exists (select 1 from refund f where f.order_id = o.id and f.reason in ('cannot_make', 'moved')) as failed
  from orders o
  join roastery r on r.id = o.roastery_id
  left join roast rr on rr.id = o.roast_id
  left join lateral (
    select min(occurred_at) as at from order_event
    where order_id = o.id and kind in ('ready', 'handed_over', 'shipped', 'delivered')
  ) e on true
  where o.status not in ('draft', 'cancelled') and not o.is_test
)`;
