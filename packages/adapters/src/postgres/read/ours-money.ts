import {
  addDays,
  atLocal,
  type Difference,
  localTime,
  missingInBooks,
  OUR_TIME_ZONE,
  payoutDay,
  plainDate,
} from "@eightblocks/core";
import { type RawBuilder, sql } from "kysely";
import { type Scoped, withLook } from "../actor";
import { asSystem } from "../roles";
import { makeTx } from "../unit";
import type { OursPageDeps } from "./ours-day";

// Our books on a page (Web 10.15): what we hold for the shops, what is ours, every entry, and whether the payment company
// says the same.

const PAGE = 20;

export interface EntryRead {
  readonly id: string;
  readonly at: Date;
  readonly kind: string;
  readonly number: string | null;
  readonly ref: string | null;
  readonly lines: readonly {
    readonly account: string;
    readonly shop: string | null;
    readonly cents: number;
  }[];
}

/** Entries with their lines, the newest first or the oldest first. */
const entriesOf = (which: RawBuilder<unknown>, order: RawBuilder<unknown>) => sql<{
  id: string;
  at: Date;
  kind: string;
  number: string | null;
  ref: string | null;
  lines: { account: string; shop: string | null; cents: number }[];
}>`
  select e.id, e.occurred_at as at, e.kind, o.number, e.ref,
         (select json_agg(json_build_object('account', a.code, 'shop', r.name, 'cents', p.amount_cents)
                          order by p.amount_cents desc, a.code)
          from posting p join account a on a.id = p.account_id left join roastery r on r.id = a.roastery_id
          where p.journal_entry_id = e.id) as lines
  from journal_entry e left join orders o on o.id = e.order_id
  where ${which} ${order}`;

/** The entries of a month like "2027-04", in our time. */
const inMonth = (entry: "e" | "j", month: string) => {
  const from = plainDate(`${month}-01`);
  const until = plainDate(`${addDays(from, 32).slice(0, 7)}-01`);
  const at = sql.ref(`${entry}.occurred_at`);
  return sql`${at} >= ${atLocal(from, 0, OUR_TIME_ZONE)} and ${at} < ${atLocal(until, 0, OUR_TIME_ZONE)}`;
};

export function makeOursMoneyPages({ database, clock, secrets }: OursPageDeps) {
  const read = <T>(work: (trx: Scoped, at: Date) => Promise<T>): Promise<T> =>
    withLook(database, { kind: "system" }, (trx) => asSystem(trx, () => work(trx, clock.now())));

  /** Every month with an entry, the newest first. */
  const monthsOf = async (trx: Scoped): Promise<string[]> => {
    const { rows } = await sql<{ month: string }>`
      select to_char(m, 'YYYY-MM') as month
      from (select min(occurred_at) at time zone ${OUR_TIME_ZONE} as first, max(occurred_at) at time zone ${OUR_TIME_ZONE} as last
            from journal_entry) x
      cross join generate_series(date_trunc('month', x.first), x.last, interval '1 month') m
      where exists (select 1 from journal_entry where occurred_at >= m at time zone ${OUR_TIME_ZONE}
                      and occurred_at < (m + interval '1 month') at time zone ${OUR_TIME_ZONE})
      order by 1 desc`.execute(trx);
    return rows.map((r) => r.month);
  };

  return {
    page: (o: { readonly before?: string | undefined; readonly number?: string | undefined }) =>
      read(async (trx, at) => {
        const tx = makeTx(trx, { kind: "system" }, clock, secrets);
        const today = localTime(at, OUR_TIME_ZONE).day;
        const month = today.slice(0, 7);
        const { rows: owed } = await sql<{ all: number; ready: number; shops: number }>`
          select coalesce(sum(cents), 0) as all,
                 coalesce(sum(ready) filter (where ready > 0), 0) as ready,
                 count(*) filter (where ready > 0)::int as shops
          from (select a.roastery_id, -sum(p.amount_cents) as cents,
                       -sum(p.amount_cents) filter (where t.released_at is not null or j.order_id is null) as ready
                from posting p join account a on a.id = p.account_id
                join journal_entry j on j.id = p.journal_entry_id
                left join order_transfer t on t.order_id = j.order_id
                where a.code = 'roastery_payable' and p.payout_id is null group by 1) x`.execute(trx);
        const { rows: tax } = await sql<{ shops: number; us: number }>`
          select coalesce(-sum(p.amount_cents) filter (where a.code = 'sales_tax_for_shops'), 0) as shops,
                 coalesce(-sum(p.amount_cents) filter (where a.code = 'sales_tax_payable'), 0) as us
          from posting p join account a on a.id = p.account_id
          where a.code in ('sales_tax_for_shops', 'sales_tax_payable')`.execute(trx);
        const [lastDay] = await trx
          .selectFrom("stripe_day")
          .select(["day", "checked_at", "lines"])
          .orderBy("day", "desc")
          .limit(1)
          .execute();
        // What the shops paid for cards is ours until Stripe has taken its part, and that is booked with the day. So the card
        // fees of days that are not closed yet are left out.
        const { rows: ours } = await sql<{ cents: number }>`
          select coalesce(-sum(p.amount_cents), 0) as cents
          from posting p join account a on a.id = p.account_id join journal_entry j on j.id = p.journal_entry_id
          where a.kind in ('revenue', 'expense')
            and ${inMonth("j", month)}
            and not (a.code = 'processing_fees'
                     and (j.occurred_at at time zone 'UTC')::date > ${lastDay?.day ?? "0001-01-01"}::date)`.execute(
          trx,
        );
        const open = await tx.closing.openDays();
        const stoppedBy = await tx.switches.stoppedBy("send_payouts");
        const { rows: who } = await sql<{ name: string }>`
          select name from our_staff where email = ${stoppedBy ?? ""}`.execute(trx);
        // Every state in which a city is open, also before anything is sold there.
        const { rows: lines } = await sql<{ region: string; line: number; we_file: boolean }>`
          select distinct on (m.center_region) m.center_region as region, s.marketplace_from_cents as line,
                 m.tax_filed_by = 'eightblocks' as we_file
          from market m join sales_tax_rule s on s.region = m.center_region and s.valid_from <= ${today}
          where m.status <> 'planned' order by m.center_region, s.valid_from desc`.execute(trx);
        const sold = await tx.reminders.soldByState(addDays(today, -365), addDays(today, 1));

        const [time, id] = (o.before ?? "").split("~");
        const which = [
          sql`true`,
          ...(time && id ? [sql`(e.occurred_at, e.id) < (${time}::timestamptz, ${id}::uuid)`] : []),
          ...(o.number ? [sql`o.number like ${`${o.number.toUpperCase().replace(/-[A-Z]+$/, "")}%`}`] : []),
        ];
        const { rows } = await entriesOf(
          sql.join(which, sql` and `),
          sql`order by e.occurred_at desc, e.id desc limit ${PAGE + 1}`,
        ).execute(trx);
        const shown: EntryRead[] = rows.slice(0, PAGE);
        const last = shown.at(-1);
        return {
          today,
          timeZone: OUR_TIME_ZONE,
          held: (owed[0]?.all ?? 0) - (owed[0]?.ready ?? 0),
          goingOut: {
            cents: owed[0]?.ready ?? 0,
            shops: owed[0]?.shops ?? 0,
            day: payoutDay(addDays(today, -7)),
          },
          tax: { shops: tax[0]?.shops ?? 0, us: tax[0]?.us ?? 0 },
          ours: { cents: ours[0]?.cents ?? 0, month },
          books: {
            lastDay: lastDay ? plainDate(lastDay.day) : null,
            checkedAt: lastDay?.checked_at ?? null,
            open: open.map((d) => ({
              day: d.day,
              missing: missingInBooks(d.differences),
              differences: d.differences.map((x: Difference) => ({
                what: x.what as string,
                ref: x.ref,
                theirs: x.theirs,
                ours: x.ours,
              })),
            })),
          },
          payouts: { on: stoppedBy === null, stoppedBy: who[0]?.name ?? stoppedBy },
          states: lines.map((l) => ({
            region: l.region,
            line: Number(l.line),
            sold: sold.find((s) => s.region === l.region)?.sold ?? 0,
            weFile: l.we_file,
          })),
          months: await monthsOf(trx),
          entries: shown,
          next: rows.length > PAGE && last ? `${last.at.toISOString()}~${last.id}` : null,
        };
      }),

    /** Every line of one month, the oldest first, for the accountant. */
    ledger: (month: string) =>
      read(async (trx) => {
        const { rows } = await entriesOf(inMonth("e", month), sql`order by e.occurred_at, e.id`).execute(trx);
        return { month, timeZone: OUR_TIME_ZONE, entries: rows as EntryRead[] };
      }),
  };
}
