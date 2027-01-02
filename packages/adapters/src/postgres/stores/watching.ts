import type { Watching } from "@eightblocks/core";
import { sql } from "kysely";
import type { Scoped } from "../actor";
import { loadShops } from "../menu";
import { CANNOT_LEAVE } from "../open-matters";
import { asSystem } from "../roles";

export function watchingStore(trx: Scoped, now: () => Date): Watching {
  return {
    tablets: () =>
      asSystem(trx, async () => {
        const rows = await trx
          .selectFrom("shop_device")
          .select(["id", "roastery_id", "added_at", "seen_at", "told_silent_on"])
          .where("signed_out_at", "is", null)
          .where("kind", "=", "tablet")
          .where("place", "in", ["counter", "all"])
          .where("is_behind", "=", false)
          .where("roastery_id", "is not", null)
          .execute();
        const shops = await loadShops(trx, now(), [...new Set(rows.flatMap((r) => r.roastery_id ?? []))]);
        return rows.flatMap((r) => {
          const shop = shops.get(r.roastery_id ?? "");
          return shop && r.added_at
            ? [{ id: r.id, shop, addedAt: r.added_at, seenAt: r.seen_at, toldOn: r.told_silent_on }]
            : [];
        });
      }),

    toldSilent: (deviceId, on) =>
      asSystem(trx, async () => {
        await trx.updateTable("shop_device").set({ told_silent_on: on }).where("id", "=", deviceId).execute();
      }),

    boxesWithoutLabel: (at) =>
      asSystem(trx, async () => {
        const { rows } = await sql<{ id: string; boxes: number }>`
          select r.id, count(*)::int as boxes from roastery r join orders o on o.roastery_id = r.id
          where r.mail_comes_at is not null and r.ships and not o.is_test and o.fulfillment = 'shipping'
            and o.status in ('placed', 'scheduled', 'roasted', 'ready') and not o.waits_for_address
            and o.leaves_on <= (${at} at time zone r.timezone)::date
            and not exists (select from shipment s where s.order_id = o.id and s.status = 'label')
            and not ${CANNOT_LEAVE}
          group by r.id`.execute(trx);
        const shops = await loadShops(
          trx,
          at,
          rows.map((r) => r.id),
        );
        return rows.flatMap((r) => {
          const shop = shops.get(r.id);
          return shop ? [{ shop, boxes: r.boxes }] : [];
        });
      }),

    phonesNotSeenSince: (before) =>
      asSystem(trx, () =>
        trx
          .selectFrom("device as d")
          .select("d.id")
          .where("d.app", "=", "roaster")
          .where("d.last_seen_at", "<", before)
          .where("d.warned_at", "is", null)
          .where((e) =>
            e.not(
              e.exists(
                e.selectFrom("shop_device as s").select("s.id").whereRef("s.user_id", "=", "d.user_id"),
              ),
            ),
          )
          .execute(),
      ),

    warned: (deviceId, at) =>
      asSystem(trx, async () => {
        await trx.updateTable("device").set({ warned_at: at }).where("id", "=", deviceId).execute();
      }),
  };
}
