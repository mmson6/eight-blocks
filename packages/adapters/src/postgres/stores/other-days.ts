import type { OtherDays, Who } from "@eightblocks/core";
import { type RawBuilder, sql } from "kysely";
import type { Scoped } from "../actor";
import { asSystem } from "../roles";
import { tellScreensOfShop } from "./lock-screens";
import { mustWorkAt } from "./shops";

/** The rows are written as the person who has pressed: the database asks once more whether they work there. */
export function otherDayStore(trx: Scoped, who: Who, now: () => Date): OtherDays {
  const counted = async (query: ReturnType<typeof sql<{ n: number }>>): Promise<number> =>
    (await query.execute(trx)).rows[0]?.n ?? 0;
  /** Bags that somebody picks up: on the shelf on this day, or from a roast that is not ready yet, as far as `later` says so. */
  const bags = async (
    shopId: string,
    day: string,
    later: RawBuilder<boolean>,
  ): Promise<{ readonly id: string }[]> => {
    const { rows } = await sql<{ id: string }>`
      select o.id from orders o join roastery r on r.id = o.roastery_id left join roast x on x.id = o.roast_id
      where o.roastery_id = ${shopId} and o.fulfillment = 'pickup' and not o.is_test
        and ((o.status = 'ready' and o.hold_until >= ${day})
             or (o.status = 'expired' and o.hold_until >= ${day}::date - 7)
             or (o.status = 'placed' and o.roast_id is null)
             or (o.status in ('placed', 'scheduled', 'roasted') and ${later}))
      order by o.placed_at, o.number`.execute(trx);
    return rows;
  };
  return {
    async of(shopId, day) {
      const o = await trx
        .selectFrom("other_day")
        .select(["day", "is_closed", "opens", "closes", "note"])
        .where("roastery_id", "=", shopId)
        .where("day", "=", day)
        .executeTakeFirst();
      return o ? { day: o.day, isClosed: o.is_closed, opens: o.opens, closes: o.closes, note: o.note } : null;
    },
    async set(shopId, day, o) {
      await mustWorkAt(trx, who, shopId, "staff");
      const row = {
        is_closed: o.isClosed,
        opens: o.opens,
        closes: o.closes,
        note: o.note,
        set_by: o.by,
        set_at: o.at,
      };
      await trx
        .insertInto("other_day")
        .values({ roastery_id: shopId, day, ...row })
        .onConflict((c) => c.columns(["roastery_id", "day"]).doUpdateSet(row))
        .execute();
      await tellScreensOfShop(trx, shopId, now());
    },
    async remove(shopId, day) {
      await mustWorkAt(trx, who, shopId, "staff");
      const gone = await trx
        .deleteFrom("other_day")
        .where("roastery_id", "=", shopId)
        .where("day", "=", day)
        .executeTakeFirst();
      await tellScreensOfShop(trx, shopId, now());
      return gone.numDeletedRows > 0n;
    },
    bagsOn: (shopId, day) =>
      asSystem(trx, () =>
        bags(
          shopId,
          day,
          sql<boolean>`(coalesce(o.ready_by, x.pickup_from) at time zone r.timezone)::date = ${day}`,
        ),
      ),
    allBags: (shopId, day) => asSystem(trx, () => bags(shopId, day, sql<boolean>`true`)),
    roastsReadyIn: (shopId, { from, until }) =>
      asSystem(trx, async () => {
        const { rows } = await sql<{ id: string; planned: Date; pickup_from: Date }>`
          select x.id, coalesce(x.pickup_was, x.pickup_from) as planned, x.pickup_from
          from roast x join roastery r on r.id = x.roastery_id
          where x.roastery_id = ${shopId} and x.status <> 'cancelled'
            and (coalesce(x.pickup_was, x.pickup_from) at time zone r.timezone)::date <= ${until}::date
            and (x.pickup_from at time zone r.timezone)::date >= ${from}::date
          order by x.roast_on`.execute(trx);
        return rows.map((r) => ({ id: r.id, planned: r.planned, pickupFrom: r.pickup_from }));
      }),
    readyFrom: (roastId, { at, planned }) =>
      asSystem(trx, async () => {
        await trx
          .updateTable("roast")
          .set({ pickup_from: at, pickup_was: at.getTime() === planned.getTime() ? null : planned })
          .where("id", "=", roastId)
          .execute();
      }),
    ownHoursIn: (shopId, { from, until }) =>
      asSystem(trx, async () => {
        const { rows } = await sql<{ id: string; ready_by: Date }>`
          select o.id, o.ready_by from orders o join roastery r on r.id = o.roastery_id
          where o.roastery_id = ${shopId} and o.fulfillment = 'pickup' and not o.is_test
            and o.status in ('placed', 'scheduled', 'roasted')
            and (o.ready_by at time zone r.timezone)::date between ${from} and ${until}`.execute(trx);
        return rows.map((r) => ({ id: r.id, readyBy: r.ready_by }));
      }),
    boxesOn: (shopId, day) =>
      asSystem(trx, () =>
        counted(sql<{ n: number }>`
          select count(*)::int as n from orders where roastery_id = ${shopId} and fulfillment = 'shipping' and not is_test
            and status in ('placed', 'scheduled', 'roasted', 'ready') and leaves_on = ${day}`),
      ),
  };
}
