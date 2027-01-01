import {
  AWAY_DAYS,
  addDays,
  type EveryWeeks,
  localTime,
  type PlainDate,
  REGULAR_FROM,
  type Standing,
} from "@eightblocks/core";
import { type RawBuilder, sql } from "kysely";
import { type Scoped, withLook } from "../actor";
import { loadShops } from "../menu";
import { asSystem } from "../roles";
import { mustWorkAt } from "../stores/shops";
import type { At, WorkPageDeps } from "./work-base";

// Who buys at a shop (Web 13.1). An account and a guest with the same address are one person here. An address is only given out
// for people the shop brought itself: everybody else it reaches through us (docs/PRODUCT.md, "Attribution").

export type CustomersToShow = "all" | "regulars" | "away" | "yours" | "ours";

export interface CustomerLine {
  readonly name: string;
  readonly cameFrom: "qr" | "link" | "list" | "eightblocks";
  readonly orders: number;
  readonly lastOn: PlainDate;
  readonly usually: string | null;
  readonly email: string | null;
  readonly lastOrder: string;
  readonly everyWeeks: EveryWeeks | null;
}
const PER_PAGE = 50;
const NOBODY = { all: 0, regulars: 0, away: 0, yours: 0, ours: 0 };

/** An order that somebody paid for and kept. */
const BOUGHT = (shopId: string) => sql`o.roastery_id = ${shopId} and o.customer_id is not null
        and o.status not in ('draft', 'cancelled', 'refunded') and not o.is_test and o.replaces_order_id is null`;

export function makeCustomerPages({ database, clock }: Pick<WorkPageDeps, "database" | "clock">) {
  const read = <T>(at: At, work: (trx: Scoped, zone: string, today: PlainDate) => Promise<T>): Promise<T> =>
    withLook(database, at.who, async (trx) => {
      await mustWorkAt(trx, at.who, at.shopId);
      return asSystem(trx, async () => {
        const now = clock.now();
        const zone = (await loadShops(trx, now, [at.shopId])).get(at.shopId)?.timeZone ?? "UTC";
        return work(trx, zone, localTime(now, zone).day);
      });
    });

  /** Everybody with how often and since when, before anything is looked up about them. */
  const peopleOf = (shopId: string, zone: string): RawBuilder<unknown> => sql`
    bought as (
      select o.id, o.number, o.placed_at, o.customer_id,
        coalesce(nullif(o.pickup_name, ''), o.ship_to ->> 'recipient') as name
      from orders o where ${BOUGHT(shopId)}
    ),
    counted as (
      select customer_id, count(*)::int as orders, max(placed_at) as last_at,
        count(distinct (placed_at at time zone ${zone})::date)::int as days,
        (array_agg(number order by placed_at desc))[1] as last_order,
        (array_agg(name order by placed_at desc) filter (where name is not null))[1] as name
      from bought group by customer_id
    ),
    people as (
      select p.*, k.user_id, lower(k.email::text) as email, (p.last_at at time zone ${zone})::date as last_on,
        coalesce(l.source, 'platform') as source
      from counted p
      join customer k on k.id = p.customer_id
      left join customer_roastery_link l on l.roastery_id = ${shopId} and l.customer_id = p.customer_id
    )`;
  const NARROW: Readonly<Record<CustomersToShow, (awaySince: PlainDate) => RawBuilder<unknown>>> = {
    all: () => sql`true`,
    regulars: () => sql`p.days >= ${REGULAR_FROM}`,
    away: (since) => sql`p.last_on < ${since}`,
    yours: () => sql`p.source <> 'platform'`,
    ours: () => sql`p.source = 'platform'`,
  };

  async function lines(
    trx: Scoped,
    o: {
      readonly shopId: string;
      readonly zone: string;
      readonly narrow: RawBuilder<unknown>;
      readonly from: number;
      readonly most: number;
    },
  ): Promise<CustomerLine[]> {
    const { rows } = await sql<Omit<CustomerLine, "cameFrom"> & { source: string }>`
      with ${peopleOf(o.shopId, o.zone)}
      select coalesce(p.name, '') as name, p.source, p.orders, p.last_on as "lastOn", p.last_order as "lastOrder",
        case when p.source = 'platform' then null else p.email end as email,
        (select i.name_snapshot from bought b join order_item i on i.order_id = b.id
         where b.customer_id = p.customer_id and i.quantity > 0 group by 1 order by sum(i.quantity) desc, max(b.placed_at) desc limit 1) as usually,
        (select s.every_weeks from subscription s
         where s.user_id = p.user_id and s.roastery_id = ${o.shopId} and s.status = 'active'
         order by s.agreed_at limit 1) as "everyWeeks"
      from people p where ${o.narrow}
      order by p.orders desc, p.last_at desc, p.email
      offset ${o.from} limit ${o.most}`.execute(trx);
    return rows.map(({ source, ...r }) => ({
      ...r,
      cameFrom:
        source === "platform" ? "eightblocks" : (source.replace("roastery_", "") as "qr" | "link" | "list"),
    }));
  }

  return {
    list: (at: At, q: { readonly show: CustomersToShow; readonly from: number }) =>
      read(at, async (trx, zone, today) => {
        const awaySince = addDays(today, -AWAY_DAYS);
        const { rows } = await sql<typeof NOBODY>`
          with ${peopleOf(at.shopId, zone)}
          select count(*)::int as all, (count(*) filter (where ${NARROW.regulars(awaySince)}))::int as regulars,
            (count(*) filter (where ${NARROW.away(awaySince)}))::int as away,
            (count(*) filter (where ${NARROW.yours(awaySince)}))::int as yours,
            (count(*) filter (where ${NARROW.ours(awaySince)}))::int as ours
          from people p`.execute(trx);
        const found = await lines(trx, {
          shopId: at.shopId,
          zone,
          narrow: NARROW[q.show](awaySince),
          from: q.from,
          most: PER_PAGE + 1,
        });
        return {
          today,
          counts: rows[0] ?? NOBODY,
          awayDays: AWAY_DAYS,
          regularFrom: REGULAR_FROM,
          customers: found.slice(0, PER_PAGE),
          next: found.length > PER_PAGE ? q.from + PER_PAGE : null,
        };
      }),

    /** For the menu (Web 9.5). */
    inShort: (at: At) =>
      read(at, async (trx) => {
        const { rows } = await sql<{ n: number }>`
          select count(distinct o.customer_id)::int as n from orders o where ${BOUGHT(at.shopId)}`.execute(
          trx,
        );
        const { rows: stood } = await sql<{ standing: Standing }>`
          select standing from shop_standing where roastery_id = ${at.shopId}`.execute(trx);
        return { customers: rows[0]?.n ?? 0, standing: stood[0]?.standing ?? ("too_new" as const) };
      }),

    /** Everybody the shop brought, for its own file. */
    yours: (at: At): Promise<CustomerLine[]> =>
      read(at, (trx, zone, today) =>
        lines(trx, { shopId: at.shopId, zone, narrow: NARROW.yours(today), from: 0, most: 50_000 }),
      ),
  };
}
