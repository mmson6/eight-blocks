import {
  addDays,
  atLocal,
  BROWSERS_BEFORE_WE_HEAR,
  localTime,
  OUR_TIME_ZONE,
  type PlainDate,
  payoutDay,
  STOP_LATE_DAYS,
  townsToLookUp,
} from "@eightblocks/core";
import { type RawBuilder, sql } from "kysely";
import type { Scoped } from "../actor";
import { ourAnswerHours } from "../cities";
import { DISPUTE_IS_OPEN } from "../open-matters";
import { US } from "../stores/mistakes";
import { makeTx } from "../unit";
import { type OursPageDeps, oursBase, PROMISES } from "./ours-base";
import { ON_BILLS } from "./ours-businesses";
import { customerPages } from "./ours-customers";
import { letterPages } from "./ours-letters";
import { paymentPages } from "./ours-payments";

// What our own pages show of the day (Web 10.1 to 10.4, 10.20, 10.21, 10.26). It reads everything except the numbers of an
// owner: the database gives us no right to those.

// What our own pages show of the day (Web 10.1 to 10.4, 10.20, 10.21, 10.26). It reads everything except the numbers of an
// owner: the database gives us no right to those.

export type NeedKind =
  | "batch"
  | "call"
  | "books"
  | "mistakes"
  | "dispute"
  | "refund_back"
  | "report"
  | "unpaid_invoice"
  | "late_order"
  | "claim"
  | "opening"
  | "license"
  | "page_change"
  | "removal"
  | "suggestion"
  | "concern"
  | "disagreement"
  | "boxes"
  | "tax_towns"
  | "look";

export interface Need {
  readonly kind: NeedKind;
  readonly ref: string;
  readonly name: string | null;
  readonly number: string | null;
  readonly what: string | null;
  readonly cents: number | null;
  readonly count: number | null;
  readonly since: Date | null;
  readonly until: Date | null;
  readonly timeZone: string;
}

const DAY = 86_400_000;

/** Reports that wait for a person. */
const WITH_US = sql`('open', 'second_look', 'calling')`;

/** Claims that wait for one of us: a paper to compare, a message to read, a visit, or an owner who said no. */
const CLAIM_WITH_US = sql`(c.status = 'pending'
  and (c.method in ('license', 'instagram', 'in_person') or c.proof_held_at is not null))`;

/** Our invoices to businesses that are so late that nothing new can be ordered (docs/WHOLESALE.md). */
const unpaidInvoices = (today: PlainDate) => sql`(
  select b.id, b.number, b.company_id, b.due_on from wholesale_bill b
  where b.roastery_id is null and b.status = 'due' and b.due_on <= ${addDays(today, -STOP_LATE_DAYS)}::date
)`;

export function makeOursDayPages(deps: OursPageDeps) {
  const { clock, secrets } = deps;
  const { read, rowsOf, oneOf, zoneOf } = oursBase(deps);
  // ---- What waits for one of us ------------------------------------------------------------------

  /** Everything that waits, the most urgent kind first, and in each kind what waits longest. */
  async function needsOf(trx: Scoped, at: Date, zone: string): Promise<Need[]> {
    const today = localTime(at, zone).day;
    const empty = {
      name: null,
      number: null,
      what: null,
      cents: null,
      count: null,
      since: null,
      until: null,
      timeZone: zone,
    };
    /** Each row brings `ref` and whatever else its kind knows. */
    const some = async (kind: NeedKind, query: RawBuilder<unknown>): Promise<Need[]> =>
      ((await rowsOf(trx, query)) as (Partial<Need> & { readonly ref: string })[]).map((r) => ({
        ...empty,
        kind,
        ...r,
      }));
    return [
      // Nobody should drink it, and nobody has told them yet.
      ...(await some(
        "batch",
        sql`select s.id as ref, r.name, p.name as what, s.stopped_at as since, r.timezone as "timeZone"
            from batch_stop s join roastery r on r.id = s.roastery_id join product p on p.id = s.product_id
            where s.kind = 'safety' and s.told_at is null and s.reopened_at is null order by s.stopped_at`,
      )),
      ...(await some(
        "call",
        sql`select x.id as ref, r.name, o.number, x.reason as what, x.created_at as since, r.timezone as "timeZone"
            from problem_report x join orders o on o.id = x.order_id join roastery r on r.id = o.roastery_id
            where x.status = 'calling' order by x.created_at`,
      )),
      ...(await some(
        "books",
        sql`select to_char(day, 'YYYY-MM-DD') as ref, jsonb_array_length(differences) as count, checked_at as since
            from stripe_day where jsonb_array_length(differences) > 0 and settled_at is null order by day`,
      )),
      // One line for all of them.
      ...(await some(
        "mistakes",
        sql`select 'mistakes' as ref, count(*)::int as count, min(first_at) as since,
              (array_agg(place order by last_at desc))[1] as what
            from mistake where fixed_at is null and (side <> 'browser' or times >= ${BROWSERS_BEFORE_WE_HEAR})
            having count(*) > 0`,
      )),
      ...(await some(
        "dispute",
        sql`select d.id as ref, 'EB-' || c.number as number, d.reason as what, d.amount_cents as cents,
              d.created_at as since, d.respond_by as until
            from bank_dispute d join checkout c on c.id = d.checkout_id
            where ${DISPUTE_IS_OPEN} order by d.respond_by nulls last`,
      )),
      // Money of a customer that lies with us.
      ...(await some(
        "refund_back",
        sql`select 'EB-' || c.number as ref, 'EB-' || c.number as number, sum(f.amount_cents) as cents,
              min(f.came_back_at) as since
            from refund f join orders o on o.id = f.order_id join checkout c on c.id = o.checkout_id
            where f.status = 'failed' and f.other_way_at is null group by c.number order by since`,
      )),
      ...(await some(
        "report",
        sql`select x.id as ref, r.name, o.number, x.reason as what, x.amount_cents as cents,
              coalesce(x.second_look_at, x.created_at) as since, r.timezone as "timeZone",
              (select count(*)::int from problem_report y join orders yo on yo.id = y.order_id
               where yo.customer_id = o.customer_id and y.reason = x.reason and y.created_at <= x.created_at) as count
            from problem_report x join orders o on o.id = x.order_id join roastery r on r.id = o.roastery_id
            where x.status in ('open', 'second_look') order by since`,
      )),
      ...(await some(
        "unpaid_invoice",
        sql`select b.number as ref, b.number, c.name, m.timezone as "timeZone",
              (b.due_on::timestamp at time zone m.timezone) as since,
              (select sum(l.cents) from ${ON_BILLS} l where l.bill_id = b.id) as cents
            from ${unpaidInvoices(today)} b join company c on c.id = b.company_id join market m on m.id = c.market_id
            order by b.due_on`,
      )),
      ...(await some(
        "late_order",
        sql`select p.number as ref, r.name, p.number, p.fulfillment as what, p.due as since, p.kept_at as until,
              r.timezone as "timeZone"
            from ${PROMISES} p join roastery r on r.id = p.roastery_id
            where p.due < ${at} and p.due > ${new Date(at.getTime() - 14 * DAY)}
              and ((p.kept_at is null and p.status in ('placed', 'scheduled', 'roasted'))
                or (p.kept_at > p.due and p.kept_at > ${new Date(at.getTime() - DAY)}))
            order by p.due`,
      )),
      ...(await some(
        "claim",
        sql`select l.slug as ref, l.name, c.method as what, c.created_at as since
            from listing_claim c join listing l on l.id = c.listing_id
            where ${CLAIM_WITH_US} order by c.created_at`,
      )),
      ...(await some(
        "opening",
        sql`select r.slug as ref, r.name, c.sent_at as since, c.opens_at as until, r.timezone as "timeZone"
            from opening_check c join roastery r on r.id = c.roastery_id
            where c.answer is null order by c.sent_at`,
      )),
      ...(await some(
        "license",
        sql`select r.slug as ref, r.name, max(x.kind) as what, min(x.created_at) as since, r.timezone as "timeZone"
            from roastery_license x join roastery r on r.id = x.roastery_id
            where x.status = 'pending' and not exists (
              select 1 from opening_check c where c.roastery_id = r.id and c.answer is null)
              -- A photo that we took ourselves waits until its owner has the shop.
              and not exists (select 1 from prepared_shop t where t.roastery_id = r.id and t.opened_at is null)
            group by r.id order by since`,
      )),
      ...(await some(
        "page_change",
        sql`select l.slug as ref, l.name, x.field as what, x.already_live::int as count, x.created_at as since
            from page_change x join listing l on l.id = x.listing_id
            where x.status = 'waiting' order by x.created_at`,
      )),
      ...(await some(
        "removal",
        sql`select l.slug as ref, l.name, x.created_at as since from listing_report x join listing l on l.id = x.listing_id
            where x.kind = 'remove_my_page' and x.handled_at is null order by x.created_at`,
      )),
      ...(await some(
        "suggestion",
        sql`select x.id as ref, x.name, x.address as what, x.created_at as since from listing_suggestion x
            where x.handled_at is null order by x.created_at`,
      )),
      ...(await some(
        "concern",
        sql`select x.id as ref, r.name, x.kind as what, x.created_at as since, r.timezone as "timeZone"
            from concern_report x join roastery r on r.id = x.roastery_id
            where x.handled_at is null order by (x.kind = 'food_safety') desc, x.created_at`,
      )),
      ...(await some(
        "disagreement",
        sql`select x.id as ref, r.name, o.number, x.reason as what, x.amount_cents as cents,
              x.roastery_disagreed_at as since, r.timezone as "timeZone"
            from problem_report x join orders o on o.id = x.order_id join roastery r on r.id = o.roastery_id
            where x.status = 'approved' and x.roastery_disagreed_at is not null and x.shop_settled_at is null order by x.roastery_disagreed_at`,
      )),
      ...(await some(
        "boxes",
        sql`select 'boxes' as ref, count(*)::int as count, sum(worth_cents) as cents,
              (min(send_until))::timestamp at time zone ${zone} as until
            from carrier_claim where sent_at is null and can_send_from <= ${today} and send_until >= ${today}
            having count(*) > 0`,
      )),
      ...(await townsNobodyLookedUp(trx, today)).map((what) => ({
        ...empty,
        kind: "tax_towns" as const,
        ref: "cities",
        what,
      })),
      ...(await some(
        "look",
        sql`select r.slug as ref, r.name, a.granted_at as since, a.until_at as until, r.timezone as "timeZone"
            from support_access a join roastery r on r.id = a.roastery_id
            where a.revoked_at is null and a.until_at > ${at} order by a.granted_at`,
      )),
    ];
  }
  /** One line for all of them: "Chicago and Evanston". Without a rate a shop there cannot open or file. */
  async function townsNobodyLookedUp(trx: Scoped, today: PlainDate): Promise<string[]> {
    const { open, rates } = await makeTx(trx, { kind: "system" }, clock, secrets).reminders.towns();
    const towns = townsToLookUp(rates, open, today).map((t) => t.town);
    return towns.length > 0 ? [towns.sort().join(", ")] : [];
  }
  return {
    ...paymentPages(deps),
    ...customerPages(deps),
    ...letterPages(deps),
    // ---- 10.1 Overview -----------------------------------------------------------------------------

    /** How much waits behind each line of the menu. */
    menu: () =>
      read(async (trx, at) => {
        const today = localTime(at, OUR_TIME_ZONE).day;
        const markets = await trx
          .selectFrom("market")
          .select("name")
          .where("status", "=", "live")
          .orderBy("created_at")
          .execute();
        const counts = await oneOf(
          trx,
          sql<{
            problems: number;
            messages: number;
            listings: number;
            roasteries: number;
            businesses: number;
          }>`
            select
              (select count(*) from problem_report where status in ${WITH_US})::int
                + (select count(*) from problem_report
                   where status = 'approved' and roastery_disagreed_at is not null and shop_settled_at is null)::int
                + (select count(*) from bank_dispute d where ${DISPUTE_IS_OPEN})::int as problems,
              (select count(*) from support_thread where status = 'open')::int
                + (select count(*) from listing_report where handled_at is null and kind <> 'remove_my_page')::int
                + (select count(*) from concern_report where handled_at is null)::int as messages,
              (select count(*) from listing_claim c where ${CLAIM_WITH_US})::int
                + (select count(*) from page_change where status = 'waiting')::int
                + (select count(*) from listing_suggestion where handled_at is null)::int
                + (select count(*) from listing_report where handled_at is null and kind = 'remove_my_page')::int
                as listings,
              (select count(distinct roastery_id) from (
                 select roastery_id from opening_check where answer is null
                 union all select l.roastery_id from roastery_license l where l.status = 'pending' and not exists (
                   select 1 from prepared_shop t where t.roastery_id = l.roastery_id and t.opened_at is null)) x)::int
                as roasteries,
              (select count(*) from ${unpaidInvoices(today)} b)::int as businesses`,
        );
        return {
          place: markets.length === 1 ? (markets[0]?.name ?? "") : "All cities",
          answerHours: await ourAnswerHours(trx),
          counts,
        };
      }),

    day: () =>
      read(async (trx, at) => {
        const zone = await zoneOf(trx);
        const today = localTime(at, zone).day;
        const midnight = atLocal(today, 0, zone);
        const weekAgo = new Date(at.getTime() - 7 * DAY);
        const sums = await oneOf(
          trx,
          sql<{ today: number; week: number; coffee: number; shops: number; fees: number }>`
            select count(*) filter (where placed_at >= ${midnight})::int as today,
              count(*)::int as week,
              coalesce(sum(subtotal_cents), 0) as coffee,
              count(distinct roastery_id)::int as shops,
              coalesce(sum(fee_cents), 0) as fees
            from orders
            where placed_at > ${weekAgo} and not is_test and status not in ('draft', 'cancelled')
              and replaces_order_id is null`,
        );
        const late = await oneOf(
          trx,
          sql<{ late: number; of: number }>`
            select count(*) filter (where failed or kept_at > due or (kept_at is null and due < ${at}
                                      and status not in ('refunded', 'expired')))::int as late,
              count(*)::int as "of"
            from ${PROMISES} p where placed_at > ${weekAgo}`,
        );
        const mail = await oneOf(
          trx,
          sql<{ sent: number; bounced: number }>`
            select count(*)::int as sent, count(bounced_at)::int as bounced
            from message_sent where created_at > ${weekAgo} and channel = 'email'`,
        );
        const silent = await rowsOf(
          trx,
          sql<{ what: string }>`
            select what from trouble where at > ${new Date(at.getTime() - 600_000)} and what <> ${US}
            group by what having count(*) > 3`,
        );
        const broken = await oneOf(
          trx,
          sql<{ n: number }>`select count(*)::int as n from mistake where fixed_at is null`,
        );
        const payouts = await oneOf(
          trx,
          sql<{ ready: number; cents: number }>`
            select count(*) filter (where cents > 0)::int as ready,
                   coalesce(sum(cents) filter (where cents > 0), 0) as cents
            from (select a.roastery_id, sum(p.amount_cents) * -1 as cents
                  from posting p join journal_entry j on j.id = p.journal_entry_id
                  join account a on a.id = p.account_id
                  left join order_transfer t on t.order_id = j.order_id
                  -- What belongs to no order, a paid invoice for one, goes along with the next payout.
                  where a.code = 'roastery_payable' and p.payout_id is null
                    and (t.released_at is not null or j.order_id is null)
                  group by 1) x`,
        );
        const off = await rowsOf(trx, sql<{ key: string }>`select key from switch where not enabled`);
        return {
          today,
          timeZone: zone,
          orders: { today: sums.today, week: sums.week },
          sold: { cents: sums.coffee, shops: sums.shops },
          commission: {
            cents: sums.fees,
            bps: sums.coffee > 0 ? Math.round((sums.fees * 10_000) / sums.coffee) : null,
          },
          late,
          needs: await needsOf(trx, at, zone),
          mail,
          silent: silent.map((s) => s.what),
          mistakes: broken.n,
          off: off.map((s) => s.key),
          payouts: { ...payouts, day: payoutDay(addDays(today, -7)) },
        };
      }),
  };
}
