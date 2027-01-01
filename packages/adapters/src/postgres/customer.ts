import { type RawBuilder, sql } from "kysely";
import type { Scoped } from "./actor";

// One row for each customer, with an account or without one (`customer` in the database).

/** The row of this account. Every account has one. */
export const customerOf = (userId: string): RawBuilder<string> =>
  sql`(select k.id from customer k where k.user_id = ${userId})`;

/** The row of this address. It is made if there is none yet. */
export const customerAt = (email: string): RawBuilder<string> => sql`customer_of(${email}::citext)`;

/** The row of somebody who has an account or only an address, if they have been here before. */
export const knownCustomer = (who: {
  readonly userId: string | null;
  readonly email: string | null;
}): RawBuilder<string | null> =>
  who.userId === null
    ? sql`(select k.id from customer k where k.email = ${who.email}::citext)`
    : customerOf(who.userId);

/** Nobody needs the address `k` of a guest who has left nothing else here. The night takes them (`guests_without_a_trace`). */
export const IS_LONELY = sql<boolean>`(k.user_id is null
  and not exists (select 1 from checkout c where c.customer_id = k.id)
  and not exists (select 1 from roastery_follow f where f.customer_id = k.id)
  and not exists (select 1 from email_follow f where f.customer_id = k.id)
  and not exists (select 1 from customer_roastery_link l where l.customer_id = k.id))`;
/** At once, for somebody who wants to be forgotten. */
export async function dropLonely(trx: Scoped, ids: readonly string[]): Promise<void> {
  if (ids.length === 0) return;
  await sql`delete from customer k where k.id = any (${[...ids]}::uuid[]) and ${IS_LONELY}`.execute(trx);
}
