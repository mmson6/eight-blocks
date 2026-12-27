import { cents, type OurDiscounts } from "@eightblocks/core";
import type { Scoped } from "../actor";
import { asSystem } from "../roles";

/** The first-order discount with its days (Web 10.14). */
export function ourDiscountStore(trx: Scoped): OurDiscounts {
  return {
    running: (now) =>
      asSystem(trx, async () => {
        const rows = await trx
          .selectFrom("promo_rule")
          .selectAll()
          .where("kind", "=", "first_order_at_roastery")
          .where("market_id", "is", null)
          .where("roastery_id", "is", null)
          .where("active", "=", true)
          .where((e) => e.or([e("ends_at", "is", null), e("ends_at", ">", now)]))
          .orderBy("starts_at")
          .forNoKeyUpdate()
          .execute();
        return rows.map((r) => ({
          id: r.id,
          amount: cents(r.amount_cents ?? 0),
          onlyOurCustomers: r.requires_platform_first_order,
          atMostOurFee: r.cap_to_platform_fee,
          startsAt: r.starts_at,
          endsAt: r.ends_at,
        }));
      }),

    add: (o) =>
      asSystem(trx, async () => {
        await trx
          .insertInto("promo_rule")
          .values({
            code: `FIRST_AT_ROASTERY_${o.startsAt.toISOString()}`,
            kind: "first_order_at_roastery",
            amount_cents: o.amount,
            percent_bps: null,
            requires_platform_first_order: o.onlyOurCustomers,
            cap_to_platform_fee: o.atMostOurFee,
            roastery_id: null,
            market_id: null,
            starts_at: o.startsAt,
            ends_at: o.endsAt,
            added_by: o.by,
          })
          .execute();
      }),

    end: (id, at) =>
      asSystem(trx, async () => {
        await trx.updateTable("promo_rule").set({ ends_at: at }).where("id", "=", id).execute();
      }),

    remove: (id) =>
      asSystem(trx, async () => {
        await trx.deleteFrom("promo_rule").where("id", "=", id).execute();
      }),
  };
}
