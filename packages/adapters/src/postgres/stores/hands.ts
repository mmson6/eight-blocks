import type { Hands, PackedBag, Who } from "@eightblocks/core";
import { sql } from "kysely";
import type { Scoped } from "../actor";
import { itBegins } from "../roast-plan";
import { asSystem } from "../roles";
import { mustWorkAt } from "./shops";

/**
 * The ready bags of a cancelled order can be bought again, except those that stand apart already (`putBackOnShelf`). A tap that waited for a signal
 * comes later than the cancel, and then such a bag changes its place once more. For all other bags this finds nothing.
 */
const readyBagsOfCancelled = (trx: Scoped, shopId: string, bags: readonly PackedBag[]) =>
  asSystem(trx, async () => {
    const { rows } = await sql<{
      id: string;
      product_variant_id: string;
      roasted_on: string;
      quantity: number;
      is_apart: boolean;
    }>`
      select i.id, i.product_variant_id, i.roasted_on, i.quantity,
        exists (select 1 from packed_bag b where b.order_item_id = i.id) as is_apart
      from order_item i join orders o on o.id = i.order_id
      where i.id = any(${bags.map((b) => b.itemId)}::uuid[]) and o.roastery_id = ${shopId} and o.status = 'cancelled'
        and i.roast_id is null and i.roasted_on is not null`.execute(trx);
    return rows;
  });

/** What several people of a shop do at the same time (`use-cases/work/hands.ts`). Written as the person, so the database asks once more. */
export function handStore(trx: Scoped, who: Who): Hands {
  /** A blend that only one café gets. Staff do not read price lists, but they roast what is on them. */
  const isForACafe = (shopId: string, id: string): Promise<boolean> =>
    asSystem(trx, async () => {
      const found = await trx
        .selectFrom("wholesale_coffee")
        .select("id")
        .where("id", "=", id)
        .where("roastery_id", "=", shopId)
        .where("product_id", "is", null)
        .executeTakeFirst();
      return found !== undefined;
    });
  const putForCafe = async (
    shopId: string,
    b: Parameters<Hands["putIn"]>[1] & { readonly roastedLb: number | null },
    by: string,
    at: Date,
  ) => {
    await itBegins(trx, shopId, { roastId: b.roastId, coffeeId: b.productId }, at);
    const row = { green_lb: b.greenLb, roasted_lb: b.roastedLb, weighed_at: at, weighed_by: by };
    await trx
      .insertInto("cafe_batch")
      .values({ roast_id: b.roastId, coffee_id: b.productId, number: b.number, roastery_id: shopId, ...row })
      .onConflict((c) => c.columns(["roast_id", "coffee_id", "number"]).doUpdateSet(row))
      .execute();
  };
  return {
    async tick(shopId, bags, { packed, by, at }) {
      await mustWorkAt(trx, who, shopId, "staff");
      if (bags.length === 0) return;
      const before = await readyBagsOfCancelled(trx, shopId, bags);
      const list = JSON.stringify(bags.map((b) => ({ item: b.itemId, bag: b.bag })));
      const these = sql`jsonb_to_recordset(${list}::jsonb) as t(item uuid, bag smallint)`;
      if (packed)
        await asSystem(trx, () =>
          sql`
            insert into packed_bag (order_item_id, bag, roastery_id, packed_at, packed_by)
            select i.id, t.bag, o.roastery_id, ${at}::timestamptz, ${by}
            from ${these} join order_item i on i.id = t.item join orders o on o.id = i.order_id
            where o.roastery_id = ${shopId} and t.bag <= i.quantity * greatest(1, jsonb_array_length(coalesce(i.made_of, '[]')))
            on conflict do nothing`.execute(trx),
        );
      else
        await sql`
          delete from packed_bag p using ${these}
          where p.order_item_id = t.item and p.bag = t.bag and p.roastery_id = ${shopId}`.execute(trx);
      if (before.length === 0) return;
      const after = await readyBagsOfCancelled(trx, shopId, bags);
      for (const b of before) {
        const isApart = after.some((x) => x.id === b.id && x.is_apart);
        if (isApart === b.is_apart) continue;
        await asSystem(trx, () =>
          sql`update product_variant set ready_quantity = greatest(ready_quantity + ${isApart ? -b.quantity : b.quantity}::int, 0)
              where id = ${b.product_variant_id} and ready_roasted_on = ${b.roasted_on}`.execute(trx),
        );
      }
    },

    async sortRoast(shopId, productIds) {
      await mustWorkAt(trx, who, shopId, "staff");
      await trx.deleteFrom("roast_order").where("roastery_id", "=", shopId).execute();
      if (productIds.length > 0)
        await sql`
          insert into roast_order (roastery_id, product_id, place)
          select p.roastery_id, p.id, x.place from unnest(${[...productIds]}::uuid[]) with ordinality as x(id, place)
          join product p on p.id = x.id where p.roastery_id = ${shopId}`.execute(trx);
      await asSystem(trx, () =>
        sql`
          update wholesale_coffee c
          set roast_place = (select x.place from unnest(${[...productIds]}::uuid[]) with ordinality as x(id, place) where x.id = c.id)
          where c.roastery_id = ${shopId} and c.product_id is null`.execute(trx),
      );
    },

    async putIn(shopId, batch, by, at) {
      await mustWorkAt(trx, who, shopId, "staff");
      const { roastId, productId, number, greenLb } = batch;
      if (await isForACafe(shopId, productId))
        return putForCafe(shopId, { ...batch, roastedLb: null }, by, at);
      await itBegins(trx, shopId, { roastId, coffeeId: productId }, at);
      const row = { green_lb: greenLb, is_checked: greenLb === null, weighed_at: at, weighed_by: by };
      await trx
        .insertInto("batch_in_work")
        .values({ roast_id: roastId, product_id: productId, number, roastery_id: shopId, ...row })
        .onConflict((c) => c.columns(["roast_id", "product_id", "number"]).doUpdateSet(row))
        .execute();
    },
    async takeOut(shopId, { roastId, productId, number }) {
      await mustWorkAt(trx, who, shopId, "staff");
      await trx
        .deleteFrom("batch_in_work")
        .where("roast_id", "=", roastId)
        .where("product_id", "=", productId)
        .where("number", "=", number)
        .where("roastery_id", "=", shopId)
        .execute();
      await trx
        .deleteFrom("cafe_batch")
        .where("roast_id", "=", roastId)
        .where("coffee_id", "=", productId)
        .where("number", "=", number)
        .where("roastery_id", "=", shopId)
        .execute();
    },
    async weighForCafe(shopId, batch, by, at) {
      await mustWorkAt(trx, who, shopId, "staff");
      if (!(await isForACafe(shopId, batch.productId))) return false;
      await putForCafe(shopId, batch, by, at);
      return true;
    },

    async printed(shopId, what, at) {
      await mustWorkAt(trx, who, shopId, "staff");
      await asSystem(trx, () =>
        trx
          .updateTable("roastery")
          .set({ printed_last: what, printed_last_at: at })
          .where("id", "=", shopId)
          .execute(),
      );
    },

    async habits(shopId, h) {
      await mustWorkAt(trx, who, shopId, "staff");
      const set = {
        ...(h.mailComesAt === undefined ? {} : { mail_comes_at: h.mailComesAt }),
        ...(h.stickerWithAddress === undefined ? {} : { sticker_with_address: h.stickerWithAddress }),
      };
      if (Object.keys(set).length === 0) return;
      await asSystem(trx, () => trx.updateTable("roastery").set(set).where("id", "=", shopId).execute());
    },

    async counted(shopId, by, at) {
      await mustWorkAt(trx, who, shopId, "staff");
      await asSystem(trx, () =>
        trx
          .updateTable("roastery")
          .set({ shelf_counted_at: at, shelf_counted_by: by })
          .where("id", "=", shopId)
          .execute(),
      );
    },

    async leaveOut(roastId, productId, by, at) {
      await trx
        .insertInto("roast_without")
        .values({ roast_id: roastId, product_id: productId, set_by: by, set_at: at })
        .onConflict((c) => c.doNothing())
        .execute();
    },
    async putBack(productId, roastId) {
      let query = trx.deleteFrom("roast_without").where("product_id", "=", productId);
      query = roastId
        ? query.where("roast_id", "=", roastId)
        : query.where("roast_id", "in", (q) =>
            q.selectFrom("roast").select("id").where("status", "=", "open"),
          );
      return (await query.executeTakeFirst()).numDeletedRows > 0n;
    },
    regularsIn: (roastId, productId) =>
      asSystem(trx, async () => {
        const rows = await trx
          .selectFrom("subscription_turn as t")
          .innerJoin("subscription as s", "s.id", "t.subscription_id")
          .innerJoin("product_variant as v", "v.id", "s.product_variant_id")
          .select("s.id")
          .where("t.roast_id", "=", roastId)
          .where("t.status", "in", ["planned", "set_aside", "card_failed"])
          .where("s.status", "=", "active")
          .where((e) =>
            e.or([
              e("v.product_id", "=", productId),
              // A set with this coffee in it.
              e.exists(
                e
                  .selectFrom("product_set_item as p")
                  .select("p.set_id")
                  .whereRef("p.set_id", "=", "v.product_id")
                  .where("p.product_id", "=", productId),
              ),
            ]),
          )
          .orderBy("s.id")
          .execute();
        return rows.map((x) => x.id);
      }),
  };
}
