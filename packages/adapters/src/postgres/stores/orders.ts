import {
  type Address,
  ChangedMeanwhile,
  cents,
  localTime,
  NotFound,
  type OrderItem,
  type OrderRecord,
  type OrderStatus,
  type Orders,
  type PlainDate,
} from "@hereabouts/core";
import { sql } from "kysely";
import type { Scoped } from "../actor";
import { loadShops } from "../menu";
import { asSystem } from "../roles";

const CHECK_VIOLATION = "23514";

export function orderStore(trx: Scoped, now: () => Date): Orders {
  /** The person decides which orders they may see. What stands in them is then read by our own code. */
  async function load(ids: readonly string[]): Promise<OrderRecord[]> {
    if (ids.length === 0) return [];
    return asSystem(trx, async () => {
      const rows = await trx
        .selectFrom("orders as o")
        .innerJoin("checkout as c", "c.id", "o.checkout_id")
        .leftJoin("auth_user as u", "u.id", "c.user_id")
        .leftJoin("roast as r", "r.id", "o.roast_id")
        .leftJoin("order_transfer as t", "t.order_id", "o.id")
        .selectAll("o")
        .select([
          "c.guest_email",
          "u.email as user_email",
          "r.pickup_from",
          "r.boxes_leave_at",
          "t.released_at",
          "t.card_fee_cents",
        ])
        .select(
          sql<Date>`coalesce(
            (select max(e.occurred_at) from order_event e where e.order_id = o.id and e.kind = any (
              case o.status
                when 'placed' then array['placed', 'moved']
                when 'scheduled' then array['scheduled', 'undone']
                when 'roasted' then array['roasted', 'returned']
                when 'ready' then array['ready', 'undone']
                when 'shipped' then array['shipped', 'reshipped']
                when 'fulfilled' then array['handed_over', 'delivered']
                when 'expired' then array['expired']
                when 'cancelled' then array['cancelled']
                when 'refunded' then array['refunded']
                else array['placed'] end)),
            o.placed_at, o.created_at)`.as("status_since"),
        )
        .select(
          sql<boolean>`coalesce((select s.status = 'returned' from shipment s where s.order_id = o.id
                                 order by s.created_at desc limit 1), false)`.as("came_back"),
        )
        .where("o.id", "in", [...ids])
        .orderBy("o.number")
        .execute();
      const items = await trx
        .selectFrom("order_item as i")
        .innerJoin("product_variant as v", "v.id", "i.product_variant_id")
        .selectAll("i")
        .select("v.product_id")
        .where("i.order_id", "in", [...ids])
        .orderBy("i.name_snapshot")
        .execute();
      const shops = await loadShops(trx, now(), [...new Set(rows.map((r) => r.roastery_id))]);
      return rows.map((o): OrderRecord => {
        const shop = shops.get(o.roastery_id);
        if (!shop) throw new NotFound("roastery");
        const fee = o.fee_snapshot as { cardFeeCents?: number } | null;
        return {
          id: o.id,
          number: o.number,
          checkoutId: o.checkout_id,
          shop,
          person: { userId: o.user_id, email: o.guest_email ?? o.user_email },
          status: o.status,
          statusSince: o.status_since,
          fulfillment: o.fulfillment,
          changeUntil: o.change_until,
          cameBack: o.came_back,
          isNewBag: o.replaces_order_id !== null,
          pickupName: o.pickup_name,
          shipTo: o.ship_to as unknown as Address | null,
          roastId: o.roast_id,
          roastOn: o.roast_date,
          pickupFrom: o.pickup_from,
          boxesLeaveAt: o.boxes_leave_at,
          holdUntil: o.hold_until,
          arrives:
            o.arrives_from && o.arrives_until ? { from: o.arrives_from, until: o.arrives_until } : null,
          coffee: cents(o.subtotal_cents),
          ours: cents(o.discount_cents + o.points_cents),
          shipping: cents(o.shipping_cents),
          tax: cents(o.tax_cents),
          total: cents(o.total_cents),
          commission: cents(o.fee_cents),
          cardFee: cents(o.card_fee_cents ?? fee?.cardFeeCents ?? 0),
          taxFiledBy: o.tax_filed_by,
          pointsUsed: o.points_used,
          acquisition: o.acquisition,
          orderSeq: o.order_seq,
          isTest: o.is_test,
          placedAt: o.placed_at,
          releasedAt: o.released_at,
          newBag:
            o.replaces_order_id && o.new_bag_on
              ? { forOrderId: o.replaces_order_id, on: o.new_bag_on }
              : null,
          items: items
            .filter((i) => i.order_id === o.id)
            .map(
              (i): OrderItem => ({
                id: i.id,
                variantId: i.product_variant_id,
                productId: i.product_id,
                name: i.name_snapshot,
                size: i.size_snapshot,
                grams: i.grams ?? 0,
                grind: i.grind,
                quantity: i.quantity,
                price: cents(i.unit_price_cents),
                roastedOn: i.roasted_on,
              }),
            ),
        };
      });
    });
  }

  return {
    async get(ref) {
      // As the person who asks: row-level security leaves out what is not theirs. Then the lock.
      let visible = trx.selectFrom("orders").select("id");
      visible = "id" in ref ? visible.where("id", "=", ref.id) : visible.where("number", "=", ref.number);
      const found = await visible.executeTakeFirst();
      if (!found) throw new NotFound("order");
      await asSystem(trx, () =>
        trx.selectFrom("orders").select("id").where("id", "=", found.id).forUpdate().execute(),
      );
      const [order] = await load([found.id]);
      if (!order) throw new NotFound("order");
      return order;
    },

    async ofCheckout(checkoutId) {
      const rows = await trx
        .selectFrom("orders")
        .select("id")
        .where("checkout_id", "=", checkoutId)
        .execute();
      return load(rows.map((r) => r.id));
    },

    async ofRoast(roastId, statuses) {
      const rows = await trx
        .selectFrom("orders as o")
        .select("o.id")
        .where((e) =>
          e.or([
            e("o.roast_id", "=", roastId),
            e.exists(
              e
                .selectFrom("order_item as i")
                .select("i.id")
                .whereRef("i.order_id", "=", "o.id")
                .where("i.roast_id", "=", roastId),
            ),
          ]),
        )
        .where("o.status", "in", [...statuses])
        .orderBy("o.number")
        .execute();
      return load(rows.map((r) => r.id));
    },

    async step(order, { to, event, at, by, proof, note, change }) {
      await asSystem(trx, async () => {
        try {
          const result = await trx
            .updateTable("orders")
            .set({
              ...(to === order.status ? {} : { status: to }),
              ...(order.status === "draft" && to === "placed" ? { placed_at: at } : {}),
              ...(change?.roastId === undefined ? {} : { roast_id: change.roastId }),
              ...(change?.roastOn === undefined ? {} : { roast_date: change.roastOn }),
              ...(change?.changeUntil === undefined ? {} : { change_until: change.changeUntil }),
              ...(change?.readyAt === undefined ? {} : { ready_at: change.readyAt }),
              ...(change?.holdUntil === undefined ? {} : { hold_until: change.holdUntil }),
              ...(change?.fulfilledAt === undefined ? {} : { fulfilled_at: change.fulfilledAt }),
              ...(change?.fulfillment === undefined ? {} : { fulfillment: change.fulfillment }),
              ...(change?.pickupName === undefined ? {} : { pickup_name: change.pickupName }),
              ...(change?.shipTo === undefined
                ? {}
                : { ship_to: change.shipTo === null ? null : JSON.stringify(change.shipTo) }),
              ...(change?.arrives === undefined
                ? {}
                : {
                    arrives_from: change.arrives?.from ?? null,
                    arrives_until: change.arrives?.until ?? null,
                  }),
              updated_at: at,
            })
            .where("id", "=", order.id)
            .where("status", "=", order.status)
            .executeTakeFirst();
          if (result.numUpdatedRows !== 1n) throw new ChangedMeanwhile(order.number);
        } catch (error) {
          // The second lock in the database said no (`order_step_is_possible`).
          if ((error as { code?: string }).code === CHECK_VIOLATION) {
            throw new ChangedMeanwhile(order.number, { cause: error });
          }
          throw error;
        }
        await writeEvent(trx, order.id, event, at, by, proof, note);
      });
    },

    note: (orderId, event, at, by, note) =>
      asSystem(trx, () => writeEvent(trx, orderId, event, at, by, undefined, note)),

    takeFromShelf: (order) =>
      asSystem(trx, async () => {
        for (const item of order.items) {
          if (item.roastedOn === null) continue;
          const taken = await trx
            .updateTable("product_variant")
            .set((e) => ({ ready_quantity: e("ready_quantity", "-", item.quantity) }))
            .where("id", "=", item.variantId)
            .where("ready_quantity", ">=", item.quantity)
            .where("ready_roasted_on", "=", item.roastedOn)
            .executeTakeFirst();
          if (taken.numUpdatedRows !== 1n) return false;
        }
        return true;
      }),

    putBackOnShelf: (order) =>
      asSystem(trx, async () => {
        for (const item of order.items) {
          if (item.roastedOn === null) continue;
          await trx
            .updateTable("product_variant")
            .set((e) => ({ ready_quantity: e("ready_quantity", "+", item.quantity) }))
            .where("id", "=", item.variantId)
            .where("ready_roasted_on", "=", item.roastedOn)
            .execute();
        }
      }),

    hasNoRoom: (order) =>
      asSystem(trx, async () => {
        const { rows } = await sql<{ full: boolean }>`
          select exists (
            select 1 from order_item mine
            join roast r on r.id = mine.roast_id
            join product_variant mv on mv.id = mine.product_variant_id
            join product p on p.id = mv.product_id
            where mine.order_id = ${order.id}
              and (r.max_bags < (select sum(i.quantity) from order_item i join orders o on o.id = i.order_id
                                 where i.roast_id = r.id and o.status in ('placed', 'scheduled') and not o.is_test
                                   and o.replaces_order_id is null)
                   or p.max_bags_per_roast < (select sum(i.quantity) from order_item i
                                 join orders o on o.id = i.order_id
                                 join product_variant v on v.id = i.product_variant_id
                                 where i.roast_id = r.id and v.product_id = p.id
                                   and o.status in ('placed', 'scheduled') and not o.is_test
                                   and o.replaces_order_id is null))
          ) as full`.execute(trx);
        return rows[0]?.full ?? false;
      }),

    owe: (order, amount) =>
      asSystem(trx, async () => {
        await trx
          .insertInto("order_transfer")
          .values({
            order_id: order.id,
            roastery_id: order.shop.id,
            amount_cents: amount,
            card_fee_cents: order.cardFee,
          })
          .execute();
      }),

    release: (orderId, at) =>
      asSystem(trx, async () => {
        const done = await trx
          .updateTable("order_transfer")
          .set({ released_at: at })
          .where("order_id", "=", orderId)
          .where("released_at", "is", null)
          .executeTakeFirst();
        return done.numUpdatedRows === 1n;
      }),

    takeBackRelease: (orderId) =>
      asSystem(trx, async () => {
        await trx
          .updateTable("order_transfer")
          .set({ released_at: null })
          .where("order_id", "=", orderId)
          .where("payout_id", "is", null)
          .execute();
      }),
  };
}

type EventArgs = Parameters<Orders["note"]>;

async function writeEvent(
  trx: Scoped,
  orderId: string,
  kind: EventArgs[1],
  at: Date,
  by: EventArgs[3],
  proof?: "name" | "code" | "qr",
  note?: string,
) {
  await trx
    .insertInto("order_event")
    .values({
      order_id: orderId,
      kind,
      occurred_at: at,
      actor_kind: by.kind,
      actor_user_id: by.kind === "system" ? null : by.userId,
      proof: proof ?? null,
      note: note ?? null,
    })
    .execute();
}

/** Today at this shop. */
export const todayAt = (now: Date, timeZone: string): PlainDate => localTime(now, timeZone).day;
export type { OrderStatus };
