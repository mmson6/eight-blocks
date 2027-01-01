import {
  addDays,
  answerBy,
  type ExcusedBecause,
  localTime,
  oldestExcuse,
  type PlainDate,
  type ProblemKind,
  type Standing,
  type Stands,
} from "@eightblocks/core";
import { type RawBuilder, sql } from "kysely";
import { type OursPageDeps, oursBase } from "./ours-base";

export type Payer = "roastery" | "platform" | "carrier" | "customer" | "nobody";

/** What the business plan sets aside for problems: 1.5% of the coffee sold. */
export const PROBLEM_PLAN_BPS = 150;

/** Under so many orders in a month the rate of a roastery says nothing. */
export const RATE_FROM = 20;

export const MONTH = 30;

/** Between nine and five, Monday to Friday. A question of the night is not ten hours late in the morning. */
function workingMinutes(from: Date, until: Date, zone: string): number {
  if (until <= from) return 0;
  let least = 0;
  let most = 60 * 24 * 14;
  // `answerBy` counts forward, so the number of minutes is found by halving.
  while (least < most) {
    const middleOf = Math.floor((least + most) / 2);
    if (answerBy(from, zone, middleOf / 60) < until) least = middleOf + 1;
    else most = middleOf;
  }
  return least;
}

const middle = (numbers: readonly number[]): number => {
  const sorted = [...numbers].sort((a, b) => a - b);
  return sorted[Math.floor((sorted.length - 1) / 2)] ?? 0;
};

/** How good the coffee and the shops are, and boxes that went wrong (Web 10.24, 10.27). */
export function qualityPages(deps: OursPageDeps) {
  const { read, rowsOf, oneOf, zoneOf } = oursBase(deps);
  return {
    // ---- 10.24 The whole picture -------------------------------------------------------------------

    quality: () =>
      read(async (trx, at) => {
        const zone = await zoneOf(trx);
        const until = addDays(localTime(at, zone).day, -1);
        const from = addDays(until, 1 - MONTH);
        const inMonth = (column: RawBuilder<unknown>) =>
          sql`(${column} at time zone ${zone})::date between ${from} and ${until}`;
        const real = sql`o.status not in ('draft', 'cancelled') and not o.is_test and o.replaces_order_id is null`;
        const problems = sql`x.status not in ('tip_given', 'closed')`;
        const month = await oneOf(
          trx,
          sql<{ orders: number; problems: number; byItself: number }>`
            select (select count(*)::int from orders o where ${real} and ${inMonth(sql`o.placed_at`)}) as orders,
              count(*)::int as problems, (count(*) filter (where x.decided_by in ('rule', 'customer')))::int as "byItself"
            from problem_report x join orders o on o.id = x.order_id
            where ${problems} and not o.is_test and ${inMonth(sql`x.created_at`)}`,
        );
        const looked = await rowsOf(
          trx,
          sql<{ at: Date; first: Date; zone: string }>`
            select x.created_at as at, x.first_answer_at as first, r.timezone as zone
            from problem_report x join orders o on o.id = x.order_id join roastery r on r.id = o.roastery_id
            where ${problems} and not o.is_test and x.decided_by like '%@%' and x.first_answer_at is not null
              and ${inMonth(sql`x.created_at`)}`,
        );
        const paid = await rowsOf(
          trx,
          sql<{ kind: ProblemKind; pays: Payer | null; cents: number; n: number }>`
            select x.reason as kind, x.cost_on as pays, count(*)::int as n,
              sum(coalesce((select sum(f.amount_cents) from refund f
                            where f.problem_report_id = x.id), 0)
                + coalesce((select sum(i.unit_price_cents * i.quantity) from orders b
                              join order_item i on i.order_id = b.id
                            where b.replaces_report_id = x.id and b.status not in ('cancelled', 'refunded')), 0)) as cents
            from problem_report x join orders o on o.id = x.order_id
            where ${problems} and not o.is_test group by 1, 2`,
        );
        const sums = await oneOf(
          trx,
          sql<{ sold: number; since: Date | null; carrier: number }>`
            select coalesce(sum(o.subtotal_cents), 0) as sold, min(o.placed_at) as since,
              (select coalesce(sum(paid_cents), 0) from carrier_claim) as carrier
            from orders o where ${real}`,
        );
        const shops = await rowsOf(
          trx,
          sql<{
            slug: string;
            name: string;
            orders: number;
            problems: number;
            mostly: ProblemKind | null;
            tasteRefunds: number;
            standing: Standing | null;
            since: PlainDate | null;
            stands: Stands | null;
          }>`
            select r.slug, r.name,
              (select count(*)::int from orders o where o.roastery_id = r.id and ${real}
                 and ${inMonth(sql`o.placed_at`)}) as orders,
              count(x.id)::int as problems, mode() within group (order by x.reason) as mostly,
              (count(x.id) filter (where x.reason = 'not_my_taste' and x.status = 'approved'))::int as "tasteRefunds",
              t.standing, t.since, t.stands
            from roastery r
            left join shop_standing t on t.roastery_id = r.id
            left join (problem_report x join orders xo on xo.id = x.order_id and not xo.is_test)
              on xo.roastery_id = r.id and ${problems} and ${inMonth(sql`x.created_at`)}
            where r.status in ('active', 'paused')
            group by r.id, t.roastery_id order by problems desc, r.name`,
        );
        const excused = await rowsOf(
          trx,
          sql<{ city: string; day: PlainDate; why: ExcusedBecause }>`
            select m.slug as city, e.day, e.why from excused_day e join market m on m.id = e.market_id
            where e.day >= ${oldestExcuse(addDays(until, 1))} order by e.day desc, m.slug`,
        );
        const cities = await trx
          .selectFrom("market")
          .select(["slug", "name"])
          .where("status", "=", "live")
          .orderBy("created_at")
          .execute();
        const by = (who: (p: Payer | null) => boolean) => paid.filter((p) => who(p.pays));
        const total = (rows: typeof paid) => rows.reduce((n, p) => n + p.cents, 0);
        /** The two kinds that cost most. */
        const mostly = (rows: typeof paid) =>
          [...rows]
            .sort((a, b) => b.cents - a.cents)
            .filter((p) => p.cents > 0)
            .slice(0, 3)
            .map((p) => p.kind);
        const us = by((p) => p !== "roastery" && p !== "customer");
        const theirs = by((p) => p === "roastery");
        const kinds = new Map<ProblemKind, number>();
        for (const p of paid) kinds.set(p.kind, (kinds.get(p.kind) ?? 0) + p.n);
        const all = total(us) + total(theirs);
        return {
          from,
          until,
          ...month,
          firstAnswer:
            looked.length > 0 ? middle(looked.map((l) => workingMinutes(l.at, l.first, l.zone))) : null,
          paid: {
            since: sums.since && localTime(sums.since, zone).day,
            problems: paid.reduce((n, p) => n + p.n, 0),
            us: total(us),
            shops: total(theirs),
            carrier: sums.carrier,
            bpsOfSales: sums.sold > 0 ? Math.round((all / sums.sold) * 10_000) : null,
            planBps: PROBLEM_PLAN_BPS,
            usMostly: mostly(us),
            shopsMostly: mostly(theirs),
          },
          kinds: [...kinds].map(([kind, count]) => ({ kind, count })).sort((a, b) => b.count - a.count),
          shops,
          cities,
          excused,
          rateFrom: RATE_FROM,
        };
      }),

    // ---- 10.27 Boxes the mail lost -----------------------------------------------------------------

    boxes: () =>
      read(async (trx, at) => {
        const zone = await zoneOf(trx);
        const rows = await rowsOf(
          trx,
          sql<{
            id: string;
            number: string;
            kind: "lost" | "damaged";
            tracking: string | null;
            scanned: Date | null;
            lastSeen: Date | null;
            worth: number;
            from: PlainDate;
            until: PlainDate;
            to: string;
            bags: string[];
            paid: number;
            photos: string[] | null;
            sentAt: Date | null;
            sentBy: string | null;
            answer: "paid" | "refused" | null;
            paidBack: number | null;
            answeredAt: Date | null;
          }>`
            select c.id, o.number, c.kind, s.tracking_number as tracking, s.first_scan_at as scanned,
              s.last_news_at as "lastSeen", c.worth_cents as worth, to_char(c.can_send_from, 'YYYY-MM-DD') as from,
              to_char(c.send_until, 'YYYY-MM-DD') as until,
              concat_ws(', ', o.ship_to ->> 'recipient', o.ship_to ->> 'street', o.ship_to ->> 'unit',
                        (o.ship_to ->> 'city') || ', ' || (o.ship_to ->> 'region') || ' ' || (o.ship_to ->> 'postalCode')) as to,
              array(select i.quantity || ' ' || i.name_snapshot || ', ' || i.size_snapshot from order_item i
                    where i.order_id = o.id and i.quantity > 0 order by i.id) as bags,
              o.total_cents as paid,
              (select x.photo_keys from problem_report x where x.order_id = o.id and cardinality(x.photo_keys) > 0
               order by x.created_at desc limit 1) as photos,
              c.sent_at as "sentAt", c.sent_by as "sentBy", c.answer, c.paid_cents as "paidBack", c.answered_at as "answeredAt"
            from carrier_claim c join shipment s on s.id = c.shipment_id join orders o on o.id = s.order_id
            order by (c.sent_at is null) desc, (c.answer is null) desc, c.send_until, c.id limit 100`,
        );
        const today = localTime(at, zone).day;
        const dayOf = (d: Date | null) => d && localTime(d, zone).day;
        return {
          today,
          timeZone: zone,
          toGetBack: rows
            .filter((r) => r.answer === null && (r.sentAt !== null || r.until >= today))
            .reduce((n, r) => n + r.worth, 0),
          boxes: rows.map((r) => ({
            id: r.id,
            number: r.number,
            kind: r.kind,
            tracking: r.tracking,
            sentOn: dayOf(r.scanned),
            lastSeenOn: dayOf(r.lastSeen),
            worth: r.worth,
            from: r.from,
            until: r.until,
            proof: { to: r.to, bags: r.bags, paid: r.paid, photos: r.photos ?? [] },
            claimed: r.sentAt && { at: r.sentAt, by: r.sentBy },
            answer: r.answeredAt && { paid: r.paidBack, at: r.answeredAt },
          })),
        };
      }),
  };
}
