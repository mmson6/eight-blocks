import {
  addDays,
  answerBy,
  type Clock,
  coffeesIn,
  type DisputeFacts,
  disputeCosts,
  type ExcusedBecause,
  HANDLING,
  localTime,
  moneyFor,
  type NewBagPlan,
  NotFound,
  newBagFor,
  type OrderRecord,
  OUR_TIME_ZONE,
  oldestExcuse,
  type PlainDate,
  type ProblemKind,
  REPORTS_COUNT_DAYS,
  type ReportStatus,
  reportAndOrder,
  type Secrets,
  type Standing,
  type Stands,
  strengthOf,
  whatIsTold,
} from "@eightblocks/core";
import { type RawBuilder, sql } from "kysely";
import { type Scoped, withLook } from "../actor";
import type { Database } from "../database";
import { loadMenu } from "../menu";
import { asSystem } from "../roles";
import { makeTx } from "../unit";

// Problems, as one of us sees them (Web 10.5, 10.6, 10.24, 10.25, 10.27).

export interface OursPageDeps {
  readonly database: Database;
  readonly clock: Clock;
  readonly secrets: Secrets;
}

export type ProblemStand =
  | "call"
  | "decide"
  | "second_look"
  | "disagreed"
  | "waits_for_shop"
  | "waits_for_customer"
  | "solved"
  | "no"
  | "closed";
type Payer = "roastery" | "platform" | "carrier" | "customer" | "nobody";

const DAY = 86_400_000;
const PER_PAGE = 40;
/** What the business plan sets aside for problems: 1.5% of the coffee sold. */
export const PROBLEM_PLAN_BPS = 150;
/** Under so many orders in a month the rate of a roastery says nothing. */
export const RATE_FROM = 20;
const MONTH = 30;

const STAND = sql`case
  when x.status = 'calling' then 'call'
  when x.status = 'second_look' then 'second_look'
  when x.status = 'open' then 'decide'
  when x.roastery_disagreed_at is not null and x.shop_settled_at is null then 'disagreed'
  when x.status = 'waits_for_shop' then 'waits_for_shop'
  when x.status in ('waits_for_photo', 'waits_for_customer') then 'waits_for_customer'
  when x.status = 'approved' then 'solved'
  when x.status = 'declined' then 'no'
  else 'closed' end`;
/** A tip that somebody tries first is not a problem yet. */
const LINES = sql`(
  select x.id, x.reason as kind, o.number, r.slug, r.name as shop,
    coalesce(nullif(u.name, ''), o.pickup_name, o.ship_to ->> 'recipient', '') as name,
    coalesce(x.second_look_at, x.created_at) as at, x.wants, x.amount_cents as cents, x.cost_on as pays,
    ${STAND} as stand, x.decided_at, x.roastery_disagreed_at,
    (select count(*)::int from problem_report y join orders yo on yo.id = y.order_id
       join checkout yc on yc.id = yo.checkout_id
     where y.reason = x.reason and y.created_at <= x.created_at and y.status <> 'tip_given'
       and (yc.user_id = c.user_id or yc.guest_email = c.guest_email)) as nth
  from problem_report x join orders o on o.id = x.order_id join roastery r on r.id = o.roastery_id
  join checkout c on c.id = o.checkout_id left join auth_user u on u.id = c.user_id
  where x.status <> 'tip_given' and not o.is_test
)`;
interface LineRow {
  readonly id: string;
  readonly kind: ProblemKind;
  readonly number: string;
  readonly slug: string;
  readonly shop: string;
  readonly name: string;
  readonly at: Date;
  readonly wants: "new_bag" | "refund" | "ship_again" | "more_days" | "answer";
  readonly cents: number;
  readonly pays: Payer | null;
  readonly stand: ProblemStand;
  readonly nth: number;
}
const OPEN = sql`('call', 'decide', 'second_look', 'disagreed', 'waits_for_shop', 'waits_for_customer')`;
const TURN = sql`array_position(array['call', 'second_look', 'decide', 'disagreed', 'waits_for_shop', 'waits_for_customer'], p.stand)`;

export function makeOursProblemPages({ database, clock, secrets }: OursPageDeps) {
  const read = <T>(work: (trx: Scoped, at: Date) => Promise<T>): Promise<T> =>
    withLook(database, { kind: "system" }, (trx) => asSystem(trx, () => work(trx, clock.now())));
  const rowsOf = async <T>(trx: Scoped, query: RawBuilder<T>): Promise<T[]> =>
    (await query.execute(trx)).rows;
  const oneOf = async <T>(trx: Scoped, query: RawBuilder<T>): Promise<T> =>
    (await query.execute(trx)).rows[0] as T;
  const txOf = (trx: Scoped) => makeTx(trx, { kind: "system" }, clock, secrets);
  const zoneOf = async (trx: Scoped): Promise<string> =>
    (await trx.selectFrom("market").select("timezone").orderBy("created_at").limit(1).executeTakeFirst())
      ?.timezone ?? OUR_TIME_ZONE;

  /** What came of a report. */
  const outcomeOf = async (trx: Scoped, reportId: string) => {
    const [bag] = await rowsOf(
      trx,
      sql<{ number: string }>`select number from orders where replaces_report_id = ${reportId}
        and status not in ('draft', 'cancelled') order by created_at desc limit 1`,
    );
    const back = await oneOf(
      trx,
      sql<{ cents: number }>`select coalesce(sum(amount_cents), 0)::int as cents from refund
        where problem_report_id = ${reportId}`,
    );
    return {
      with: (bag ? "new_bag" : back.cents > 0 ? "refund" : "nothing") as "new_bag" | "refund" | "nothing",
      cents: back.cents,
      newBag: bag?.number ?? null,
    };
  };

  const dispute = async (trx: Scoped, id: string, at: Date) => {
    const d = await trx.selectFrom("bank_dispute").selectAll().where("id", "=", id).executeTakeFirstOrThrow();
    const facts: DisputeFacts = await txOf(trx).ourDisputes.facts(id);
    const text = (d.evidence as unknown as { text?: string }).text ?? null;
    return {
      id: d.id,
      number: facts.number,
      reason: d.reason,
      status: d.status,
      cents: d.amount_cents,
      at: d.created_at,
      respondBy: d.respond_by,
      facts,
      strength: strengthOf(facts, at),
      costs: disputeCosts(d.amount_cents),
      answered: d.answered_at && d.answered_by ? { by: d.answered_by, at: d.answered_at, text } : null,
      costOn: d.cost_on,
    };
  };

  return {
    // ---- 10.5 Problems and disputes ----------------------------------------------------------------

    list: (o: { readonly show: "open" | "closed"; readonly from: number }) =>
      read(async (trx, at) => {
        const zone = await zoneOf(trx);
        const today = localTime(at, zone).day;
        const rows = await rowsOf(
          trx,
          o.show === "open"
            ? sql<LineRow>`select p.* from ${LINES} p where p.stand in ${OPEN}
                order by ${TURN}, p.at offset ${o.from} limit ${PER_PAGE + 1}`
            : sql<LineRow>`select p.* from ${LINES} p where p.stand not in ${OPEN}
                order by coalesce(p.decided_at, p.at) desc offset ${o.from} limit ${PER_PAGE + 1}`,
        );
        const counts = await oneOf(
          trx,
          sql<{ open: number; disputes: number; boxes: number }>`
            select (select count(*)::int from ${LINES} p where p.stand in ${OPEN}) as open,
              (select count(*)::int from bank_dispute where status = 'open' and answered_at is null) as disputes,
              (select count(*)::int from carrier_claim where sent_at is null
                 and can_send_from <= ${today} and send_until >= ${today}) as boxes`,
        );
        const rules = await trx
          .selectFrom("market")
          .select(["auto_approve_cents", "person_from_reports"])
          .orderBy("created_at")
          .limit(1)
          .executeTakeFirst();
        const stops = await rowsOf(
          trx,
          sql<{
            id: string;
            kind: "quality" | "safety";
            coffee: string;
            shop: string;
            roastedOn: PlainDate;
            at: Date;
            people: number;
            isTold: boolean;
          }>`
            select s.id, s.kind, p.name as coffee, r.name as shop, to_char(s.roasted_on, 'YYYY-MM-DD') as "roastedOn",
              s.stopped_at as at, s.told_at is not null as "isTold",
              (select count(*)::int from batch_stop_order b where b.batch_stop_id = s.id) as people
            from batch_stop s join roastery r on r.id = s.roastery_id join product p on p.id = s.product_id
            where s.reopened_at is null and s.closed_at is null
              and (s.kind = 'safety' or s.stopped_at > ${new Date(at.getTime() - MONTH * DAY)})
            order by (s.kind = 'safety' and s.told_at is null) desc, s.stopped_at desc`,
        );
        return {
          now: at,
          today,
          timeZone: zone,
          ...counts,
          rules: {
            autoUpTo: rules?.auto_approve_cents ?? 0,
            personFromReports: rules?.person_from_reports ?? 0,
          },
          problems: rows.slice(0, PER_PAGE),
          more: rows.length > PER_PAGE,
          stops,
        };
      }),

    // ---- 10.6 Decide one problem -------------------------------------------------------------------

    one: (id: string) =>
      read(async (trx, at) => {
        const [line] = await rowsOf(trx, sql<LineRow>`select p.* from ${LINES} p where p.id = ${id}`);
        if (!line) throw new NotFound("problem");
        const row = await trx
          .selectFrom("problem_report as x")
          .innerJoin("orders as o", "o.id", "x.order_id")
          .innerJoin("checkout as c", "c.id", "o.checkout_id")
          .leftJoin("auth_user as u", "u.id", "c.user_id")
          .leftJoin("shop_question as q", "q.problem_report_id", "x.id")
          .innerJoin("roastery as s", "s.id", "o.roastery_id")
          .innerJoin("market as m", "m.id", "s.market_id")
          .selectAll("x")
          .select([
            "c.id as checkout_id",
            "c.user_id",
            "c.guest_email",
            "u.email",
            "q.answer as shop_answer",
            "q.note as shop_note",
            "q.answered_at as shop_answered_at",
            "m.auto_approve_cents",
            "m.person_from_reports",
          ])
          .where("x.id", "=", id)
          .executeTakeFirstOrThrow();
        const tx = txOf(trx);
        const { order, affected } = await reportAndOrder(tx, id);
        const zone = order.shop.timeZone;
        const kind = row.reason as ProblemKind;
        const h = HANDLING[kind];
        const email = (row.email ?? row.guest_email ?? "").toLowerCase();
        const isTheirs = sql`(c.user_id = ${row.user_id} or lower(c.guest_email::text) = ${email})`;
        const sums = await oneOf(
          trx,
          sql<{ orders: number; spent: number; last90: number }>`
            select count(distinct c.id)::int as orders,
              coalesce(sum(o.total_cents - coalesce((select sum(f.amount_cents) from refund f
                where f.order_id = o.id), 0)), 0)::int as spent,
              (select count(*)::int from problem_report y join orders yo on yo.id = y.order_id
                 join checkout c on c.id = yo.checkout_id
               where ${isTheirs} and y.status <> 'tip_given' and y.created_at > ${new Date(at.getTime() - REPORTS_COUNT_DAYS * DAY)}) as last90
            from orders o join checkout c on c.id = o.checkout_id
            where ${isTheirs} and o.status not in ('draft', 'cancelled') and not o.is_test`,
        );
        const earlier = await rowsOf(
          trx,
          sql<{ id: string; kind: ProblemKind; at: Date }>`
            select x.id, x.reason as kind, x.created_at as at from problem_report x join orders o on o.id = x.order_id
            join checkout c on c.id = o.checkout_id
            where ${isTheirs} and x.id <> ${id} and x.status <> 'tip_given' order by x.created_at desc limit 5`,
        );
        const before = new Map<string, Awaited<ReturnType<typeof outcomeOf>>["with"]>();
        for (const e of earlier) before.set(e.id, (await outcomeOf(trx, e.id)).with);
        const [coffee] = affected.item
          ? await loadMenu(trx, at, { productIds: [affected.item.productId], everything: true })
          : [];
        const isOpen = ["open", "second_look", "calling", "waits_for_customer"].includes(row.status);
        const hasGiven = await tx.problems.hasGiven(id, row.second_look_at ? 2 : 1);
        const could = isOpen && !hasGiven ? await whatCouldHappen(tx, order, affected, kind, at) : null;
        const stops = affected.item?.roastedOn
          ? await rowsOf(
              trx,
              sql<{ id: string; coffee: string }>`select distinct on (p.name, p.id) s.id, p.name as coffee
                from batch_stop s join product p on p.id = s.product_id
                where s.product_id = any(${[...coffeesIn(affected.item)]}) and s.roasted_on = ${affected.item.roastedOn}
                  and s.reopened_at is null order by p.name, p.id, s.stopped_at desc`,
            )
          : [];
        return {
          id,
          kind,
          status: row.status as ReportStatus,
          stand: line.stand,
          now: at,
          today: localTime(at, zone).day,
          timeZone: zone,
          number: order.number,
          get: order.fulfillment,
          shop: { slug: order.shop.slug, name: order.shop.name, phone: order.shop.phone },
          coffee: affected.item && {
            name: affected.item.name,
            size: affected.item.size,
            grind: affected.item.grind,
            roastedOn: affected.item.roastedOn,
          },
          /** The same coffee as it is sold today. */
          onMenu: coffee ?? null,
          bags: row.bags,
          wants: row.wants,
          first: { note: row.note, photos: row.photo_keys, at: row.created_at },
          second: row.second_look_at && {
            note: row.second_note,
            photos: row.second_photo_keys,
            at: row.second_look_at,
          },
          answers: row.answers as unknown as Record<string, string>,
          phone: row.call_phone,
          why: whyPerson({
            isSecond: row.second_look_at !== null,
            isCall: h.first === "call",
            isNewBag: order.newBag !== null,
            shopAnswer: row.shop_answer,
            amount: row.amount_cents,
            most: row.auto_approve_cents ?? 0,
            reports: sums.last90,
            personFrom: row.person_from_reports ?? 0,
          }),
          customer: {
            id: row.user_id ?? `guest-${row.checkout_id}`,
            name: line.name,
            email: email || null,
            orders: sums.orders,
            spent: sums.spent,
            last90: sums.last90,
          },
          earlier: earlier.map((e) => ({
            id: e.id,
            kind: e.kind,
            on: localTime(e.at, zone).day,
            with: before.get(e.id) ?? "nothing",
          })),
          shopAnswer: row.shop_answer
            ? { answer: row.shop_answer, note: row.shop_note, at: row.shop_answered_at }
            : null,
          could: {
            refund: could?.refund ?? null,
            newBag: could?.newBag ?? null,
            /** Money that went back before anybody of us had read it. */
            given: isOpen && hasGiven ? (await outcomeOf(trx, id)).cents : 0,
            pays: h.pays === "roastery" ? ("roastery" as const) : ("platform" as const),
            canBeShop: h.roasterySees === "all",
          },
          decided:
            row.decided_at && row.decided_by
              ? {
                  by: row.decided_by,
                  at: row.decided_at,
                  answer: row.answer,
                  pays: row.cost_on,
                  ...(await outcomeOf(trx, id)),
                }
              : null,
          disagreement: row.roastery_disagreed_at && {
            note: row.roastery_disagrees_note,
            photos: row.roastery_photo_keys,
            at: row.roastery_disagreed_at,
            settled:
              row.shop_settled_at && row.shop_was_right !== null
                ? {
                    shopWasRight: row.shop_was_right,
                    text: row.shop_settled_text ?? "",
                    at: row.shop_settled_at,
                    back: row.shop_settled_cents ?? 0,
                  }
                : null,
          },
          stops,
        };
      }),

    // ---- Banks -------------------------------------------------------------------------------------

    disputes: () =>
      read(async (trx, at) => {
        const zone = await zoneOf(trx);
        const ids = await rowsOf(
          trx,
          sql<{ id: string }>`select id from bank_dispute
            order by (status = 'open' and answered_at is null) desc,
              case when status = 'open' and answered_at is null then respond_by end nulls last, created_at desc limit 60`,
        );
        const disputes = [];
        for (const { id } of ids) disputes.push(await dispute(trx, id, at));
        return { now: at, today: localTime(at, zone).day, timeZone: zone, disputes };
      }),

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
                            where b.replaces_report_id = x.id and b.status not in ('cancelled', 'refunded')), 0))::int as cents
            from problem_report x join orders o on o.id = x.order_id
            where ${problems} and not o.is_test group by 1, 2`,
        );
        const sums = await oneOf(
          trx,
          sql<{ sold: number; since: Date | null; carrier: number }>`
            select coalesce(sum(o.subtotal_cents), 0)::int as sold, min(o.placed_at) as since,
              (select coalesce(sum(paid_cents), 0)::int from carrier_claim) as carrier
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

    // ---- 10.25 A roast that nobody should drink ----------------------------------------------------

    stop: (id: string) =>
      read(async (trx, at) => {
        const s = await trx
          .selectFrom("batch_stop as s")
          .innerJoin("product as p", "p.id", "s.product_id")
          .innerJoin("roastery as r", "r.id", "s.roastery_id")
          .leftJoin("listing as l", "l.roastery_id", "r.id")
          .selectAll("s")
          .select([
            "p.name as coffee",
            "p.slug as coffee_slug",
            "r.slug",
            "r.name",
            "r.timezone",
            "l.phone",
            sql<
              string | null
            >`(select nullif(u.name, '') from roastery_member m join auth_user u on u.id = m.user_id
              where m.roastery_id = r.id and m.role = 'owner' order by m.created_at limit 1)`.as("owner"),
          ])
          .where("s.id", "=", id)
          .executeTakeFirst();
        if (!s) throw new NotFound("stop");
        const reports = await rowsOf(
          trx,
          sql<{
            id: string;
            kind: ProblemKind;
            name: string;
            phone: string | null;
            note: string | null;
            photos: string[];
            at: Date;
            number: string;
            isOpen: boolean;
          }>`
            select x.id, x.reason as kind, coalesce(o.pickup_name, o.ship_to ->> 'recipient', '') as name,
              x.call_phone as phone, x.note, x.photo_keys as photos, x.created_at as at, o.number,
              x.status in ('calling', 'open', 'second_look') as "isOpen"
            from problem_report x join orders o on o.id = x.order_id
            where x.product_id = ${s.product_id} and x.roasted_on = ${s.roasted_on} and x.status <> 'tip_given'
              and x.reason in ('bad_smell_or_mold', 'foreign_object', 'felt_ill', 'burnt_or_stale', 'old_date')
            order by x.created_at`,
        );
        const done = await rowsOf(
          trx,
          sql<{ what: string; who: string | null; by: string; at: Date }>`
            select a.action as what, a.after ->> 'who' as who,
              coalesce((select w.name from our_staff w where w.email = a.actor limit 1), a.actor) as by, a.created_at as at
            from audit_log a where a.target_kind = 'batch' and a.target_id = ${id} order by a.id`,
        );
        const shopDid = await trx
          .selectFrom("batch_stop_step")
          .select(["step", "note", "done_at as at"])
          .where("batch_stop_id", "=", id)
          .orderBy("done_at")
          .execute();
        const sums = await oneOf(
          trx,
          sql<{
            people: number;
            bags: number;
            newBag: number;
            refund: number;
            settled: number;
            back: number;
          }>`
            select count(*)::int as people, coalesce(sum(b.bags), 0)::int as bags,
              (count(*) filter (where b.choice = 'new_bag'))::int as "newBag",
              (count(*) filter (where b.choice = 'refund'))::int as refund,
              (count(*) filter (where b.choice = 'settled'))::int as settled,
              coalesce(sum((select sum(f.amount_cents) from refund f where f.order_id = b.order_id
                            and f.reason in ('batch_stopped', 'problem') and f.created_at >= ${s.stopped_at})), 0)::int as back
            from batch_stop_order b where b.batch_stop_id = ${id}`,
        );
        return {
          id,
          kind: s.kind,
          now: at,
          today: localTime(at, s.timezone).day,
          timeZone: s.timezone,
          shop: { slug: s.slug, name: s.name, phone: s.phone, owner: s.owner },
          coffee: s.coffee,
          coffeeSlug: s.coffee_slug,
          roastedOn: s.roasted_on,
          stoppedBy: s.stopped_by,
          stoppedAt: s.stopped_at,
          ...whatIsTold({ message: s.message, toldAt: s.told_at }),
          toldAt: s.told_at,
          chooseBy: s.choose_by,
          reopenedAt: s.reopened_at,
          closed: s.closed_at && { at: s.closed_at, cause: s.cause ?? "" },
          authorityToldAt: s.authority_told_at,
          reports,
          done,
          shopDid,
          people: sums.people,
          bags: sums.bags,
          chose: {
            newBag: sums.newBag,
            refund: sums.refund,
            settled: sums.settled,
            open: sums.people - sums.newBag - sums.refund - sums.settled,
          },
          refund: sums.back,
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

/** The new bag and the money that one of us can choose now. */
async function whatCouldHappen(
  tx: ReturnType<typeof makeTx>,
  order: OrderRecord,
  affected: Awaited<ReturnType<typeof reportAndOrder>>["affected"],
  kind: ProblemKind,
  at: Date,
) {
  const { remedies } = HANDLING[kind];
  const money = remedies.includes("refund") ? await moneyFor(tx, order, affected, kind) : null;
  const plan: NewBagPlan | null = remedies.includes("new_bag")
    ? await newBagFor(tx, order, affected, at)
    : null;
  return {
    refund: money && money.coffee > 0 ? money.amount : null,
    newBag: plan && {
      roastOn: plan.roast.roastOn,
      pickupFrom: order.fulfillment === "pickup" ? plan.roast.pickupFrom : null,
      arrives: plan.arrives,
    },
  };
}

function whyPerson(o: {
  readonly isSecond: boolean;
  readonly isCall: boolean;
  readonly isNewBag: boolean;
  readonly shopAnswer: string | null;
  readonly amount: number;
  readonly most: number;
  readonly reports: number;
  readonly personFrom: number;
}) {
  if (o.isSecond) return "asked_again" as const;
  if (o.isCall) return "safety" as const;
  if (o.shopAnswer === "was_here") return "shop_says_no" as const;
  if (o.isNewBag) return "second_bag" as const;
  if (o.amount > o.most) return "above_limit" as const;
  if (o.reports >= o.personFrom) return "many_reports" as const;
  return "other" as const;
}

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
