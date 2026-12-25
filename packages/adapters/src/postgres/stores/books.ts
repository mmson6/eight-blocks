import { ACCOUNTS_OF_A_SHOP, type Account, type Books, type Outbox } from "@hereabouts/core";
import { sql } from "kysely";
import type { Scoped } from "../actor";
import { asSystem } from "../roles";

export function bookStore(trx: Scoped): Books {
  async function accountId(code: Account, roasteryId: string | undefined): Promise<string> {
    if (!ACCOUNTS_OF_A_SHOP.includes(code)) {
      const row = await trx
        .selectFrom("account")
        .select("id")
        .where("code", "=", code)
        .where("roastery_id", "is", null)
        .executeTakeFirstOrThrow();
      return row.id;
    }
    if (!roasteryId) throw new Error(`"${code}" belongs to a roastery`);
    // The first entry of a shop opens its own page in the books.
    const { rows } = await sql<{ id: string }>`
      with made as (
        insert into account (code, name, kind, roastery_id)
        select a.code, a.name, a.kind, ${roasteryId}::uuid from account a where a.code = ${code} and a.roastery_id is null
        on conflict do nothing returning id)
      select id from made
      union all
      select id from account where code = ${code} and roastery_id = ${roasteryId}::uuid
      limit 1`.execute(trx);
    const id = rows[0]?.id;
    if (!id) throw new Error(`No account "${code}" for roastery ${roasteryId}`);
    return id;
  }

  return {
    write: (entry, about) =>
      asSystem(trx, async () => {
        if (entry.lines.length === 0) return;
        if (!about.ref && entry.lines.some((l) => l.account === "stripe_clearing")) {
          throw new Error(
            `"${entry.kind}" moves money at the payment company and does not say what it is about`,
          );
        }
        const { id } = await trx
          .insertInto("journal_entry")
          .values({
            kind: entry.kind,
            checkout_id: about.checkoutId ?? null,
            order_id: about.orderId ?? null,
            memo: about.memo ?? null,
            ref: about.ref ?? null,
            occurred_at: about.at,
          })
          .returning("id")
          .executeTakeFirstOrThrow();
        const lines = [];
        for (const line of entry.lines) {
          lines.push({
            journal_entry_id: id,
            account_id: await accountId(line.account, about.roasteryId),
            amount_cents: line.amount,
            payout_id: ACCOUNTS_OF_A_SHOP.includes(line.account) ? (about.payoutId ?? null) : null,
          });
        }
        await trx.insertInto("posting").values(lines).execute();
      }),
  };
}

export function outboxStore(trx: Scoped, now: () => Date): Outbox {
  return {
    add: (message, at) =>
      asSystem(trx, async () => {
        const { kind, ...rest } = message;
        await trx
          .insertInto("outbox")
          .values({ kind, payload: JSON.stringify(rest), available_at: at ?? now(), created_at: now() })
          .execute();
      }),
  };
}
