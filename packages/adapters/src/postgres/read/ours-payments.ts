import {
  allowedActions,
  disputeNow,
  localTime,
  NotFound,
  type OrderNow,
  type OrderRecord,
  OUR_TIME_ZONE,
  type ProblemKind,
  REPORTS_COUNT_DAYS,
  type ReportForUs,
  reportForUs,
} from "@eightblocks/core";
import { sql } from "kysely";
import type { Scoped } from "../actor";
import { knownCustomer } from "../customer";
import { REPORT_IS_OPEN } from "../open-matters";
import { reportFacts } from "../report-now";
import { isAbout } from "../stopped";
import { talksNow } from "../talk-now";
import { makeTx } from "../unit";
import { type OursPageDeps, oursBase } from "./ours-base";

export type PaymentState =
  "problem" | "new" | "roasting" | "ready" | "shipped" | "done" | "refunded" | "cancelled";

/** Payments as one line each, with what they need most. What belongs to one is put together only for those that are asked for. */
export const PAYMENTS = sql`(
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

export interface PaymentRow {
  readonly id: string;
  readonly number: string;
  readonly paid_at: Date;
  readonly total_cents: number;
  readonly name: string;
  readonly shops: string[];
  readonly state: PaymentState;
}

/** Letters that somebody typed into a search, as they are. */
export const like = (q: string): string => `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

export const paymentLine = (p: PaymentRow) => ({
  number: p.number,
  name: p.name,
  shops: p.shops,
  paid: p.total_cents,
  state: p.state,
  paidAt: p.paid_at,
});

/** What stands about a person next to an order, and on their own page. */
export async function briefOf(
  deps: OursPageDeps,
  trx: Scoped,
  person: { readonly userId: string | null; readonly email: string },
  zone: string,
) {
  const isTheirs = sql`p.customer_id = ${knownCustomer(person)}`;
  const since = new Date(deps.clock.now().getTime() - REPORTS_COUNT_DAYS * 86_400_000);
  const row = await oursBase(deps).oneOf(
    trx,
    sql<{ orders: number; first: Date | null; reports: number; refunded: number; stopped: boolean }>`
      select count(distinct p.id)::int as orders, min(p.paid_at) as first,
        count(x.id) filter (where x.created_at > ${since})::int as reports,
        count(x.id) filter (where x.created_at > ${since}
          and exists (select 1 from refund f where f.problem_report_id = x.id))::int as refunded,
        exists (select 1 from account_stop s where ${isAbout(person, deps.secrets)}) as stopped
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

/** Payments with a problem that is not over. */
const WITH_A_PROBLEM = sql`(select o.checkout_id from problem_report x join orders o on o.id = x.order_id where x.status in ${REPORT_IS_OPEN})`;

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

/** What was paid, and one payment with its orders (Web 10.2, 10.3). */
export function paymentPages(deps: OursPageDeps) {
  const { read, rowsOf } = oursBase(deps);
  return {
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
        // Everybody who could be meant, in one pass: also by the name that stood on a bag.
        const found = q
          ? sql`p.id in (
                select o.checkout_id from orders o where o.number ilike ${like(q)} or o.pickup_name ilike ${like(q)}
                  or o.ship_to ->> 'recipient' ilike ${like(q)}
                union select c.id from checkout c left join customer k on k.id = c.customer_id
                left join auth_user u on u.id = c.user_id
                where k.email::text ilike ${like(q)} or u.name ilike ${like(q)} or 'EB-' || c.number ilike ${like(q)}
                  or (${digits.length === 4} and c.card_last4 = ${digits}))`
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
        const tx = makeTx(trx, { kind: "system" }, deps.clock, deps.secrets);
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
        const about = await briefOf(deps, trx, person, zone);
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
  };
}
