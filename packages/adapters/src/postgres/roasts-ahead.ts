import { addDays, localTime, type RoastRhythm, roastDays } from "@hereabouts/core";
import type { Scoped } from "./actor";
import { loadShops, minutesOf } from "./menu";

/** Customers can order this far ahead. */
export const WEEKS_AHEAD = 4;

/**
 * Turns "every Tuesday" into real Tuesdays for the next weeks (table `roast`). Asked after every change of a
 * roast day, of the hours or of the days off, and every night. A roast that is there already keeps its times,
 * because customers have read them (docs/OWNERS.md, part 5). Runs as `hb_system`.
 */
export async function openRoastsAhead(trx: Scoped, now: Date, roasteryId: string): Promise<number> {
  const shop = (await loadShops(trx, now, [roasteryId])).get(roasteryId);
  if (!shop) return 0;
  const today = localTime(now, shop.timeZone).day;
  const rows = await trx
    .selectFrom("roast_schedule")
    .selectAll()
    .where("roastery_id", "=", roasteryId)
    .execute();
  const open = { weekdays: [...new Set(shop.hours.map((h) => h.weekday))], daysOff: shop.daysOff };

  const days = rows
    .map(
      (r): RoastRhythm => ({
        id: r.id,
        weekday: r.weekday,
        everyWeeks: r.every_weeks,
        firstOn: r.first_on,
        closes: { daysBefore: r.cutoff_days_before, at: minutesOf(r.cutoff_local) },
        pickup: { daysAfter: r.pickup_days_after, at: minutesOf(r.pickup_from_local) },
        boxesLeave: {
          daysAfter: r.boxes_leave_days_after,
          at: r.boxes_leave_local === null ? null : minutesOf(r.boxes_leave_local),
        },
        maxBags: r.max_bags,
      }),
    )
    .flatMap((rhythm) =>
      roastDays(rhythm, { ...open, timeZone: shop.timeZone }, today, addDays(today, WEEKS_AHEAD * 7)),
    )
    .filter((d) => d.orderBy > now);
  if (days.length === 0) return 0;

  const made = await trx
    .insertInto("roast")
    .values(
      days.map((d) => ({
        roastery_id: roasteryId,
        roast_schedule_id: d.rhythmId,
        roast_on: d.roastOn,
        cutoff_at: d.orderBy,
        pickup_from: d.pickupFrom,
        boxes_leave_at: d.boxesLeaveAt,
        max_bags: d.maxBags,
      })),
    )
    .onConflict((c) => c.columns(["roastery_id", "roast_on"]).doNothing())
    .executeTakeFirst();
  return Number(made.numInsertedOrUpdatedRows ?? 0);
}
