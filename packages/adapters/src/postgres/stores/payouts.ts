import {
  ChangedMeanwhile,
  cents,
  type FilesEvery,
  NotFound,
  type OpenLines,
  type PayoutRecord,
  type Payouts,
  plainDate,
  type ShopToPay,
  type Who,
} from "@eightblocks/core";
import { sql } from "kysely";
import type { Scoped } from "../actor";
import { asSystem } from "../roles";
import { mustWorkAt } from "./shops";

/** Orders that are over, so nothing more happens to their money. */
const ENDED = sql`('fulfilled', 'cancelled', 'refunded')`;

/** A line of the books about an order that its customer had before this moment, or that ended before anybody had it. Or about no order. */
const isDone = (before: Date) => sql`(
  j.order_id is null
  or exists (select 1 from order_transfer t where t.order_id = j.order_id and t.released_at < ${before})
  or exists (select 1 from orders o where o.id = j.order_id and o.status in ('cancelled', 'refunded')
             and not exists (select 1 from order_transfer t where t.order_id = o.id and t.released_at >= ${before})))`;

export function payoutStore(trx: Scoped, who: Who): Payouts {
  /** The lines are locked in the order of their ids, so two workers never pay the same one. */
  async function open(account: string, shopId: string, which: ReturnType<typeof sql>): Promise<OpenLines> {
    const { rows } = await sql<{ id: string; amount: number }>`
      select p.id, p.amount_cents::int as amount
      from posting p
      join account a on a.id = p.account_id
      join journal_entry j on j.id = p.journal_entry_id
      where a.code = ${account} and a.roastery_id = ${shopId}::uuid and p.payout_id is null and ${which}
      order by p.id
      for no key update of p`.execute(trx);
    // A credit is what we owe them, and stands in the books with a minus.
    return { ids: rows.map((r) => r.id), owed: cents(0 - rows.reduce((sum, r) => sum + r.amount, 0)) };
  }

  const records = (where: ReturnType<typeof sql>) =>
    sql<{
      id: string;
      shop: string;
      kind: PayoutRecord["kind"];
      status: PayoutRecord["status"];
      amount: number;
      currency: string;
      account: string | null;
      from: string;
      until: string;
      tries: number;
      transferred: boolean;
    }>`
      select p.id, p.roastery_id as shop, p.kind, p.status, p.amount_cents as amount, m.currency,
             p.stripe_account_id as account, p.period_start::text as "from", p.period_end::text as "until", p.tries,
             p.stripe_transfer_id is not null as transferred
      from payout p
      join roastery r on r.id = p.roastery_id
      join market m on m.id = r.market_id
      where ${where}
      order by p.created_at`.execute(trx);
  const recordOf = (r: Awaited<ReturnType<typeof records>>["rows"][number]): PayoutRecord => ({
    id: r.id,
    shopId: r.shop,
    kind: r.kind,
    status: r.status,
    amount: cents(r.amount),
    currency: r.currency.trim().toLowerCase(),
    accountId: r.account ?? "",
    from: plainDate(r.from),
    until: plainDate(r.until),
    tries: r.tries,
    isTransferred: r.transferred,
  });
  async function get(id: string): Promise<PayoutRecord> {
    const { rows } = await records(sql`p.id = ${id}::uuid`);
    if (!rows[0]) throw new NotFound("payout");
    return recordOf(rows[0]);
  }

  return {
    shopsToPay: (only) =>
      asSystem(trx, async () => {
        const { rows } = await sql<{
          id: string;
          timeZone: string;
          currency: string;
          accountId: string;
          filesEvery: FilesEvery | null;
          lastOrderOn: string | null;
          openOrders: number;
          lastReleasedAt: Date | null;
          reportDays: number;
        }>`
          select r.id, r.timezone as "timeZone", m.currency, r.stripe_account_id as "accountId",
                 files_sales_tax_every(r.id) as "filesEvery", n.last_order_on::text as "lastOrderOn",
                 (select count(*)::int from orders o where o.roastery_id = r.id and not o.is_test
                    and o.status not in ('draft', 'expired') and o.status not in ${ENDED}
                    and not exists (select 1 from order_transfer t where t.order_id = o.id and t.released_at is not null)
                 ) as "openOrders",
                 (select max(t.released_at) from order_transfer t where t.roastery_id = r.id) as "lastReleasedAt",
                 m.report_days as "reportDays"
          from roastery r
          join market m on m.id = r.market_id
          left join roastery_notice n on n.roastery_id = r.id and n.withdrawn_at is null
          where r.payouts_enabled and r.stripe_account_id is not null
            and (${only ?? null}::uuid is null or r.id = ${only ?? null}::uuid)
          order by r.id`.execute(trx);
        return rows.map(
          (r): ShopToPay => ({
            id: r.id,
            timeZone: r.timeZone,
            currency: r.currency.trim().toLowerCase(),
            accountId: r.accountId,
            filesEvery: r.filesEvery,
            leaving: r.lastOrderOn
              ? {
                  lastOrderOn: plainDate(r.lastOrderOn),
                  openOrders: r.openOrders,
                  lastReleasedAt: r.lastReleasedAt,
                  reportDays: r.reportDays,
                }
              : null,
          }),
        );
      }),

    has: (shopId, kind, until, accountId) =>
      asSystem(trx, async () => {
        const row = await trx
          .selectFrom("payout")
          .select("id")
          .where("roastery_id", "=", shopId)
          .where("kind", "=", kind)
          .where("period_end", "=", until)
          .where("stripe_account_id", "=", accountId)
          .executeTakeFirst();
        return row !== undefined;
      }),

    waitsSince: (shopId, kind, until, accountId) =>
      asSystem(trx, async () => {
        const row = await trx
          .selectFrom("payout")
          .select(["status", "created_at"])
          .where("roastery_id", "=", shopId)
          .where("kind", "=", kind)
          .where("period_end", "=", until)
          .where("stripe_account_id", "=", accountId)
          .executeTakeFirst();
        if (!row) return null;
        return row.status === "planned" ? row.created_at : "gone";
      }),

    openSales: (shopId, before) => asSystem(trx, () => open("roastery_payable", shopId, isDone(before))),

    openTax: (shopId, before, doneBefore) =>
      asSystem(trx, () =>
        open(
          "sales_tax_for_shops",
          shopId,
          doneBefore
            ? sql`j.occurred_at < ${before} and ${isDone(doneBefore)}`
            : sql`j.occurred_at < ${before}`,
        ),
      ),

    plan: (o) =>
      asSystem(trx, async () => {
        const { id } = await trx
          .insertInto("payout")
          .values({
            roastery_id: o.shopId,
            kind: o.kind,
            period_start: o.period.from,
            period_end: o.period.until,
            amount_cents: o.lines.owed,
            arrives_on: o.period.arrives,
            stripe_account_id: o.accountId,
            created_at: o.at,
          })
          .returning("id")
          .executeTakeFirstOrThrow();
        const marked = await trx
          .updateTable("posting")
          .set({ payout_id: id })
          .where("id", "in", o.lines.ids)
          .where("payout_id", "is", null)
          .executeTakeFirst();
        if (Number(marked.numUpdatedRows) !== o.lines.ids.length) throw new ChangedMeanwhile("The books");
        if (o.kind === "sales") {
          await sql`
            update order_transfer t set payout_id = ${id}
            where t.roastery_id = ${o.shopId} and t.payout_id is null
              and exists (select 1 from posting p join journal_entry j on j.id = p.journal_entry_id
                          where p.payout_id = ${id} and j.order_id = t.order_id)`.execute(trx);
        }
        return { id };
      }),

    get: (id) => asSystem(trx, () => get(id)),

    async mine(shopId, id) {
      await mustWorkAt(trx, who, shopId, "owner");
      const p = await asSystem(trx, () => get(id));
      if (p.shopId !== shopId) throw new NotFound("payout");
      return p;
    },

    failedOf: (accountId) =>
      asSystem(trx, async () => {
        const { rows } = await records(sql`p.stripe_account_id = ${accountId} and p.status = 'failed'`);
        return rows.map(recordOf);
      }),

    transferred: (id, transferId) =>
      asSystem(trx, async () => {
        const done = await trx
          .updateTable("payout")
          .set({ stripe_transfer_id: transferId })
          .where("id", "=", id)
          .where("stripe_transfer_id", "is", null)
          .executeTakeFirst();
        return done.numUpdatedRows === 1n;
      }),

    sent: (p, attempt, answer, at) =>
      asSystem(trx, async () => {
        const done = await trx
          .updateTable("payout")
          .set({
            status: "sent",
            stripe_payout_id: answer.payoutId,
            tries: attempt,
            arrives_on: answer.arrivesOn,
            failure_note: null,
            sent_at: at,
          })
          .where("id", "=", p.id)
          .where("status", "=", p.status)
          .where("tries", "=", p.tries)
          .executeTakeFirst();
        return done.numUpdatedRows === 1n;
      }),

    settle: (id, { attempt, became, note }) =>
      asSystem(trx, async () => {
        const row = await trx
          .selectFrom("payout")
          .select(["status", "tries"])
          .where("id", "=", id)
          .forNoKeyUpdate()
          .executeTakeFirst();
        if (!row || attempt < row.tries) return "known";
        if (row.status === "planned" || attempt > row.tries) return "too_early";
        // A bank can also send back what it had taken in.
        if (row.status === "failed" || row.status === became) return "known";
        await trx
          .updateTable("payout")
          .set({ status: became, failure_note: note })
          .where("id", "=", id)
          .execute();
        return "changed";
      }),

    account: (accountId, now) =>
      asSystem(trx, async () => {
        const before = await trx
          .selectFrom("roastery")
          .select(["id", "payouts_enabled"])
          .where("stripe_account_id", "=", accountId)
          .forNoKeyUpdate()
          .executeTakeFirst();
        if (!before) return null;
        await trx
          .updateTable("roastery")
          .set({ payouts_enabled: now.canBePaid, bank_last4: now.bankLast4 })
          .where("id", "=", before.id)
          .execute();
        return { shopId: before.id, firstTime: now.canBePaid && !before.payouts_enabled };
      }),
  };
}
