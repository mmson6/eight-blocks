import { SYSTEM } from "@eightblocks/core";
import { sql } from "kysely";
import { withLook } from "./actor";
import type { Database } from "./database";
import { asSystem } from "./roles";

export interface Sum {
  readonly what: string;
  readonly value: string;
}

/**
 * Ten numbers of a database, to put two of them side by side: the live one and one from before a mistake (docs/DEPLOY.md, part 8).
 * It only looks. No number of an owner's business is among them: those are closed to us.
 */
export async function tenSums(database: Database): Promise<readonly Sum[]> {
  const { rows } = await withLook(database, SYSTEM, (trx) =>
    asSystem(trx, () =>
      sql<Sum>`
        select 'People with an account' as what, (select count(*) from auth_user)::text as value
        union all select 'Pages about roasteries', (select count(*) from listing)::text
        union all select 'Roasteries with a page of their own', (select count(*) from roastery)::text
        union all select 'Orders that were paid', (select count(*) from orders where status <> 'draft' and not is_test)::text
        union all select 'What customers paid, in cents',
          (select coalesce(sum(total_cents), 0) from checkout where status = 'paid')::text
        union all select 'What went back to them, in cents',
          (select coalesce(sum(amount_cents), 0) from refund where status in ('sent', 'arrived'))::text
        union all select 'All lines of our books together, has to be 0',
          (select coalesce(sum(amount_cents), 0) from posting)::text
        union all select 'What went to the roasteries, in cents',
          (select coalesce(sum(amount_cents), 0) from payout where status in ('sent', 'paid'))::text
        union all select 'Points that people have', (select coalesce(sum(delta), 0) from points_ledger)::text
        union all select 'Emails that went out', (select count(*) from message_sent)::text`.execute(trx),
    ),
  );
  return rows;
}
