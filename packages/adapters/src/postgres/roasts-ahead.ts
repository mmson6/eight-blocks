import {
  addDays,
  localTime,
  openDaysOf,
  type RoastRhythm,
  readyWhenOpen,
  roastDays,
  WEEKS_AHEAD,
} from "@eightblocks/core";
import type { Scoped } from "./actor";
import { loadShops, minutesOf } from "./menu";

/**
 * Turns "every Tuesday" into real Tuesdays for the next weeks (table `roast`). Asked after every change of a
 * roast day, of the hours or of the days off, and every night. A roast that is there already keeps its times,
 * because customers have read them (docs/OWNERS.md, part 5). Runs as `eb_system`.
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
  const open = openDaysOf(shop);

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
      days.map((d) => {
        // On a single day the door may open later (8.16).
        const at = readyWhenOpen(shop, d.pickupFrom);
        return {
          roastery_id: roasteryId,
          roast_schedule_id: d.rhythmId,
          roast_on: d.roastOn,
          cutoff_at: d.orderBy,
          pickup_from: at,
          pickup_was: at.getTime() === d.pickupFrom.getTime() ? null : d.pickupFrom,
          boxes_leave_at: d.boxesLeaveAt,
          max_bags: d.maxBags,
        };
      }),
    )
    // One that was not in the plan for a while is there again. One that the shop called off or moved is not.
    .onConflict((c) =>
      c
        .columns(["roastery_id", "roast_on"])
        .doUpdateSet((e) => ({
          status: "open",
          off_because: null,
          roast_schedule_id: e.ref("excluded.roast_schedule_id"),
          cutoff_at: e.ref("excluded.cutoff_at"),
          pickup_from: e.ref("excluded.pickup_from"),
          pickup_was: e.ref("excluded.pickup_was"),
          boxes_leave_at: e.ref("excluded.boxes_leave_at"),
          max_bags: e.ref("excluded.max_bags"),
        }))
        .where("roast.off_because", "=", "not_planned"),
    )
    .executeTakeFirst();
  return Number(made.numInsertedOrUpdatedRows ?? 0);
}
