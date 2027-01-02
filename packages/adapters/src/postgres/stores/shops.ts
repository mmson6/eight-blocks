import { localTime, NotFound, promisedOn, type Shops, type TestOrders, type Who } from "@eightblocks/core";
import { sql } from "kysely";
import type { Scoped } from "../actor";
import { customerOf } from "../customer";
import { asSystem } from "../roles";
import { freeCode } from "./pickup-code";

/** Whether this person works there is asked by the database itself, before anything is written with more rights. */
export async function mustWorkAt(
  trx: Scoped,
  who: Who,
  roasteryId: string,
  as: "member" | "staff" | "manager" | "owner" | "numbers" = "staff",
): Promise<void> {
  if (who.kind === "system") return;
  const { rows } = await sql<{ yes: boolean }>`
    select ${roasteryId}::uuid = any (app_roastery_ids(${as})) as yes`.execute(trx);
  if (rows[0]?.yes !== true) throw new NotFound("roastery");
}

export function shopStore(trx: Scoped, who: Who): Shops {
  return {
    async todayAt(id, now) {
      const r = await trx.selectFrom("roastery").select("timezone").where("id", "=", id).executeTakeFirst();
      if (!r) throw new NotFound("roastery");
      return localTime(now, r.timezone).day;
    },
    async withSlug(slug) {
      const row = await trx
        .selectFrom("roastery as r")
        .select("r.id")
        .where("r.slug", "=", slug)
        .where((e) =>
          e.exists(
            e.selectFrom("roastery_member as m").select("m.user_id").whereRef("m.roastery_id", "=", "r.id"),
          ),
        )
        .executeTakeFirst();
      return row ?? null;
    },
    async get(id) {
      await mustWorkAt(trx, who, id);
      return asSystem(trx, async () => {
        const r = await trx
          .selectFrom("roastery")
          .select(["id", "name", "status", "timezone"])
          .where("id", "=", id)
          .forNoKeyUpdate()
          .executeTakeFirst();
        if (!r) throw new NotFound("roastery");
        return { id: r.id, name: r.name, status: r.status, timeZone: r.timezone };
      });
    },

    async pause(id, { at, until, note }) {
      await mustWorkAt(trx, who, id, "manager");
      return asSystem(trx, async () => {
        const was = await trx
          .selectFrom("roastery")
          .select(["status", "accepts_orders", "paused_until"])
          .where("id", "=", id)
          .executeTakeFirstOrThrow();
        const isOn = was.status === "paused";
        if (isOn && !was.accepts_orders) return "never";
        const isSame = isOn && was.paused_until === until;
        await trx
          .updateTable("roastery")
          .set({
            status: "paused",
            paused_until: until,
            pause_reason: note,
            ...(isOn ? {} : { paused_at: at }),
            ...(isSame ? {} : { pause_reminded_at: null, pause_changed_at: isOn ? at : null }),
          })
          .where("id", "=", id)
          .execute();
        return isSame ? "same_day" : isOn ? "another_day" : "begins";
      });
    },

    async resume(id) {
      await mustWorkAt(trx, who, id, "manager");
      return asSystem(trx, async () => {
        const shop = await trx
          .selectFrom("roastery")
          .select(["status", "accepts_orders"])
          .where("id", "=", id)
          .executeTakeFirst();
        if (!shop?.accepts_orders) return "never";
        if (shop.status !== "paused") return "already";
        await trx
          .updateTable("roastery")
          .set({
            status: "active",
            paused_at: null,
            paused_until: null,
            pause_reason: null,
            pause_reminded_at: null,
            pause_changed_at: null,
          })
          .where("id", "=", id)
          .execute();
        return "now";
      });
    },

    paused: () =>
      asSystem(trx, async () => {
        const rows = await trx
          .selectFrom("roastery")
          .select(["id", "timezone", "paused_at", "paused_until", "pause_changed_at", "pause_reminded_at"])
          .where("status", "=", "paused")
          // One that is leaving stays closed, and we do not ask it whether it forgot.
          .where("accepts_orders", "=", true)
          .execute();
        return rows.flatMap((r) =>
          r.paused_at
            ? [
                {
                  id: r.id,
                  timeZone: r.timezone,
                  at: r.paused_at,
                  until: r.paused_until,
                  changedAt: r.pause_changed_at,
                  remindedAt: r.pause_reminded_at,
                },
              ]
            : [],
        );
      }),

    reminded: (id, at) =>
      asSystem(trx, async () => {
        await trx.updateTable("roastery").set({ pause_reminded_at: at }).where("id", "=", id).execute();
      }),
  };
}

export function testOrderStore(trx: Scoped, who: Who, secrets: { code(length: number): string }): TestOrders {
  return {
    openAt: (roasteryId) =>
      asSystem(trx, async () => {
        const o = await trx
          .selectFrom("orders")
          .select("number")
          .where("roastery_id", "=", roasteryId)
          .where("is_test", "=", true)
          .where("is_sample", "=", false)
          .orderBy("created_at", "desc")
          .limit(1)
          .executeTakeFirst();
        return o?.number ?? null;
      }),

    async place({ by, coffee, size, roast, at }) {
      const { shop } = coffee;
      await mustWorkAt(trx, who, shop.id, "manager");
      return asSystem(trx, async () => {
        const person = await trx
          .selectFrom("auth_user")
          .select("name")
          .where("id", "=", by)
          .executeTakeFirst();
        const c = await trx
          .insertInto("checkout")
          .values({
            customer_id: customerOf(by),
            user_id: by,
            status: "paid",
            total_cents: 0,
            created_at: at,
            paid_at: at,
          })
          .returning(["id", "number"])
          .executeTakeFirstOrThrow();
        const get = shop.pickup || !shop.ships ? ("pickup" as const) : ("shipping" as const);
        const number = `EB-${c.number}`;
        const order = await trx
          .insertInto("orders")
          .values({
            checkout_id: c.id,
            user_id: by,
            roastery_id: shop.id,
            number,
            status: "placed",
            fulfillment: get,
            roast_id: roast?.id ?? null,
            roast_date: roast?.roastOn ?? null,
            change_until: roast?.orderBy ?? null,
            pickup_code: await freeCode(trx, secrets, shop.id),
            pickup_name: person?.name || "Test",
            ship_to:
              get === "shipping"
                ? JSON.stringify({
                    recipient: person?.name || "Test",
                    street: shop.street ?? "",
                    unit: null,
                    city: shop.town ?? "",
                    region: shop.region,
                    postalCode: shop.postalCode ?? "",
                  })
                : null,
            subtotal_cents: size.price,
            total_cents: size.price,
            acquisition: "platform",
            order_seq: "repeat",
            fee_bps: 0,
            fee_cents: 0,
            fee_snapshot: JSON.stringify({ rateBps: 0, cardFeeCents: 0, test: true }),
            tax_filed_by: shop.market.taxFiledBy,
            city_rules: JSON.stringify(promisedOn(shop.market)),
            is_test: true,
            placed_at: at,
            created_at: at,
          })
          .returning("id")
          .executeTakeFirstOrThrow();
        await trx
          .insertInto("order_item")
          .values({
            order_id: order.id,
            product_variant_id: size.variantId,
            name_snapshot: coffee.name,
            size_snapshot: size.label,
            grams: size.grams,
            grind: size.grinds[0] ?? "whole_bean",
            unit_price_cents: size.price,
            quantity: 1,
            roast_id: roast?.id ?? null,
            // Without a roast ahead it is like a bag from the shelf, and that one has a day on it.
            roasted_on: roast ? null : localTime(at, shop.timeZone).day,
          })
          .execute();
        await trx
          .insertInto("order_event")
          .values({
            order_id: order.id,
            kind: "placed",
            occurred_at: at,
            actor_kind: "customer",
            actor_user_id: by,
          })
          .execute();
        return { checkoutId: c.id, orderId: order.id, number };
      });
    },

    remove: (checkoutId) =>
      asSystem(trx, async () => {
        await removeAll(trx, [checkoutId]);
      }),

    removeBefore: (before) =>
      asSystem(trx, async () => {
        const old = await trx
          .selectFrom("orders")
          .select("checkout_id")
          .where("is_test", "=", true)
          // Those of the made-up shop go together, after midnight.
          .where("is_sample", "=", false)
          .where("created_at", "<", before)
          .execute();
        await removeAll(
          trx,
          old.map((o) => o.checkout_id),
        );
        return old.length;
      }),
  };
}

/** The database itself refuses to remove anything that is not a test order. */
async function removeAll(trx: Scoped, checkoutIds: readonly string[]): Promise<void> {
  for (const id of new Set(checkoutIds)) {
    await sql`select remove_test_order(${id}::uuid)`.execute(trx);
  }
}
