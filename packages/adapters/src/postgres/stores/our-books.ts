import {
  type Closing,
  type Difference,
  type DisputeRecord,
  type Disputes,
  type EntryKind,
  NotFound,
  type PlainDate,
  plainDate,
  type Switches,
} from "@eightblocks/core";
import { type Selectable, sql } from "kysely";
import type { Scoped } from "../actor";
import { asSystem } from "../roles";
import type { DB } from "../schema";

export function closingStore(trx: Scoped): Closing {
  return {
    nextDay: () =>
      asSystem(trx, async () => {
        const { rows } = await sql<{ day: PlainDate | null }>`
          select coalesce(
            (select max(day) + 1 from stripe_day),
            (select min(occurred_at at time zone 'UTC')::date from journal_entry where ref is not null)) as day`.execute(
          trx,
        );
        return rows[0]?.day ?? null;
      }),

    booked: (day, refs) =>
      asSystem(trx, async () => {
        const { rows } = await sql<{ kind: EntryKind; ref: string; amount: number; on: PlainDate }>`
          select j.kind, j.ref, sum(p.amount_cents) as amount, (j.occurred_at at time zone 'UTC')::date as on
          from journal_entry j
          join posting p on p.journal_entry_id = j.id
          join account a on a.id = p.account_id and a.code = 'stripe_clearing'
          where j.ref is not null and j.ref not like 'day:%'
            and (j.ref = any (${[...refs]})
              or (j.occurred_at >= ${`${day}T00:00:00Z`} and j.occurred_at < ${`${day}T00:00:00Z`}::timestamptz + interval '1 day'))
            -- They were silent, and it goes out later. Then it stands in the list of that day.
            and not exists (select 1 from refund r where r.id::text = j.ref and r.status = 'waiting')
          group by j.id, j.kind, j.ref, j.occurred_at
          order by j.occurred_at`.execute(trx);
        return rows;
      }),

    close: (day, result, at) =>
      asSystem(trx, async () => {
        const done = await trx
          .insertInto("stripe_day")
          .values({
            day,
            lines: result.lines,
            fees_cents: result.fees,
            to_bank_cents: result.toOurBank,
            differences: JSON.stringify(result.differences),
            checked_at: at,
          })
          .onConflict((c) => c.doNothing())
          .executeTakeFirst();
        return done.numInsertedOrUpdatedRows === 1n;
      }),

    openDays: () =>
      asSystem(trx, async () => {
        const rows = await trx
          .selectFrom("stripe_day")
          .select(["day", "differences"])
          .where("settled_at", "is", null)
          .where(sql<boolean>`differences <> '[]'::jsonb`)
          .orderBy("day")
          .forNoKeyUpdate()
          .execute();
        return rows.map((r) => ({
          day: plainDate(r.day),
          differences: r.differences as unknown as Difference[],
        }));
      }),

    settle: (day, { by, note, at }) =>
      asSystem(trx, async () => {
        await trx
          .updateTable("stripe_day")
          .set({ settled_at: at, settled_by: by, note })
          .where("day", "=", day)
          .execute();
      }),
  };
}

export function switchStore(trx: Scoped): Switches {
  const row = (key: string) =>
    trx
      .selectFrom("switch")
      .select(["enabled", "changed_by", "value"])
      .where("key", "=", key)
      .executeTakeFirst();
  return {
    isOn: (key) => asSystem(trx, async () => (await row(key))?.enabled !== false),
    stoppedBy: (key) =>
      asSystem(trx, async () => {
        const found = await row(key);
        return found?.enabled === false ? found.changed_by : null;
      }),
    value: (key) => asSystem(trx, async () => (await row(key))?.value ?? null),
    set: (key, { on, by, at, value }) =>
      asSystem(trx, async () => {
        const set = {
          enabled: on,
          changed_by: by,
          changed_at: at,
          value,
        };
        await trx
          .insertInto("switch")
          .values({ key, ...set })
          .onConflict((c) => c.column("key").doUpdateSet(set))
          .execute();
      }),
  };
}

const recordOf = (d: Selectable<DB["bank_dispute"]>): DisputeRecord => ({
  id: d.id,
  stripeId: d.stripe_dispute_id,
  checkoutId: d.checkout_id,
  postageId: d.postage_payment_id,
  status: d.status,
  amount: d.amount_cents,
  moved: d.moved_cents,
  respondBy: d.respond_by,
  answeredAt: d.answered_at,
  costOn: d.cost_on,
});

export function disputeStore(trx: Scoped): Disputes {
  return {
    paymentOf: (paymentId) =>
      asSystem(trx, async () => {
        const { rows } = await sql<{ checkoutId: string; orderIds: string[]; postageId: string | null }>`
          select c.id as "checkoutId", null::uuid as "postageId",
                 array(select o.id from orders o where o.checkout_id = c.id and o.status <> 'draft'
                       and o.replaces_order_id is null order by o.part) as "orderIds"
          from checkout c where c.stripe_payment_intent_id = ${paymentId}
          union all
          select o.checkout_id, p.id, array[o.id] from postage_payment p join orders o on o.id = p.order_id
          where p.stripe_payment_intent_id = ${paymentId}
          limit 1`.execute(trx);
        return rows[0] ?? null;
      }),

    byStripeId: (stripeId) =>
      asSystem(trx, async () => {
        const row = await trx
          .selectFrom("bank_dispute")
          .selectAll()
          .where("stripe_dispute_id", "=", stripeId)
          .forNoKeyUpdate()
          .executeTakeFirst();
        return row ? recordOf(row) : null;
      }),

    get: (id) =>
      asSystem(trx, async () => {
        const row = await trx
          .selectFrom("bank_dispute")
          .selectAll()
          .where("id", "=", id)
          .forNoKeyUpdate()
          .executeTakeFirst();
        if (!row) throw new NotFound("dispute");
        return recordOf(row);
      }),

    add: ({ state, checkoutId, orderId, postageId, at }) =>
      asSystem(trx, async () => {
        const row = await trx
          .insertInto("bank_dispute")
          .values({
            checkout_id: checkoutId,
            order_id: orderId,
            postage_payment_id: postageId,
            stripe_dispute_id: state.disputeId,
            amount_cents: state.amount,
            reason: state.reason,
            respond_by: state.respondBy,
            created_at: at,
          })
          .returningAll()
          .executeTakeFirstOrThrow();
        return recordOf(row);
      }),

    now: (id, state, at) =>
      asSystem(trx, async () => {
        const over = state.status === "won" || state.status === "lost";
        await trx
          .updateTable("bank_dispute")
          .set((e) => ({
            // What we have decided stays, until the bank has spoken.
            status: over
              ? state.status
              : e
                  .case()
                  .when("status", "in", ["accepted", "won", "lost"])
                  .then(e.ref("status"))
                  .else(state.status)
                  .end(),
            moved_cents: state.moved,
            respond_by: state.respondBy,
            closed_at: over ? e.fn.coalesce("closed_at", e.val(at)) : e.ref("closed_at"),
          }))
          .where("id", "=", id)
          .execute();
      }),

    dueBefore: (moment) =>
      asSystem(trx, async () => {
        const rows = await trx
          .selectFrom("bank_dispute")
          .selectAll()
          .where("status", "=", "open")
          .where("answered_at", "is", null)
          .where("respond_by", "<=", moment)
          .orderBy("respond_by")
          .execute();
        return rows.map(recordOf);
      }),
  };
}
