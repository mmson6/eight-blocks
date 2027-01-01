import {
  addDays,
  atLocal,
  type FilesEvery,
  leavesNow,
  localTime,
  NotFound,
  type PlainDate,
  payoutDay,
  plainDate,
  taxPeriodOf,
  weekPaidIn,
} from "@eightblocks/core";
import { type RawBuilder, sql } from "kysely";
import { type Scoped, withLook } from "../actor";
import { customersPaid } from "../customers-paid";
import { asSystem } from "../roles";
import { mustWorkAt } from "../stores/shops";
import type { At, WorkPageDeps } from "./work-base";

// The money of a shop as the books have it (Web 9.1, 9.2). A payout pays lines of the books, so a statement is these
// lines and nothing else, and its total is the deposit at the bank to the cent.

export type PayoutStatus = "planned" | "sent" | "paid" | "failed";
export interface PayoutOnPage {
  readonly id: string;
  readonly from: PlainDate;
  readonly until: PlainDate;
  readonly orders: number;
  readonly coffee: number;
  readonly commission: number;
  readonly cardFees: number;
  /** What businesses paid here on their invoices, less our part. */
  readonly businesses: number;
  readonly other: number;
  readonly amount: number;
  readonly status: PayoutStatus;
  readonly arrivesOn: PlainDate;
  readonly failed: string | null;
}
export type OtherLine = "refund" | "new_bag" | "label" | "label_back" | "postage" | "invoice" | "correction";
export interface StatementOrder {
  readonly number: string;
  readonly on: PlainDate;
  readonly customer: string;
  readonly kind: "yours" | "first" | "again";
  readonly coffee: string;
  readonly price: number;
  readonly commission: number;
  readonly cardFee: number;
  readonly amount: number;
}

const PER_PAGE = 12;

/** What an entry of the books is called on a statement. `order_paid` stands in the table of the orders. */
const CALLED: Readonly<Record<string, OtherLine>> = {
  refund: "refund",
  refund_came_back: "refund",
  new_bag: "new_bag",
  label: "label",
  label_cancelled: "label_back",
  postage_paid: "postage",
  postage_back: "postage",
  // Of a business, and one that its bank took back (docs/WHOLESALE.md).
  invoice_paid: "invoice",
  dispute: "invoice",
};

interface ShopRow {
  readonly timezone: string;
  readonly name: string;
  readonly legal_name: string | null;
  readonly bank_last4: string | null;
  readonly payouts_enabled: boolean;
  readonly every: FilesEvery | null;
  readonly filed_by: "roastery" | "eightblocks";
  /** The present owner has it since then. Null: nobody has sold it. */
  readonly since: Date | null;
}

/** A line "l" of the books with its entry "j": an invoice of a business, or one that its bank took back. Only a bill has a number like this. */
export const IS_INVOICE = sql<boolean>`(j.kind = 'invoice_paid' or j.kind = 'dispute' and j.order_id is null and j.memo like 'W-%')`;

/**
 * An order "o" that was called off before anybody had it, and whose money went back whole. Its two lines of this payout are nothing together, so
 * nobody has sold anything, and no statement speaks of it.
 */
export const cameToNothing = (
  payoutId: RawBuilder<unknown>,
) => sql<boolean>`(o.status in ('cancelled', 'refunded')
  and (select coalesce(sum(x.amount_cents), 0) from posting x join journal_entry k on k.id = x.journal_entry_id
       where x.payout_id = ${payoutId} and k.order_id = o.id) = 0)`;

/** The money of whoever has the roastery now. An owner before that got theirs at another bank, and the statement by email. */
const isTheirs = sql`(p.stripe_account_id is null or p.stripe_account_id is not distinct from
  (select r.stripe_account_id from roastery r where r.id = p.roastery_id))`;

export function makeMoneyPages({ database, clock }: WorkPageDeps) {
  /** Owner, manager and accountant. The books themselves are read with our own rights, and only for this shop. */
  const read = <T>(at: At, work: (trx: Scoped, shop: ShopRow, now: Date) => Promise<T>): Promise<T> =>
    withLook(database, at.who, async (trx) => {
      await mustWorkAt(trx, at.who, at.shopId, "numbers");
      return asSystem(trx, async () => {
        const { rows } = await sql<ShopRow>`
          select r.timezone, r.name, r.legal_name, r.bank_last4, r.payouts_enabled, files_sales_tax_every(r.id) as every,
                 m.tax_filed_by as filed_by,
                 (select max(h.accepted_at) from ownership_transfer h where h.roastery_id = r.id) as since
          from roastery r join market m on m.id = r.market_id
          where r.id = ${at.shopId}::uuid`.execute(trx);
        if (!rows[0]) throw new NotFound("roastery");
        return work(trx, rows[0], clock.now());
      });
    });

  async function payouts(
    trx: Scoped,
    shopId: string,
    where: ReturnType<typeof sql>,
    limit: number,
  ): Promise<PayoutOnPage[]> {
    const { rows } = await sql<{
      id: string;
      from: string;
      until: string;
      orders: number;
      coffee: number;
      commission: number;
      card_fees: number;
      businesses: number;
      amount: number;
      status: PayoutStatus;
      arrives_on: string;
      failed: string | null;
    }>`
      select p.id, p.period_start::text as "from", p.period_end::text as "until", p.amount_cents as amount, p.status,
             p.arrives_on::text, case when p.status = 'failed' then coalesce(p.failure_note, '') end as failed,
             coalesce(o.orders, 0)::int as orders, coalesce(o.coffee, 0)::int as coffee,
             coalesce(o.commission, 0)::int as commission, coalesce(o.card_fees, 0)::int as card_fees,
             (select coalesce(sum(-l.amount_cents), 0)::int from posting l join journal_entry j on j.id = l.journal_entry_id
              where l.payout_id = p.id and ${IS_INVOICE}) as businesses
      from payout p
      left join lateral (
        select count(*) as orders, sum(o.subtotal_cents) as coffee, sum(o.fee_cents) as commission,
               sum(t.card_fee_cents) as card_fees
        from posting l
        join journal_entry j on j.id = l.journal_entry_id and j.kind = 'order_paid'
        join orders o on o.id = j.order_id
        join order_transfer t on t.order_id = o.id
        where l.payout_id = p.id and not ${cameToNothing(sql`p.id`)}
      ) o on true
      where p.roastery_id = ${shopId}::uuid and ${isTheirs} and ${where}
      order by p.period_start desc, p.created_at desc
      limit ${limit}`.execute(trx);
    return rows.map((r) => ({
      id: r.id,
      from: plainDate(r.from),
      until: plainDate(r.until),
      orders: r.orders,
      coffee: r.coffee,
      commission: r.commission,
      cardFees: r.card_fees,
      businesses: r.businesses,
      other: r.amount - (r.coffee - r.commission - r.card_fees) - r.businesses,
      amount: r.amount,
      status: r.status,
      arrivesOn: plainDate(r.arrives_on),
      failed: r.failed,
    }));
  }

  /** What is open in the books for orders that somebody had before this moment. */
  async function open(trx: Scoped, shopId: string, before: Date) {
    const { rows } = await sql<{ owed: number; orders: number }>`
      select coalesce(-sum(p.amount_cents), 0)::int as owed,
             count(distinct j.order_id) filter (where j.kind = 'order_paid' and o.status not in ('cancelled', 'refunded'))::int
               as orders
      from posting p
      join account a on a.id = p.account_id and a.code = 'roastery_payable' and a.roastery_id = ${shopId}::uuid
      join journal_entry j on j.id = p.journal_entry_id
      left join order_transfer t on t.order_id = j.order_id
      left join orders o on o.id = j.order_id
      where p.payout_id is null
        and (j.order_id is null or t.released_at < ${before}
             or (o.status in ('cancelled', 'refunded') and t.released_at is null))`.execute(trx);
    return rows[0] ?? { owed: 0, orders: 0 };
  }

  return {
    list: (at: At, before: PlainDate | null) =>
      read(at, async (trx, shop, now) => {
        const { shopId } = at;
        const clockThere = localTime(now, shop.timezone);
        const week = weekPaidIn(clockThere.day);
        const found = await payouts(
          trx,
          shopId,
          before ? sql`p.kind = 'sales' and p.period_start < ${before}::date` : sql`p.kind = 'sales'`,
          PER_PAGE + 1,
        );
        // Until Wednesday morning last week's money is still here. From then on the next one is a week away.
        const lastWeekGone = leavesNow(week.arrives, clockThere);
        const until = lastWeekGone ? now : atLocal(addDays(week.until, 1), 0, shop.timezone);
        const next = await open(trx, shopId, new Date(until.getTime() + 1));
        const { rows: waiting } = await sql<{ n: number }>`
          select count(*)::int as n from orders o
          where o.roastery_id = ${shopId}::uuid and not o.is_test
            and o.status in ('placed', 'scheduled', 'roasted', 'ready', 'shipped')
            and not exists (select 1 from order_transfer t where t.order_id = o.id and t.released_at is not null)
        `.execute(trx);
        const [tax] = await payouts(trx, shopId, sql`p.kind = 'sales_tax'`, 1);
        const { rows: years } = await sql<{ year: number }>`
          select distinct extract(year from placed_at at time zone ${shop.timezone})::int as year from orders
          where roastery_id = ${shopId}::uuid and not is_test and placed_at is not null order by 1 desc`.execute(
          trx,
        );
        return {
          bankLast4: shop.bank_last4,
          bankReady: shop.payouts_enabled,
          next: {
            on: lastWeekGone ? payoutDay(clockThere.day) : week.arrives,
            amount: next.owed,
            orders: next.orders,
            waiting: waiting[0]?.n ?? 0,
          },
          payouts: found.slice(0, PER_PAGE),
          more: found.length > PER_PAGE,
          tax: tax ?? null,
          shopFilesTax: shop.filed_by === "roastery",
          years: years.map((y) => y.year),
        };
      }),

    statement: (at: At, id: string) =>
      read(at, async (trx, shop) => {
        const { shopId } = at;
        const { rows: kinds } = await sql<{ kind: "sales" | "sales_tax" }>`
          select kind from payout where id = ${id}::uuid and roastery_id = ${shopId}::uuid`.execute(trx);
        const kind = kinds[0]?.kind;
        const [payout] = await payouts(trx, shopId, sql`p.id = ${id}::uuid`, 1);
        if (!payout || !kind) throw new NotFound("payout");
        const { rows } = await sql<{
          number: string;
          at: Date;
          customer: string | null;
          acquisition: "platform" | "roastery";
          order_seq: "first" | "repeat";
          coffee: string;
          price: number;
          commission: number;
          card_fee: number;
          shipping: number;
          tax: number;
          ours: number;
          labels: number;
          tax_amount: number;
        }>`
          select o.number, coalesce(t.released_at, o.placed_at) as at,
                 case when o.is_gift then o.pickup_name
                      else coalesce(o.ship_to->>'recipient', o.pickup_name) end as customer, o.acquisition, o.order_seq,
                 -- As it was sold. Money that went back for one of them is a line of its own.
                 (select string_agg(i.name_snapshot || ', ' || i.size_snapshot
                                    || case when i.quantity + i.left_out_bags > 1 then ' × ' || i.quantity + i.left_out_bags else '' end,
                                    '; ' order by i.id)
                    from order_item i where i.order_id = o.id) as coffee,
                 o.subtotal_cents as price, o.fee_cents as commission, t.card_fee_cents as card_fee,
                 o.shipping_cents as shipping, o.tax_cents as tax, (o.discount_cents + o.points_cents) as ours,
                 coalesce((select sum(s.postage_cents) from shipment s
                           where s.order_id = o.id and s.status not in ('buying', 'cancelled')), 0)::int as labels,
                 (-l.amount_cents)::int as tax_amount
          from posting l
          join journal_entry j on j.id = l.journal_entry_id and j.kind = 'order_paid'
          join orders o on o.id = j.order_id
          join order_transfer t on t.order_id = o.id
          where l.payout_id = ${id}::uuid and not ${cameToNothing(sql`l.payout_id`)}
          order by at, o.number`.execute(trx);
        const { rows: others } = await sql<{ kind: string; at: Date; number: string | null; amount: number }>`
          select j.kind, j.occurred_at as at, coalesce(o.number, case when j.order_id is null then j.memo end) as number,
                 (-l.amount_cents)::int as amount
          from posting l
          join journal_entry j on j.id = l.journal_entry_id
          left join orders o on o.id = j.order_id
          -- A dearer coffee instead of theirs is in the price of the order.
          where l.payout_id = ${id}::uuid
            and j.kind not in ('order_paid', 'price_difference', 'payout', 'tax_payout')
            and (o.id is null or not ${cameToNothing(sql`l.payout_id`)})
          order by j.occurred_at, j.id`.execute(trx);
        const dayOf = (moment: Date) => localTime(moment, shop.timezone).day;
        const sum = (pick: (r: (typeof rows)[number]) => number) => rows.reduce((all, r) => all + pick(r), 0);
        return {
          kind,
          bankLast4: shop.bank_last4,
          payout,
          orders: rows.map(
            (r): StatementOrder => ({
              number: r.number,
              on: dayOf(r.at),
              customer: r.customer ?? "",
              kind: r.acquisition === "roastery" ? "yours" : r.order_seq === "first" ? "first" : "again",
              coffee: r.coffee,
              price: r.price,
              commission: r.commission,
              cardFee: r.card_fee,
              amount: kind === "sales" ? r.price - r.commission - r.card_fee : r.tax_amount,
            }),
          ),
          others: others.map((o) => ({
            on: dayOf(o.at),
            number: o.number,
            // A dispute about an order is one of ours to explain, and only a bill has a number like this.
            what:
              o.kind === "dispute" && !o.number?.startsWith("W-")
                ? ("correction" as const)
                : (CALLED[o.kind] ?? ("correction" as const)),
            amount: o.amount,
          })),
          shipping: sum((r) => r.shipping),
          labels: sum((r) => r.labels),
          tax: sum((r) => r.tax),
          taxKeptUntil:
            shop.filed_by === "roastery" ? taxPeriodOf(shop.every ?? "month", payout.until).arrives : null,
          discounts: sum((r) => r.ours),
        };
      }),

    year: (at: At, year: number) =>
      read(at, async (trx, shop, now) => {
        const { shopId } = at;
        const newYear = atLocal(plainDate(`${year}-01-01`), 0, shop.timezone);
        // What was sold before is on the form of the owner before.
        const from = shop.since && shop.since > newYear ? shop.since : newYear;
        const until = atLocal(plainDate(`${year + 1}-01-01`), 0, shop.timezone);
        const paid = await payouts(
          trx,
          shopId,
          sql`p.kind = 'sales' and p.status <> 'planned' and extract(year from p.arrives_on) = ${year}`,
          60,
        );
        const { rows: tax } = await sql<{ month: string; amount: number }>`
          select to_char(p.arrives_on, 'YYYY-MM') as month, sum(p.amount_cents)::int as amount from payout p
          where p.roastery_id = ${shopId}::uuid and ${isTheirs} and p.kind = 'sales_tax' and p.status <> 'planned'
            and extract(year from p.arrives_on) = ${year} group by 1`.execute(trx);
        const gross = await customersPaid(trx, sql`r.id = ${shopId}::uuid`, { from, until });
        const months = Array.from({ length: 12 }, (_, n) => `${year}-${String(n + 1).padStart(2, "0")}`);
        return {
          shop: { name: shop.name, legalName: shop.legal_name },
          madeAt: now,
          months: months.map((month) => {
            const mine = paid.filter((p) => p.arrivesOn.startsWith(month));
            const sum = (pick: (p: PayoutOnPage) => number) => mine.reduce((all, p) => all + pick(p), 0);
            const sold = gross.find((g) => g.month === month);
            return {
              month,
              orders: sum((p) => p.orders),
              coffee: sum((p) => p.coffee),
              commission: sum((p) => p.commission),
              cardFees: sum((p) => p.cardFees),
              businesses: sum((p) => p.businesses),
              other: sum((p) => p.other),
              toBank: sum((p) => p.amount),
              taxCollected: sold?.tax ?? 0,
              taxSent: tax.find((t) => t.month === month)?.amount ?? 0,
              gross: sold?.gross ?? 0,
            };
          }),
        };
      }),
  };
}
