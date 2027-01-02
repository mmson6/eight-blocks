import {
  coffeesIn,
  HANDLING,
  localTime,
  moneyFor,
  type NewBagPlan,
  NotFound,
  needsUs,
  newBagFor,
  type OrderRecord,
  type PlainDate,
  type ProblemKind,
  REPORTS_COUNT_DAYS,
  reportAndOrder,
  reportForUs,
} from "@eightblocks/core";
import { sql } from "kysely";
import type { Scoped } from "../actor";
import { loadMenu } from "../menu";
import { DISPUTE_IS_OPEN, SHOP_DISAGREES } from "../open-matters";
import { reportFacts } from "../report-now";
import { makeTx } from "../unit";
import { type OursPageDeps, oursBase } from "./ours-base";
import { MONTH, type Payer, qualityPages } from "./ours-quality";
import { stopPages } from "./ours-stops";

// Problems, as one of us sees them (Web 10.5, 10.6, 10.24, 10.25, 10.27).

const DAY = 86_400_000;

const PER_PAGE = 40;

/**
 * Whose turn it is, for a list that is sorted by it: first ours, then the shop's, then the customer's. null: nobody's. `reportForUs` in packages/core says the
 * same about one. `x` is the report.
 */
const TURN = sql`case
  when x.status = 'calling' then 1
  when x.status = 'second_look' then 2
  when x.status = 'open' then 3
  when ${SHOP_DISAGREES} then 4
  when x.status = 'waits_for_shop' then 5
  when x.status = 'waits_for_photo' then 6 end`;

/** A tip that somebody tries first is not a problem yet. */
const LINES = sql`(
  select x.id, x.reason as kind, o.number, r.slug, r.name as shop,
    coalesce(nullif(u.name, ''), o.pickup_name, o.ship_to ->> 'recipient', '') as name,
    coalesce(x.second_look_at, x.created_at) as at, x.wants, x.amount_cents as cents, x.cost_on as pays,
    ${TURN} as turn, x.decided_at,
    (select count(*)::int from problem_report y join orders yo on yo.id = y.order_id
     where y.reason = x.reason and y.created_at <= x.created_at and y.status <> 'tip_given'
       and yo.customer_id = o.customer_id) as nth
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
  readonly nth: number;
}
export function makeOursProblemPages(deps: OursPageDeps) {
  const { clock, secrets } = deps;
  const { read, rowsOf, oneOf, zoneOf } = oursBase(deps);
  const txOf = (trx: Scoped) => makeTx(trx, { kind: "system" }, clock, secrets);
  /** What came of a report. */
  const outcomeOf = async (trx: Scoped, reportId: string) => {
    const [bag] = await rowsOf(
      trx,
      sql<{ number: string }>`select number from orders where replaces_report_id = ${reportId}
        and status not in ('draft', 'cancelled') order by created_at desc limit 1`,
    );
    const back = await oneOf(
      trx,
      sql<{ cents: number }>`select coalesce(sum(amount_cents), 0) as cents from refund
        where problem_report_id = ${reportId}`,
    );
    return {
      with: (bag ? "new_bag" : back.cents > 0 ? "refund" : "nothing") as "new_bag" | "refund" | "nothing",
      cents: back.cents,
      newBag: bag?.number ?? null,
    };
  };
  return {
    ...qualityPages(deps),
    ...stopPages(deps),
    // ---- 10.5 Problems and disputes ----------------------------------------------------------------

    list: (o: { readonly show: "open" | "closed"; readonly from: number }) =>
      read(async (trx, at) => {
        const zone = await zoneOf(trx);
        const today = localTime(at, zone).day;
        const rows = await rowsOf(
          trx,
          o.show === "open"
            ? sql<LineRow>`select p.* from ${LINES} p where p.turn is not null
                order by p.turn, p.at offset ${o.from} limit ${PER_PAGE + 1}`
            : sql<LineRow>`select p.* from ${LINES} p where p.turn is null
                order by coalesce(p.decided_at, p.at) desc offset ${o.from} limit ${PER_PAGE + 1}`,
        );
        const counts = await oneOf(
          trx,
          sql<{ open: number; disputes: number; boxes: number }>`
            select (select count(*)::int from ${LINES} p where p.turn is not null) as open,
              (select count(*)::int from bank_dispute d where ${DISPUTE_IS_OPEN}) as disputes,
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
        const shown = rows.slice(0, PER_PAGE);
        const factsOf = await reportFacts(
          trx,
          shown.map((r) => r.id),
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
          problems: shown.map((r) => ({ ...r, state: reportForUs(factsOf(r.id)) })),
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
          .leftJoin("customer as k", "k.id", "c.customer_id")
          .leftJoin("shop_question as q", "q.problem_report_id", "x.id")
          .innerJoin("roastery as s", "s.id", "o.roastery_id")
          .innerJoin("market as m", "m.id", "s.market_id")
          .selectAll("x")
          .select([
            "c.id as checkout_id",
            "c.user_id",
            "c.customer_id",
            "k.email",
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
        const email = (row.email ?? "").toLowerCase();
        const isTheirs = sql`c.customer_id = ${row.customer_id}`;
        const sums = await oneOf(
          trx,
          sql<{ orders: number; spent: number; last90: number }>`
            select count(distinct c.id)::int as orders,
              coalesce(sum(o.total_cents - coalesce((select sum(f.amount_cents) from refund f
                where f.order_id = o.id), 0)), 0) as spent,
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
        const state = reportForUs((await reportFacts(trx, [id]))(id));
        const isOpen = needsUs(state);
        const hasGiven = await tx.problems.hasGiven(id, row.second_look_at ? 2 : 1);
        const could = isOpen && !hasGiven ? await whatCouldHappen(tx, order, affected, kind, at) : null;
        const outcome = await outcomeOf(trx, id);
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
          state,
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
            given: isOpen && hasGiven ? outcome.cents : 0,
            /** What the rule has found: a late box can be the shop's delay, and the second burnt bag of a roast is. */
            pays: (row.cost_on ?? h.pays) === "roastery" ? ("roastery" as const) : ("platform" as const),
            canBeShop: h.roasterySees === "all",
          },
          decided:
            row.decided_at && row.decided_by
              ? {
                  by: row.decided_by,
                  at: row.decided_at,
                  answer: row.answer,
                  pays: row.cost_on,
                  cents: outcome.cents,
                  newBag: outcome.newBag,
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
