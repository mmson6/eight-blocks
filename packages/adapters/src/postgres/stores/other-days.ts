import type { OtherDays, Who } from "@eightblocks/core";
import { sql } from "kysely";
import type { Scoped } from "../actor";
import { asSystem } from "../roles";
import { tellLockScreens, wakeWidgets } from "./lock-screens";
import { mustWorkAt } from "./shops";

/** The rows are written as the person who has pressed: the database asks once more whether they work there. */
export function otherDayStore(trx: Scoped, who: Who, now: () => Date): OtherDays {
  /** "Open until 3:00 pm" on a lock screen is wrong now. */
  const tell = async (shopId: string) => {
    const orders = sql`select x.id from orders x where x.roastery_id = ${shopId} and x.fulfillment = 'pickup'
                         and x.status in ('placed', 'scheduled', 'roasted', 'ready')`;
    await tellLockScreens(trx, orders, now());
    await wakeWidgets(trx, orders, now());
  };
  const counted = async (query: ReturnType<typeof sql<{ n: number }>>): Promise<number> =>
    (await query.execute(trx)).rows[0]?.n ?? 0;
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
      await tell(shopId);
    },
    async remove(shopId, day) {
      await mustWorkAt(trx, who, shopId, "staff");
      const gone = await trx
        .deleteFrom("other_day")
        .where("roastery_id", "=", shopId)
        .where("day", "=", day)
        .executeTakeFirst();
      await tell(shopId);
      return gone.numDeletedRows > 0n;
    },
    bagsOn: (shopId, day) =>
      asSystem(trx, async () => {
        const { rows } = await sql<{ id: string }>`
          select o.id from orders o join roastery r on r.id = o.roastery_id left join roast x on x.id = o.roast_id
          where o.roastery_id = ${shopId} and o.fulfillment = 'pickup' and not o.is_test
            and ((o.status = 'ready' and o.hold_until >= ${day})
                 or (o.status = 'expired' and o.hold_until >= ${day}::date - 7)
                 or (o.status = 'placed' and o.roast_id is null)
                 or (o.status in ('placed', 'scheduled', 'roasted')
                     and (coalesce(o.ready_by, x.pickup_from) at time zone r.timezone)::date = ${day}))
          order by o.placed_at, o.number`.execute(trx);
        return rows;
      }),
    boxesOn: (shopId, day) =>
      asSystem(trx, () =>
        counted(sql<{ n: number }>`
          select count(*)::int as n from orders where roastery_id = ${shopId} and fulfillment = 'shipping' and not is_test
            and status in ('placed', 'scheduled', 'roasted', 'ready') and leaves_on = ${day}`),
      ),
  };
}
