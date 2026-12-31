import { localTime, type PlainDate, pointsEndOn, worthOf } from "@eightblocks/core";
import { sql } from "kysely";
import { type Scoped, withLook } from "../actor";
import type { Database } from "../database";
import { pointsStore } from "../stores/points";

// What happened to somebody's points (Web 12.1), and how many they have (12.5, 10.20). Numbers and names, the words are made on
// the page.

export type PointsHappened =
  /** Paid, and not in their hands yet. */
  | "on_the_way"
  | "earned"
  /** An order of a shop's own customer brings none. */
  | "through_the_shop"
  /** The money for it went back, so its points did too. */
  | "refunded"
  | "used"
  | "came_back"
  | "ended"
  | "from_us"
  /** A friend of theirs has the first coffee. */
  | "brought_a_friend"
  /** They came through the link of a friend: on the way, and there. */
  | "friend_waits"
  | "came_with_a_friend";

export interface PointsRow {
  readonly id: string;
  readonly what: PointsHappened;
  /** null: it is still on the way. */
  readonly on: PlainDate | null;
  readonly shops: readonly string[];
  readonly points: number;
}

export interface PointsPage {
  readonly today: PlainDate;
  readonly now: number;
  readonly worth: number;
  readonly coming: number;
  readonly rules: { readonly perDollar: number; readonly forADollar: number; readonly months: number };
  /** The last day, when it is less than two months away. */
  readonly endsOn: PlainDate | null;
  /** The newest first. */
  readonly rows: readonly PointsRow[];
  /** Everything before this day in one line, so that the list and the balance add up. */
  readonly before: { readonly on: PlainDate; readonly orders: number; readonly points: number } | null;
}

/** So many lines. What is older is one line. */
const SHOWN = 12;
const SAID_BEFORE_DAYS = 60;

/** Orders whose points are still on their way, as SQL. */
const ON_THE_WAY = sql`(o.points_earned > 0 and o.points_arrived_at is null
  and o.status in ('placed', 'scheduled', 'roasted', 'ready', 'shipped', 'fulfilled'))`;

export async function pointsNow(
  trx: Scoped,
  userId: string,
  at: Date,
): Promise<{ readonly now: number; readonly coming: number; readonly worth: number }> {
  const { rows } = await sql<{ now: number; coming: number; for_a_dollar: number }>`
    select coalesce((select sum(l.delta) from points_ledger l where l.user_id = ${userId}), 0)::int as now,
           coalesce((select sum(o.points_earned) from orders o
                     where o.user_id = ${userId} and not o.is_test and ${ON_THE_WAY}), 0)::int as coming,
           (select p.points_per_dollar_redeemed from points_policy p where p.effective_from <= ${at}
            order by p.effective_from desc limit 1) as for_a_dollar`.execute(trx);
  const { now = 0, coming = 0, for_a_dollar } = rows[0] ?? {};
  return { now, coming, worth: for_a_dollar && now > 0 ? worthOf(now, { forADollar: for_a_dollar }) : 0 };
}

export const readPoints = (
  db: Database,
  userId: string,
  o: { readonly now: Date; readonly timeZone: string },
): Promise<PointsPage> =>
  withLook(db, { kind: "system" }, async (trx) => {
    const store = pointsStore(trx);
    const policy = await store.policy(o.now);
    const { now, coming } = await pointsNow(trx, userId, o.now);
    const day = (at: Date) => localTime(at, o.timeZone).day;

    const { rows: orders } = await sql<{
      checkout_id: string;
      shop: string;
      state: "on_the_way" | "earned" | "through_the_shop" | "refunded";
      at: Date;
      points: number;
    }>`
      select o.checkout_id, r.name as shop,
             case when ${ON_THE_WAY} then 'on_the_way'
                  when o.status = 'refunded' then 'refunded'
                  when o.points_earned = 0 then 'through_the_shop' else 'earned' end as state,
             case when ${ON_THE_WAY} then o.placed_at when o.status = 'refunded' then (select max(r2.created_at) from refund r2 where r2.order_id = o.id)
                  else coalesce(o.points_arrived_at, o.fulfilled_at, o.placed_at) end as at,
             case when ${ON_THE_WAY} then o.points_earned
                  else coalesce((select sum(l.delta) from points_ledger l
                                 where l.order_id = o.id and l.reason in ('earn', 'take_back')), 0) end::int as points
      from orders o join roastery r on r.id = o.roastery_id
      where o.user_id = ${userId} and not o.is_test and o.replaces_order_id is null
        and (${ON_THE_WAY} or (o.status in ('fulfilled', 'refunded') and (o.points_earned > 0 or o.fee_bps = 0)))
      order by at desc`.execute(trx);

    const { rows: other } = await sql<{ reason: string; at: Date; points: number; shops: string[] }>`
      select l.reason, max(l.created_at) as at, sum(l.delta)::int as points,
             coalesce(array_agg(distinct r.name) filter (where r.name is not null), '{}') as shops
      from points_ledger l left join orders o on o.id = l.order_id left join roastery r on r.id = o.roastery_id
      where l.user_id = ${userId} and l.reason not in ('earn', 'take_back')
      group by l.reason, coalesce(o.checkout_id, l.id)
      order by at desc`.execute(trx);

    const WHAT: Readonly<Record<string, PointsHappened>> = {
      redeem: "used",
      give_back: "came_back",
      expire: "ended",
      adjust: "from_us",
      invite: "brought_a_friend",
      invited: "came_with_a_friend",
    };
    // Two shops in one payment are one line while both are on their way (Web 12.1).
    const way = new Map<string, { at: Date; shops: string[]; points: number }>();
    for (const row of orders.filter((r) => r.state === "on_the_way")) {
      const one = way.get(row.checkout_id) ?? { at: row.at, shops: [], points: 0 };
      if (!one.shops.includes(row.shop)) one.shops.push(row.shop);
      one.points += row.points;
      way.set(row.checkout_id, one);
    }
    const happened = [
      ...orders
        .filter((r) => r.state !== "on_the_way")
        .map((r) => ({ what: r.state as PointsHappened, at: r.at, shops: [r.shop], points: r.points })),
      ...other.map((r) => ({
        what: WHAT[r.reason] ?? "from_us",
        at: r.at,
        shops: r.reason === "redeem" ? [] : r.shops,
        points: r.points,
      })),
    ].sort((a, b) => b.at.getTime() - a.at.getTime());
    const shown = happened.length <= SHOWN + 1 ? happened : happened.slice(0, SHOWN);
    const older = happened.slice(shown.length);
    const oldest = shown.at(-1);

    // Whoever came through a friend's link, until they have the first coffee.
    const { rows: friend } = await sql<{ points: number }>`
      select i.for_friend as points from invite_use i join checkout c on c.id = i.checkout_id
      where c.user_id = ${userId} and i.friend_got_at is null
        and exists (select 1 from orders o where o.checkout_id = c.id
                    and o.status in ('placed', 'scheduled', 'roasted', 'ready', 'shipped', 'fulfilled'))`.execute(
      trx,
    );
    const promised = friend.reduce((n, f) => n + f.points, 0);

    const [mine] = now > 0 ? await store.sleeping(o.now, userId) : [];
    const end = mine ? pointsEndOn(mine.last, policy) : null;
    const isNear = end !== null && end.getTime() - o.now.getTime() < SAID_BEFORE_DAYS * 86_400_000;
    return {
      today: day(o.now),
      now,
      worth: now > 0 ? worthOf(now, policy) : 0,
      coming: coming + promised,
      rules: { perDollar: policy.perDollar, forADollar: policy.forADollar, months: policy.months },
      endsOn: end && isNear ? day(end) : null,
      rows: [
        ...[...way.entries()].map(
          ([id, r]): PointsRow => ({ id, what: "on_the_way", on: null, shops: r.shops, points: r.points }),
        ),
        ...(promised > 0
          ? [{ id: "friend", what: "friend_waits" as const, on: null, shops: [], points: promised }]
          : []),
        ...shown.map(
          (r, i): PointsRow => ({
            id: `${r.what}-${i}`,
            what: r.what,
            on: day(r.at),
            shops: r.shops,
            points: r.points,
          }),
        ),
      ],
      before:
        older.length === 0 || !oldest
          ? null
          : {
              on: day(oldest.at),
              orders: older.filter((r) => r.what === "earned" || r.what === "refunded").length,
              points: older.reduce((n, r) => n + r.points, 0),
            },
    };
  });
