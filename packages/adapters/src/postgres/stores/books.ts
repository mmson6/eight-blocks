import {
  ACCOUNTS_OF_A_SHOP,
  type Account,
  type Books,
  cents,
  type EntryKind,
  type Outbox,
} from "@eightblocks/core";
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
    const find = () =>
      trx
        .selectFrom("account")
        .select("id")
        .where("code", "=", code)
        .where("roastery_id", "=", roasteryId)
        .executeTakeFirst();
    const there = await find();
    if (there) return there.id;
    // The first entry of a shop opens its own page in the books. Its first two customers can pay in the same second, so this looks
    // again in a query of its own: one query sees only what was there when it began.
    await sql`
      insert into account (code, name, kind, roastery_id)
      select a.code, a.name, a.kind, ${roasteryId}::uuid from account a where a.code = ${code} and a.roastery_id is null
      on conflict do nothing`.execute(trx);
    const made = await find();
    if (!made) throw new Error(`No account "${code}" for roastery ${roasteryId}`);
    return made.id;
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

    entries: ({ ref, orderId, kinds }) =>
      asSystem(trx, async () => {
        if (!ref && !orderId) throw new Error("Entries of what?");
        const { rows } = await sql<{ kind: EntryKind; lines: { account: Account; amount: number }[] }>`
          select j.kind, json_agg(json_build_object('account', a.code, 'amount', p.amount_cents) order by p.id) as lines
          from journal_entry j join posting p on p.journal_entry_id = j.id join account a on a.id = p.account_id
          where j.kind = any (${[...kinds]})
            and (${ref ?? null}::text is null or j.ref = ${ref ?? null})
            and (${orderId ?? null}::uuid is null or j.order_id = ${orderId ?? null}::uuid)
          group by j.id order by j.occurred_at, j.id`.execute(trx);
        return rows.map((r) => ({
          kind: r.kind,
          lines: r.lines.map((l) => ({ account: l.account, amount: cents(l.amount) })),
        }));
      }),

    balance: (account) =>
      asSystem(trx, async () => {
        const { rows } = await sql<{ cents: number }>`
          select coalesce(sum(p.amount_cents), 0)::int as cents
          from posting p join account a on a.id = p.account_id where a.code = ${account}`.execute(trx);
        return rows[0]?.cents ?? 0;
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
