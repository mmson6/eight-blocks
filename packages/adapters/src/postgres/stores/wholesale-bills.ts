import {
  addDays,
  type BillPart,
  CERTIFICATE_WARNING_DAYS,
  CERTIFICATE_YEARS,
  cents,
  localTime,
  OUR_TIME_ZONE,
  type WholesaleBill,
  type WholesaleBook,
  type WholesaleCredit,
} from "@eightblocks/core";
import { type Selectable, sql } from "kysely";
import type { Scoped } from "../actor";
import { changesNothing } from "../changes";
import { asSystem } from "../roles";
import type { WholesaleBillTable } from "../schema";
import { hold, only } from "./wholesale-rows";

const billFrom = (b: Selectable<WholesaleBillTable>): WholesaleBill => ({
  id: b.id,
  number: b.number,
  companyId: b.company_id,
  shopId: b.roastery_id,
  month: b.month,
  status: b.status,
  issuedOn: b.issued_on,
  dueOn: b.due_on,
  paymentId: b.payment_id,
  paymentTry: b.payment_try,
  payingSince: b.paying_since,
  onItsWayAt: b.on_its_way_at,
  paidAt: b.paid_at,
  paidWith: b.paid_with,
  remindedAt: b.reminded_at,
  reminders: b.reminders,
  createdAt: b.created_at,
});
/** Their invoices, what stands on one, and credits. */
export function billRows(trx: Scoped) {
  return {
    // ---- bills ------------------------------------------------------------------------------------

    bill: (ref) =>
      asSystem(trx, async () => {
        const all = trx.selectFrom("wholesale_bill").selectAll();
        const query =
          "id" in ref
            ? all.where("id", "=", ref.id)
            : "number" in ref
              ? all.where("number", "=", ref.number)
              : all.where("payment_id", "=", ref.paymentId);
        const row = await hold(trx, () => query.executeTakeFirst());
        return row ? billFrom(row) : null;
      }),

    collecting: (o) =>
      asSystem(trx, async () => {
        // Two deliveries of one minute go on one bill.
        await sql`select pg_advisory_xact_lock(hashtextextended(${`bill ${o.companyId}`}, 0))`.execute(trx);
        const known = await trx
          .selectFrom("wholesale_bill")
          .select("id")
          .where("company_id", "=", o.companyId)
          .where("month", "=", o.month)
          .where("status", "=", "open")
          .where(sql<boolean>`roastery_id is not distinct from ${o.shopId}::uuid`)
          .executeTakeFirst();
        if (known) return known.id;
        const row = await trx
          .insertInto("wholesale_bill")
          .values({
            company_id: o.companyId,
            roastery_id: o.shopId,
            month: o.month,
            status: "open",
            due_on: o.dueOn,
            created_at: o.at,
          })
          .returning("id")
          .executeTakeFirstOrThrow();
        return row.id;
      }),

    addBill: (o) =>
      asSystem(trx, async () => {
        const row = await trx
          .insertInto("wholesale_bill")
          .values({
            company_id: o.companyId,
            roastery_id: o.shopId,
            status: "due",
            issued_on: o.issuedOn,
            due_on: o.dueOn,
            created_at: o.at,
          })
          .returning("id")
          .executeTakeFirstOrThrow();
        return row.id;
      }),

    saveBill: (id, b) =>
      asSystem(trx, async () => {
        const set = only({
          status: b.status,
          issued_on: b.issuedOn,
          due_on: b.dueOn,
          payment_id: b.paymentId,
          payment_try: b.paymentTry,
          paying_since: b.payingSince,
          on_its_way_at: b.onItsWayAt,
          paid_at: b.paidAt,
          paid_with: b.paidWith,
          reminded_at: b.remindedAt,
          reminders: b.reminders,
        });
        if (!changesNothing(set))
          await trx.updateTable("wholesale_bill").set(set).where("id", "=", id).execute();
      }),

    dropBill: (id) =>
      asSystem(trx, async () => {
        await trx.deleteFrom("wholesale_bill").where("id", "=", id).execute();
      }),

    halfPaid: (before) =>
      asSystem(trx, () =>
        trx
          .selectFrom("wholesale_bill")
          .select(["id", "payment_id as paymentId"])
          .where("status", "=", "due")
          .where("paying_since", "<", before)
          .orderBy("paying_since")
          .execute(),
      ),

    bills: (o) =>
      asSystem(trx, async () => {
        let query = trx.selectFrom("wholesale_bill as b").selectAll("b");
        if (o.companyId) query = query.where("b.company_id", "=", o.companyId);
        if (o.shopId) {
          const shop = o.shopId;
          query = query.where((e) =>
            e.or([
              e("b.roastery_id", "=", shop),
              e.exists(
                e
                  .selectFrom("wholesale_order as x")
                  .select("x.id")
                  .whereRef("x.bill_id", "=", "b.id")
                  .where("x.roastery_id", "=", shop),
              ),
            ]),
          );
        }
        if (o.statuses) query = query.where("b.status", "in", [...o.statuses]);
        query = query.orderBy("b.due_on", "desc").orderBy("b.created_at", "desc");
        if (o.last) query = query.limit(o.last);
        return (await query.execute()).map(billFrom);
      }),

    parts: (billIds) =>
      asSystem(trx, async () => {
        if (billIds.length === 0) return [];
        const rows = await trx
          .selectFrom("wholesale_bill_part")
          .selectAll()
          .where("bill_id", "in", [...billIds])
          .orderBy("roastery_id")
          .execute();
        return rows.map((r) => ({
          billId: r.bill_id,
          shopId: r.roastery_id,
          coffee: cents(r.coffee_cents),
          tax: cents(r.tax_cents),
          ourTax: cents(r.our_tax_cents),
          fee: cents(r.fee_cents),
          cardFee: cents(r.card_fee_cents),
        }));
      }),

    saveParts: (billId, parts: readonly BillPart[]) =>
      asSystem(trx, async () => {
        await trx.deleteFrom("wholesale_bill_part").where("bill_id", "=", billId).execute();
        if (parts.length === 0) return;
        await trx
          .insertInto("wholesale_bill_part")
          .values(
            parts.map((p) => ({
              bill_id: billId,
              roastery_id: p.shopId,
              coffee_cents: p.coffee,
              tax_cents: p.tax,
              our_tax_cents: p.ourTax,
              fee_cents: p.fee,
              card_fee_cents: p.cardFee,
            })),
          )
          .execute();
      }),

    credits: (o) =>
      asSystem(trx, async () => {
        if (o.billIds?.length === 0 || o.waitsFor?.shopIds.length === 0) return [];
        let query = trx
          .selectFrom("wholesale_credit as k")
          .innerJoin("wholesale_order as o", "o.id", "k.order_id")
          .selectAll("k")
          .select(["o.number", "o.tax_filed_by"]);
        if (o.billIds) query = query.where("k.bill_id", "in", [...o.billIds]);
        if (o.orderId) query = query.where("k.order_id", "=", o.orderId);
        if (o.waitsFor)
          query = query
            .where("k.bill_id", "is", null)
            .where("k.company_id", "=", o.waitsFor.companyId)
            .where("k.roastery_id", "in", [...o.waitsFor.shopIds]);
        const rows = await query.orderBy("k.given_at").execute();
        return rows.map(
          (k): WholesaleCredit => ({
            id: k.id,
            orderId: k.order_id,
            number: k.number,
            shopId: k.roastery_id,
            companyId: k.company_id,
            coffee: cents(k.coffee_cents),
            tax: cents(k.tax_cents),
            fee: cents(k.fee_cents),
            taxFiledBy: k.tax_filed_by,
            because: k.because,
            billId: k.bill_id,
            givenAt: k.given_at,
          }),
        );
      }),

    addCredit: (c) =>
      asSystem(trx, async () => {
        await trx
          .insertInto("wholesale_credit")
          .values({
            order_id: c.orderId,
            roastery_id: c.shopId,
            company_id: c.companyId,
            coffee_cents: c.coffee,
            tax_cents: c.tax,
            fee_cents: c.fee,
            because: c.because,
            bill_id: c.billId,
            given_by: c.givenBy,
            given_at: c.givenAt,
          })
          .execute();
      }),

    useCredit: (id, billId, { coffee, tax, fee }) =>
      asSystem(trx, async () => {
        // What is left of it stands as a row of its own, and waits.
        await sql`
          insert into wholesale_credit
            (order_id, roastery_id, company_id, coffee_cents, tax_cents, fee_cents, because, given_by, given_at)
          select order_id, roastery_id, company_id, coffee_cents - ${coffee}::int, tax_cents - ${tax}::int, fee_cents - ${fee}::int,
                 because, given_by, given_at
          from wholesale_credit where id = ${id} and coffee_cents > ${coffee}`.execute(trx);
        await trx
          .updateTable("wholesale_credit")
          .set({ bill_id: billId, coffee_cents: coffee, tax_cents: tax, fee_cents: fee })
          .where("id", "=", id)
          .execute();
      }),

    freeCredits: (ids) =>
      asSystem(trx, async () => {
        if (ids.length === 0) return;
        await trx
          .updateTable("wholesale_credit")
          .set({ bill_id: null })
          .where("id", "in", [...ids])
          .execute();
      }),

    due: (at) =>
      asSystem(trx, async () => {
        const ids = async (query: ReturnType<typeof sql<{ id: string }>>) =>
          (await query.execute(trx)).rows.map((r) => r.id);
        const today = localTime(at, OUR_TIME_ZONE).day;
        return {
          regulars: await ids(sql`
            select r.id from wholesale_regular r
            where (r.status = 'active' and not exists (
                     select 1 from wholesale_order o
                     where o.regular_id = r.id and o.status = 'placed' and o.asked_out_at is null))
               or (r.status = 'paused' and r.paused_until <= ${addDays(today, 4)}::date)
            order by r.created_at`),
          roastChanged: await ids(sql`
            select o.id from wholesale_order o join roastery s on s.id = o.roastery_id
            left join roast r on r.id = o.roast_id
            where o.status in ('asked', 'placed')
              and (r.id is null or r.status = 'cancelled' or r.roast_on is distinct from o.roast_on
                   or r.cutoff_at is distinct from o.open_until
                   -- The door is closed on that day, or open after all.
                   or (o.gets_there = 'pickup'
                       and (r.pickup_from at time zone s.timezone)::date is distinct from o.goes_out_on))
            order by o.created_at`),
          unanswered: await ids(sql`
            select o.id from wholesale_order o where o.status = 'asked' and o.open_until <= ${at} order by o.created_at`),
          toTell: await ids(sql`
            select o.id from wholesale_order o
            where o.status = 'placed' and o.kind = 'regular' and o.told_at is null
              and o.open_until > ${at} and o.open_until <= ${new Date(at.getTime() + 40 * 3_600_000)}
            order by o.open_until`),
          forgotten: (
            await sql<{ shopId: string; orderIds: string[] }>`
              select o.roastery_id as "shopId", array_agg(o.id::text order by o.goes_out_on, o.created_at) as "orderIds"
              from wholesale_order o join roastery r on r.id = o.roastery_id
              where o.status = 'placed' and o.asked_out_at is null
                and o.goes_out_on < (${at}::timestamptz at time zone r.timezone)::date
                and (${at}::timestamptz at time zone r.timezone)::time >= '10:00'
              group by o.roastery_id`.execute(trx)
          ).rows,
          certificates: (
            await sql<{ companyId: string; accountIds: string[] }>`
              select a.company_id as "companyId", array_agg(a.id::text order by a.opened_at) as "accountIds"
              from wholesale_account a
              join company c on c.id = a.company_id
              join roastery r on r.id = a.roastery_id
              cross join lateral (
                select (a.certificate_from + make_interval(years => ${CERTIFICATE_YEARS}::int))::date as ends_on,
                       (${at}::timestamptz at time zone r.timezone)::date as today) d
              where a.status = 'open' and c.sells_it_on and a.told_end_of is distinct from a.certificate_from
                and d.today < d.ends_on and d.today >= d.ends_on - ${CERTIFICATE_WARNING_DAYS}::int
              group by a.company_id`.execute(trx)
          ).rows,
        };
      }),
  } satisfies Partial<WholesaleBook>;
}
