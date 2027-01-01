import {
  addDays,
  allowedActions,
  atLocal,
  BROWSERS_BEFORE_WE_HEAR,
  type Clock,
  disputeNow,
  localTime,
  NotFound,
  type OrderNow,
  type OrderRecord,
  OUR_TIME_ZONE,
  type PlainDate,
  type ProblemKind,
  payoutDay,
  REPORTS_COUNT_DAYS,
  type ReportForUs,
  reportForUs,
  type Secrets,
  STOP_LATE_DAYS,
  type TalkNow,
  talkNow,
  townsToLookUp,
} from "@eightblocks/core";
import { type RawBuilder, sql } from "kysely";
import { type Scoped, withLook } from "../actor";
import { ourAnswerHours } from "../cities";
import { knownCustomer } from "../customer";
import type { Database } from "../database";
import { DISPUTE_IS_OPEN, REPORT_IS_OPEN } from "../open-matters";
import { reportFacts } from "../report-now";
import { asSystem } from "../roles";
import { isAbout } from "../stopped";
import { US } from "../stores/mistakes";
import { talksNow } from "../talk-now";
import { makeTx } from "../unit";
import { ON_BILLS } from "./ours-businesses";
import { pointsNow } from "./points";
import { regularsOf } from "./regular";

// What our own pages show of the day (Web 10.1 to 10.4, 10.20, 10.21, 10.26). It reads everything except the numbers of an
// owner: the database gives us no right to those.

export interface OursPageDeps {
  readonly database: Database;
  readonly clock: Clock;
  readonly secrets: Secrets;
}

export type PaymentState =
  "problem" | "new" | "roasting" | "ready" | "shipped" | "done" | "refunded" | "cancelled";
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

/** A paid order with its promise, and when the promise was kept: ready on the shelf, or with the mail. */
export const PROMISES = sql`(
  select o.id, o.roastery_id, o.number, o.status, o.fulfillment, o.placed_at,
         case when o.fulfillment = 'pickup' then rr.pickup_from
              else (o.leaves_on + 1)::timestamp at time zone r.timezone end as due,
         e.at as kept_at,
         exists (select 1 from refund f where f.order_id = o.id and f.reason in ('cannot_make', 'moved')) as failed
  from orders o
  join roastery r on r.id = o.roastery_id
  left join roast rr on rr.id = o.roast_id
  left join lateral (
    select min(occurred_at) as at from order_event
    where order_id = o.id and kind in ('ready', 'handed_over', 'shipped', 'delivered')
  ) e on true
  where o.status not in ('draft', 'cancelled') and not o.is_test
)`;

/** Payments as one line each, with what they need most. What belongs to one is put together only for those that are asked for. */
const PAYMENTS = sql`(
  select c.id, 'EB-' || c.number as number, c.paid_at, c.total_cents, c.card_last4, c.user_id, c.customer_id,
         lower(k.email::text) as email, coalesce(nullif(u.name, ''), x.name, '') as name, x.shops, x.slugs, x.numbers, x.state
  from checkout c
  cross join lateral (
    select min(coalesce(o.pickup_name, o.ship_to ->> 'recipient')) as name,
           array_agg(distinct r.name) as shops, array_agg(distinct r.slug) as slugs, array_agg(o.number) as numbers,
           case
             when bool_or(exists (select 1 from problem_report p where p.order_id = o.id and p.status in ${REPORT_IS_OPEN}))
               then 'problem'
             when bool_or(o.status = 'placed') then 'new'
             when bool_or(o.status in ('scheduled', 'roasted')) then 'roasting'
             when bool_or(o.status = 'ready') then 'ready'
             when bool_or(o.status = 'shipped') then 'shipped'
             when bool_or(o.status in ('fulfilled', 'expired')) then 'done'
             when bool_or(o.status = 'refunded') then 'refunded'
             else 'cancelled' end as state
    from orders o join roastery r on r.id = o.roastery_id
    where o.checkout_id = c.id and o.status <> 'draft' and not o.is_test
    having count(*) > 0) x
  left join auth_user u on u.id = c.user_id
  left join customer k on k.id = c.customer_id
  where c.status = 'paid' and c.paid_at is not null
)`;
/** Payments with a problem that is not over. */
const WITH_A_PROBLEM = sql`(select o.checkout_id from problem_report x join orders o on o.id = x.order_id where x.status in ${REPORT_IS_OPEN})`;
interface PaymentRow {
  readonly id: string;
  readonly number: string;
  readonly paid_at: Date;
  readonly total_cents: number;
  readonly name: string;
  readonly shops: string[];
  readonly state: PaymentState;
}

interface PaymentOrder {
  readonly order: OrderRecord;
  readonly state: OrderNow;
  readonly paid: number;
  readonly refunded: number;
  /** What could still go back to the card. */
  readonly left: number;
  readonly plan: string;
  readonly bps: number;
  readonly tracking: string | null;
  readonly newBagFor: string | null;
  readonly shipTo: string | null;
  readonly name: string;
  readonly reports: { readonly id: string; readonly kind: ProblemKind; readonly state: ReportForUs }[];
}

const PER_PAGE = 30;
/** Letters that somebody typed into a search, as they are. */
const like = (q: string): string => `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

export function makeOursDayPages({ database, clock, secrets }: OursPageDeps) {
  const now = () => clock.now();
  const read = <T>(work: (trx: Scoped, at: Date) => Promise<T>): Promise<T> =>
    withLook(database, { kind: "system" }, (trx) => asSystem(trx, () => work(trx, now())));
  const rowsOf = async <T>(trx: Scoped, query: RawBuilder<T>): Promise<T[]> =>
    (await query.execute(trx)).rows;
  const oneOf = async <T>(trx: Scoped, query: RawBuilder<T>): Promise<T> =>
    (await query.execute(trx)).rows[0] as T;
  const zoneOf = async (trx: Scoped): Promise<string> =>
    (await trx.selectFrom("market").select("timezone").orderBy("created_at").limit(1).executeTakeFirst())
      ?.timezone ?? OUR_TIME_ZONE;

  const paymentLine = (p: PaymentRow) => ({
    number: p.number,
    name: p.name,
    shops: p.shops,
    paid: p.total_cents,
    state: p.state,
    paidAt: p.paid_at,
  });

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

    // ---- 10.2 All orders ---------------------------------------------------------------------------

    payments: (o: {
      readonly q?: string | undefined;
      readonly shop?: string | undefined;
      readonly state?: PaymentState | undefined;
      readonly from: number;
    }) =>
      read(async (trx) => {
        const shops = await trx
          .selectFrom("roastery")
          .select(["slug", "name"])
          .where("status", "in", ["active", "paused", "offboarded"])
          .orderBy("name")
          .execute();
        const q = o.q?.trim() ?? "";
        const digits = q.replace(/\D/g, "");
        // Everybody who could be meant first, in one pass. What is shown of them decides then.
        const found = q
          ? sql`p.id in (
                select o.checkout_id from orders o where o.number ilike ${like(q)} or o.pickup_name ilike ${like(q)}
                  or o.ship_to ->> 'recipient' ilike ${like(q)}
                union select c.id from checkout c left join customer k on k.id = c.customer_id
                left join auth_user u on u.id = c.user_id
                where k.email::text ilike ${like(q)} or u.name ilike ${like(q)} or 'EB-' || c.number ilike ${like(q)}
                  or (${digits.length === 4} and c.card_last4 = ${digits}))
              and (p.number ilike ${like(q)} or p.name ilike ${like(q)} or p.email like ${like(q.toLowerCase())}
                 or exists (select 1 from unnest(p.numbers) n where n ilike ${like(q)})
                 or (${digits.length === 4} and p.card_last4 = ${digits}))`
          : sql`true`;
        const asked = sql`${found} and (${o.shop ?? null}::text is null or ${o.shop ?? null} = any (p.slugs))
              and (${o.state ?? null}::text is null or p.state = ${o.state ?? null})`;
        const most = o.from + PER_PAGE + 1;
        const rows = await rowsOf(
          trx,
          sql<PaymentRow>`
            select * from (
              (select p.*, 1 as part from ${PAYMENTS} p where p.id in ${WITH_A_PROBLEM} and ${asked})
              union all
              (select p.*, 2 from ${PAYMENTS} p where p.id not in ${WITH_A_PROBLEM} and ${asked}
               order by p.paid_at desc, p.id limit ${most})
            ) p order by p.part, p.paid_at desc, p.id offset ${o.from} limit ${PER_PAGE + 1}`,
        );
        return { shops, payments: rows.slice(0, PER_PAGE).map(paymentLine), more: rows.length > PER_PAGE };
      }),

    // ---- 10.3 One payment, two orders --------------------------------------------------------------

    payment: (number: string) =>
      read(async (trx, at) => {
        const n = /^(?:EB-?)?(\d{1,9})/i.exec(number)?.[1];
        const c = n
          ? await trx
              .selectFrom("checkout as c")
              .leftJoin("auth_user as u", "u.id", "c.user_id")
              .selectAll("c")
              .leftJoin("customer as k", "k.id", "c.customer_id")
              .select(["u.name as user_name", "k.email"])
              .where("c.number", "=", Number(n))
              .where("c.status", "=", "paid")
              .executeTakeFirst()
          : undefined;
        if (!c?.paid_at) throw new NotFound("payment");
        const tx = makeTx(trx, { kind: "system" }, clock, secrets);
        const ids = await trx
          .selectFrom("orders as o")
          .leftJoin("orders as first", "first.id", "o.replaces_order_id")
          .select(["o.id", "o.fee_bps", "o.fee_snapshot", "o.tracking_number", "first.number as new_bag_for"])
          .where("o.checkout_id", "=", c.id)
          .where("o.status", "!=", "draft")
          .orderBy("o.number")
          .execute();
        if (ids.length === 0) throw new NotFound("payment");
        const plans = new Map(
          (await trx.selectFrom("fee_plan").select(["code", "name"]).execute()).map((p) => [p.code, p.name]),
        );
        const refunds = await trx
          .selectFrom("refund")
          .select([
            "id",
            "order_id",
            "amount_cents",
            "reason",
            "created_at",
            "created_by",
            "came_back_at",
            "other_way_at",
            "other_way_by",
            "other_way_how",
          ])
          .where(
            "order_id",
            "in",
            ids.map((o) => o.id),
          )
          .orderBy("created_at")
          .execute();
        const reports = await trx
          .selectFrom("problem_report")
          .select(["id", "order_id", "reason"])
          .where(
            "order_id",
            "in",
            ids.map((o) => o.id),
          )
          .orderBy("created_at")
          .execute();
        const factsOf = await reportFacts(
          trx,
          reports.map((r) => r.id),
        );
        const orders: PaymentOrder[] = [];
        for (const row of ids) {
          const o = await tx.orders.get({ id: row.id });
          const given = o.newBag ? null : await tx.refunds.given(o.id);
          const refunded = refunds.filter((r) => r.order_id === o.id).reduce((s, r) => s + r.amount_cents, 0);
          const paid = o.newBag ? 0 : o.coffee - o.ours + o.shipping + o.tax;
          const code = (row.fee_snapshot as { planCode?: string } | null)?.planCode ?? "";
          const ship = o.shipTo;
          orders.push({
            order: o,
            state: await tx.orders.stateOf(o),
            paid,
            refunded,
            left:
              given && allowedActions(o, "us", at).includes("refund_part") ? Math.max(0, paid - refunded) : 0,
            plan: plans.get(code) ?? code,
            bps: row.fee_bps,
            tracking: row.tracking_number,
            newBagFor: row.new_bag_for,
            shipTo: ship
              ? [ship.street, ship.unit, `${ship.city}, ${ship.region} ${ship.postalCode}`]
                  .filter(Boolean)
                  .join(", ")
              : null,
            // A gift stands here with the name of whoever gets the box. Who paid it is the customer beside it.
            name: o.gift?.to || o.pickupName || ship?.recipient || "",
            reports: reports
              .filter((r) => r.order_id === o.id)
              .map((r) => ({ id: r.id, kind: r.reason, state: reportForUs(factsOf(r.id)) })),
          });
        }
        const zone = orders[0]?.order.shop.timeZone ?? OUR_TIME_ZONE;
        const events = await rowsOf(
          trx,
          sql<{
            at: Date;
            kind: string;
            number: string;
            actor_kind: string;
            by: string | null;
            note: string | null;
            proof: string | null;
          }>`
            select e.occurred_at as at, e.kind, o.number, e.actor_kind,
              nullif(split_part(coalesce(nullif(u.name, ''), u.email, ''), ' ', 1), '') as by, e.note, e.proof
            from order_event e join orders o on o.id = e.order_id
            left join auth_user u on u.id = e.actor_user_id and e.actor_kind = 'roastery_member'
            where o.checkout_id = ${c.id} order by e.occurred_at, e.id`,
        );
        const mails = await rowsOf(
          trx,
          sql<{
            at: Date;
            template: string;
            /** Null when the customer is forgotten. */
            recipient: string | null;
            number: string | null;
            bounced: boolean;
          }>`
            select m.created_at as at, m.template, m.recipient, o.number, m.bounced_at is not null as bounced
            from message_sent m join orders o on o.id = m.order_id
            where o.checkout_id = ${c.id} and m.channel = 'email' order by m.created_at, m.id`,
        );
        const email = (c.email ?? "").toLowerCase();
        const numberOf = (orderId: string) =>
          orders.find((o) => o.order.id === orderId)?.order.number ?? null;
        const history = [
          {
            at: c.paid_at,
            what: "paid",
            order: null,
            by: null,
            detail: [c.card_brand, c.card_last4].filter(Boolean).join(" ") || null,
            cents: c.total_cents,
          },
          ...events
            .filter((e) => e.kind !== "placed" && e.kind !== "customer_notified" && e.kind !== "refunded")
            .map((e) => ({
              at: e.at,
              what: e.kind,
              order: e.number,
              by: e.actor_kind === "customer" ? "customer" : e.by,
              detail: e.proof ?? e.note,
              cents: null,
            })),
          ...refunds.map((r) => ({
            at: r.created_at,
            what: "refund",
            order: numberOf(r.order_id),
            by: r.created_by.includes("@") ? r.created_by : null,
            detail: r.reason,
            cents: r.amount_cents,
          })),
          ...refunds.flatMap((r) => {
            const about = { order: numberOf(r.order_id), cents: r.amount_cents };
            return [
              ...(r.came_back_at
                ? [{ ...about, at: r.came_back_at, what: "refund_back", by: null, detail: null }]
                : []),
              ...(r.other_way_at
                ? [
                    {
                      ...about,
                      at: r.other_way_at,
                      what: "refund_other_way",
                      by: r.other_way_by,
                      detail: r.other_way_how,
                    },
                  ]
                : []),
            ];
          }),
          ...mails.map((m) => ({
            at: m.at,
            what: m.bounced ? "email_bounced" : "email",
            order: m.number,
            by: m.recipient?.toLowerCase() === email ? null : m.recipient,
            detail: m.template,
            cents: null,
          })),
        ].sort((a, b) => a.at.getTime() - b.at.getTime());
        const person = { userId: c.user_id, email };
        const about = await briefOf(trx, person, zone);
        const talks = await trx
          .selectFrom("support_thread")
          .select("id")
          .where(
            "order_id",
            "in",
            ids.map((o) => o.id),
          )
          .orderBy("last_line_at", "desc")
          .execute();
        const stateOf = await talksNow(
          trx,
          talks.map((t) => t.id),
          at,
        );
        const dispute = await trx
          .selectFrom("bank_dispute")
          .select(["id", "status", "answered_at", "respond_by", "cost_on"])
          .where("checkout_id", "=", c.id)
          .orderBy("created_at", "desc")
          .limit(1)
          .executeTakeFirst();
        return {
          number: `EB-${c.number}`,
          paidAt: c.paid_at,
          timeZone: zone,
          today: localTime(at, zone).day,
          card: c.card_last4 ? `${c.card_brand ?? "card"} ${c.card_last4}` : null,
          total: c.total_cents,
          orders,
          customer: {
            id: c.user_id ?? `guest-${c.id}`,
            name: c.user_name || orders[0]?.order.pickupName || orders[0]?.name || "",
            email: email || null,
            hasAccount: c.user_id !== null,
            ...about,
            emailFails: mails.some((m) => m.bounced && m.recipient?.toLowerCase() === email),
          },
          history,
          talks: talks.map(({ id }) => ({ id, state: stateOf(id) })),
          dispute: dispute
            ? {
                id: dispute.id,
                state: disputeNow({
                  status: dispute.status,
                  answeredAt: dispute.answered_at,
                  respondBy: dispute.respond_by,
                  costOn: dispute.cost_on,
                }),
              }
            : null,
          cameBack: refunds.flatMap((r) =>
            r.came_back_at && !r.other_way_at
              ? [
                  {
                    id: r.id,
                    order: numberOf(r.order_id) ?? "",
                    cents: r.amount_cents,
                    at: r.came_back_at,
                  },
                ]
              : [],
          ),
        };
      }),

    // ---- 10.20 Customers ---------------------------------------------------------------------------

    customers: (q: string | undefined) =>
      read(async (trx, at) => {
        const words = q?.trim() ?? "";
        const zone = await zoneOf(trx);
        const rows = await rowsOf(
          trx,
          sql<{
            user_id: string | null;
            guest: string | null;
            name: string;
            email: string;
            orders: number;
            last: Date | null;
          }>`
            with paid as (
              select c.id, c.customer_id, c.paid_at from checkout c
              where c.status = 'paid' and c.customer_id is not null
                and exists (select 1 from orders o where o.checkout_id = c.id and o.status <> 'draft' and not o.is_test)
            ),
            who as (${
              words
                ? sql`
                select k.id from customer k left join auth_user u on u.id = k.user_id
                where k.email::text ilike ${like(words)} or u.name ilike ${like(words)}
                union select o.customer_id from orders o where o.number ilike ${like(words)} or o.pickup_name ilike ${like(words)}
                  or o.ship_to ->> 'recipient' ilike ${like(words)}`
                : sql`select customer_id as id from paid group by 1 order by max(paid_at) desc limit 40`
            })
            select k.user_id, x.guest, coalesce(nullif(u.name, ''), n.name, '') as name, lower(k.email::text) as email,
              x.orders, x.last
            from who join customer k on k.id = who.id
            left join auth_user u on u.id = k.user_id
            cross join lateral (
              select count(*)::int as orders, max(p.paid_at) as last, (array_agg(p.id order by p.paid_at desc))[1] as guest
              from paid p where p.customer_id = k.id) x
            left join lateral (
              select coalesce(o.pickup_name, o.ship_to ->> 'recipient') as name from orders o
              where o.customer_id = k.id and o.status <> 'draft' and not o.is_test order by o.placed_at desc limit 1) n on true
            where x.orders > 0 or k.user_id is not null
            order by last desc nulls last, email limit 40`,
        );
        const people = rows.map((r) => ({
          id: r.user_id ?? `guest-${r.guest}`,
          name: r.name,
          email: r.email,
          hasAccount: r.user_id !== null,
          orders: r.orders,
          lastOn: r.last ? localTime(r.last, zone).day : null,
        }));
        return { today: localTime(at, zone).day, people };
      }),

    customer: (id: string) =>
      read(async (trx, at) => {
        const tx = makeTx(trx, { kind: "system" }, clock, secrets);
        const person = await tx.ourCustomers.person(id);
        if (!person) throw new NotFound("customer");
        const zone = await zoneOf(trx);
        const user = person.userId
          ? await trx
              .selectFrom("auth_user")
              .select(["name", "created_at"])
              .where("id", "=", person.userId)
              .executeTakeFirstOrThrow()
          : null;
        const isTheirs = sql`p.customer_id = ${knownCustomer(person)}`;
        const payments = await rowsOf(
          trx,
          sql<PaymentRow>`select * from ${PAYMENTS} p where ${isTheirs} order by p.paid_at desc limit 20`,
        );
        const sums = await oneOf(
          trx,
          sql<{ n: number; cents: number; first: Date | null }>`
            select count(*)::int as n, coalesce(sum(total_cents), 0) as cents, min(paid_at) as first
            from ${PAYMENTS} p where ${isTheirs}`,
        );
        const back = await oneOf(
          trx,
          sql<{ cents: number }>`
            select coalesce(sum(f.amount_cents), 0) as cents from refund f join orders o on o.id = f.order_id
            join ${PAYMENTS} p on p.id = o.checkout_id where ${isTheirs}`,
        );
        const ways = person.userId
          ? await rowsOf(
              trx,
              sql<{ way: "google" | "apple" | "passkey" }>`
                select distinct provider_id as way from auth_account
                where user_id = ${person.userId} and provider_id in ('google', 'apple')
                union select 'passkey' where exists (select 1 from auth_passkey where user_id = ${person.userId})`,
            )
          : [];
        const brought = await rowsOf(
          trx,
          sql<{ shop: string; by: "platform" | "roastery" }>`
            select shop, by from (
              select distinct on (r.id) r.name as shop, o.acquisition as by
              from orders o join ${PAYMENTS} p on p.id = o.checkout_id join roastery r on r.id = o.roastery_id
              where ${isTheirs} and o.status <> 'draft' order by r.id, o.placed_at) x
            order by shop`,
        );
        const stop = await trx
          .selectFrom("account_stop as s")
          .select(["s.stopped_at", "s.stopped_by", "s.because"])
          .where(isAbout(person, secrets))
          .executeTakeFirst();
        const worksAt = person.userId
          ? await trx
              .selectFrom("roastery_member as m")
              .innerJoin("roastery as r", "r.id", "m.roastery_id")
              .select(["r.slug", "r.name", "m.role"])
              .where("m.user_id", "=", person.userId)
              .where("m.role", "!=", "device")
              .orderBy("r.name")
              .execute()
          : [];
        const bounced = await trx
          .selectFrom("message_sent")
          .select("id")
          .where("recipient", "=", person.email)
          .where("bounced_at", "is not", null)
          .limit(1)
          .executeTakeFirst();
        const about = await briefOf(trx, person, zone);
        const first =
          user?.created_at && sums.first && user.created_at > sums.first
            ? sums.first
            : (user?.created_at ?? sums.first);
        return {
          id,
          name: user?.name || payments[0]?.name || "",
          email: person.email,
          hasAccount: person.userId !== null,
          since: first ? localTime(first, zone).day : null,
          today: localTime(at, zone).day,
          timeZone: zone,
          signsInWith: person.userId ? (["code", ...ways.map((w) => w.way)] as const) : [],
          points: person.userId ? await pointsNow(trx, person.userId, at) : null,
          reports: { last90: about.reports, refunded: about.refunded },
          broughtBy: brought,
          spent: sums.cents - back.cents,
          emailFails: bounced !== undefined,
          stop: stop ? { at: stop.stopped_at, by: stop.stopped_by, because: stop.because } : null,
          worksAt,
          orders: payments.map(paymentLine),
          ordersInAll: sums.n,
          regular: person.userId ? await regularsOf(trx, person.userId) : [],
        };
      }),

    // ---- 10.21 Messages ----------------------------------------------------------------------------

    letters: (done: boolean) =>
      read(async (trx, at) => {
        const zone = await zoneOf(trx);
        const rows = await rowsOf(trx, sql<LetterRow>`${lettersWhere(done)} limit 60`);
        const stateOf = await lettersNow(trx, rows, zone, at);
        const open = await oneOf(
          trx,
          sql<{ n: number }>`select count(*)::int as n from (${lettersWhere(false)}) x`,
        );
        return {
          today: localTime(at, zone).day,
          timeZone: zone,
          open: open.n,
          letters: rows.map((r) => letterLine(r, stateOf(r))),
        };
      }),

    letter: (kind: "talk" | "listing" | "concern", id: string) =>
      read(async (trx, at) => {
        const zone = await zoneOf(trx);
        const [row] = await rowsOf(
          trx,
          sql<LetterRow>`select * from (${lettersWhere(null)}) x where kind = ${kind} and id = ${id}`,
        );
        if (!row) throw new NotFound("letter");
        const lines =
          kind === "talk"
            ? await trx
                .selectFrom("support_message")
                .select(["author", "body", "created_at as at"])
                .where("thread_id", "=", id)
                .orderBy("id")
                .execute()
            : [
                ...(row.says ? [{ author: "customer" as const, body: row.says, at: row.at }] : []),
                ...(row.answer && row.done_at
                  ? [{ author: "us" as const, body: row.answer, at: row.done_at }]
                  : []),
              ];
        const tx = makeTx(trx, { kind: "system" }, clock, secrets);
        const orderIds = row.order_id
          ? [row.order_id]
          : row.user_id || row.email
            ? (
                await rowsOf(
                  trx,
                  sql<{ id: string }>`
                    select o.id from orders o join ${PAYMENTS} p on p.id = o.checkout_id
                    where p.customer_id = ${knownCustomer({ userId: row.user_id, email: row.email })}
                      and o.status in ('placed', 'scheduled', 'roasted', 'ready', 'shipped')
                    order by o.placed_at desc limit 3`,
                )
              ).map((o) => o.id)
            : [];
        const knows = [];
        for (const orderId of orderIds) {
          const o = await tx.orders.get({ id: orderId });
          const open = new Set(o.shop.hours.map((h) => h.weekday));
          knows.push({
            number: o.number,
            coffee: o.items.map((i) => i.name).join(", "),
            shop: o.shop.name,
            state: await tx.orders.stateOf(o),
            get: o.fulfillment,
            roastOn: o.roastOn,
            pickupFrom: o.pickupFrom,
            holdUntil: o.holdUntil,
            arrives: o.arrives,
            closedOn: [0, 1, 2, 3, 4, 5, 6].filter((d) => !open.has(d)),
          });
        }
        const answers = await trx
          .selectFrom("saved_answer")
          .select(["id", "about", "body"])
          .orderBy("times_used", "desc")
          .orderBy("about")
          .execute();
        const paidBy = row.order_id
          ? await trx
              .selectFrom("orders as o")
              .innerJoin("checkout as c", "c.id", "o.checkout_id")
              .select(["c.id", "c.user_id"])
              .where("o.id", "=", row.order_id)
              .executeTakeFirst()
          : null;
        return {
          ...letterLine(row, (await lettersNow(trx, [row], zone, at))(row)),
          today: localTime(at, zone).day,
          timeZone: zone,
          customerId: row.user_id ?? (paidBy ? (paidBy.user_id ?? `guest-${paidBy.id}`) : null),
          email: row.email,
          about: row.about,
          listing: row.listing ? { slug: row.listing, name: row.listing_name ?? "" } : null,
          shop: row.shop ? { slug: row.shop, name: row.shop_name ?? "" } : null,
          lines,
          knows,
          answers,
        };
      }),

    answers: () =>
      read((trx) =>
        trx
          .selectFrom("saved_answer")
          .select(["id", "about", "body", "times_used as used"])
          .orderBy("times_used", "desc")
          .orderBy("about")
          .execute(),
      ),
  };

  /** What stands about a person next to an order, and on their own page. */
  async function briefOf(
    trx: Scoped,
    person: { readonly userId: string | null; readonly email: string },
    zone: string,
  ) {
    const isTheirs = sql`p.customer_id = ${knownCustomer(person)}`;
    const row = await oneOf(
      trx,
      sql<{ orders: number; first: Date | null; reports: number; refunded: number; stopped: boolean }>`
        select count(distinct p.id)::int as orders, min(p.paid_at) as first,
          count(x.id) filter (where x.created_at > ${new Date(now().getTime() - REPORTS_COUNT_DAYS * DAY)})::int as reports,
          count(x.id) filter (where x.created_at > ${new Date(now().getTime() - REPORTS_COUNT_DAYS * DAY)}
            and exists (select 1 from refund f where f.problem_report_id = x.id))::int as refunded,
          exists (select 1 from account_stop s where ${isAbout(person, secrets)}) as stopped
        from ${PAYMENTS} p join orders o on o.checkout_id = p.id left join problem_report x on x.order_id = o.id
        where ${isTheirs}`,
    );
    return {
      orders: row.orders,
      firstOn: row.first ? localTime(row.first, zone).day : null,
      reports: row.reports,
      refunded: row.refunded,
      isStopped: row.stopped,
    };
  }
}

interface LetterRow {
  readonly kind: "talk" | "listing" | "concern";
  readonly id: string;
  readonly name: string | null;
  readonly says: string | null;
  readonly number: string | null;
  readonly at: Date;
  readonly asked_at: Date;
  readonly status: "open" | "answered" | "closed";
  readonly user_id: string | null;
  readonly email: string | null;
  readonly order_id: string | null;
  readonly about: string | null;
  readonly listing: string | null;
  readonly listing_name: string | null;
  readonly shop: string | null;
  readonly shop_name: string | null;
  readonly answer: string | null;
  readonly done_at: Date | null;
}

/** Conversations, reports about a page and concerns, in one list. null: all of them. */
function lettersWhere(done: boolean | null): RawBuilder<LetterRow> {
  const only = done === null ? sql`true` : done ? sql`x.status <> 'open'` : sql`x.status = 'open'`;
  return sql<LetterRow>`
    select x.* from (
      select 'talk' as kind, t.id, coalesce(nullif(u.name, ''), o.pickup_name, o.ship_to ->> 'recipient', t.email::text) as name,
        (select m.body from support_message m where m.thread_id = t.id and left(m.body, 1) <> '#'
         order by (m.author = 'customer') desc, m.id desc limit 1) as says,
        o.number, t.last_line_at as at,
        coalesce((select max(m.created_at) from support_message m where m.thread_id = t.id and m.author = 'customer'),
                 t.created_at) as asked_at,
        t.status, t.user_id, coalesce(u.email, t.email::text, k.email::text) as email, t.order_id, t.about,
        null as listing, null as listing_name, r.slug as shop, r.name as shop_name, null as answer, t.solved_at as done_at
      from support_thread t
      left join auth_user u on u.id = t.user_id
      left join orders o on o.id = t.order_id
      left join customer k on k.id = o.customer_id
      left join roastery r on r.id = coalesce(t.roastery_id, o.roastery_id)
      union all
      select 'listing', x.id, l.name, x.body, null, x.created_at, x.created_at,
        case when x.handled_at is null then 'open' else 'closed' end, null, x.email::text, null, x.kind,
        l.slug, l.name, null, null, x.answer, x.handled_at
      from listing_report x join listing l on l.id = x.listing_id where x.kind <> 'remove_my_page'
      union all
      select 'concern', x.id, r.name, x.body, null, x.created_at, x.created_at,
        case when x.handled_at is null then 'open' else 'closed' end, null, x.email::text, null, x.kind,
        null, null, r.slug, r.name, x.answer, x.handled_at
      from concern_report x join roastery r on r.id = x.roastery_id
    ) x where ${only}
    order by ${done === true ? sql`x.at desc` : sql`x.asked_at`}, x.id`;
}

/** How each of them stands. A report about a page and a concern are like a conversation in which nobody writes a second time. */
async function lettersNow(trx: Scoped, rows: readonly LetterRow[], timeZone: string, now: Date) {
  const talks = rows.filter((r) => r.kind === "talk").map((r) => r.id);
  const stateOf = await talksNow(trx, talks, now);
  const answerHours = await ourAnswerHours(trx);
  const once = { solvedAt: null, wasAllRight: null, timeZone, answerHours };
  return (r: LetterRow): TalkNow =>
    r.kind === "talk"
      ? stateOf(r.id)
      : talkNow(
          { ...once, status: r.status, startedAt: r.at, askedAt: r.at, lastAt: r.done_at ?? r.at },
          now,
        );
}

const letterLine = (r: LetterRow, state: TalkNow) => ({
  kind: r.kind,
  id: r.id,
  name: r.name ?? "",
  says: r.says ?? "",
  number: r.number,
  at: r.asked_at,
  state,
});
