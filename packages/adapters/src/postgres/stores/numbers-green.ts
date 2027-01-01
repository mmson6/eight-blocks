import { localTime, type Numbers, type PlainDate, type Who } from "@eightblocks/core";
import { sql } from "kysely";
import type { Scoped } from "../actor";
import { itBegins } from "../roast-plan";
import { ownRows } from "./numbers-rows";
import { mustWorkAt } from "./shops";

/** Green coffee: who sells it, what came, what was roasted of it, and what is still on its way. */
export function greenRows(trx: Scoped, who: Who) {
  const { one, save, forget } = ownRows(trx, who);

  return {
    saveSupplier: (shopId, s, at) =>
      save(
        "supplier",
        shopId,
        s.id,
        { name: s.name, contact: s.contact, email: s.email, lead_days: s.leadDays, pay_when: s.payWhen },
        { created_at: at },
      ),

    saveLot: (shopId, l, at) =>
      save(
        "green_lot",
        shopId,
        l.id,
        {
          supplier_id: l.supplierId,
          name: l.name,
          lot_code: l.code,
          harvest: l.harvest,
          bag_lb: l.bagLb,
          safety_days: l.safetyDays,
          is_last: l.isLast,
          closed_on: l.closed ? localTime(at, "UTC").day : null,
        },
        { created_at: at },
      ),

    async madeOf(shopId, coffeeId, parts) {
      await mustWorkAt(trx, who, shopId, "manager");
      await trx
        .deleteFrom("coffee_made_of")
        .where("product_id", "=", coffeeId)
        .where("roastery_id", "=", shopId)
        .execute();
      if (parts.length === 0) return;
      await trx
        .insertInto("coffee_made_of")
        .values(
          parts.map((p) => ({
            product_id: coffeeId,
            green_lot_id: p.lotId,
            roastery_id: shopId,
            share_bps: p.shareBps,
          })),
        )
        .execute();
    },

    buy: (shopId, b, by, at) =>
      save(
        "green_purchase",
        shopId,
        b.id,
        {
          green_lot_id: b.lotId,
          pounds: b.pounds,
          cents_per_lb: b.centsPerLb,
          ordered_on: b.orderedOn,
          expected_on: b.expectedOn,
          arrived_on: b.arrivedOn,
          ...(b.receiptId ? { receipt_id: b.receiptId } : {}),
          // Whoever types what it cost has all of it.
          needs_price: false,
          ...(b.corrected ? { corrected_at: at, corrected_by: by } : {}),
        },
        { added_by: by, created_at: at },
      ),

    forgetPurchase: (shopId, id) => forget("green_purchase", shopId, id),

    async count(shopId, counts, by, at) {
      await mustWorkAt(trx, who, shopId);
      if (counts.length === 0) return;
      await trx
        .insertInto("green_count")
        .values(
          counts.map((c) => ({
            roastery_id: shopId,
            green_lot_id: c.lotId,
            counted_at: at,
            pounds: c.pounds,
            books_pounds: c.books,
            counted_by: by,
          })),
        )
        .execute();
    },

    async countShelf(shopId, on, counts, by) {
      await mustWorkAt(trx, who, shopId);
      for (const c of counts) {
        await trx
          .insertInto("roasted_count")
          .values({
            roastery_id: shopId,
            product_variant_id: c.sizeId,
            counted_on: on,
            bags: c.bags,
            counted_by: by,
          })
          .onConflict((x) =>
            x.columns(["product_variant_id", "counted_on"]).doUpdateSet({ bags: c.bags, counted_by: by }),
          )
          .execute();
      }
    },

    async addBatch(shopId, b, by, at) {
      await mustWorkAt(trx, who, shopId);
      // Weighed only afterwards, in one go. A file brings roasts of last year, and nobody changes those anymore.
      if (b.roastId && !b.externalId)
        await itBegins(trx, shopId, { roastId: b.roastId, coffeeId: b.coffeeId }, at);
      const row = await trx
        .insertInto("roast_batch")
        .values({
          roastery_id: shopId,
          product_id: b.coffeeId,
          roast_id: b.roastId,
          batch_number: b.number,
          roasted_at: b.at,
          green_lb: b.greenLb,
          roasted_lb: b.roastedLb,
          note: b.note,
          comes_from: b.externalId ? "file" : "typed",
          external_id: b.externalId,
          weighed_by: by,
          created_at: at,
        })
        // The same batch of the same roast, or the same line of a file.
        .onConflict((c) => c.doNothing())
        .returning("id")
        .executeTakeFirst();
      return row?.id ?? null;
    },

    async noteBatch(shopId, id, note) {
      one(
        await trx
          .updateTable("roast_batch")
          .set({ note })
          .where("id", "=", id)
          .where("roastery_id", "=", shopId)
          .executeTakeFirst(),
        "batch",
      );
    },

    async correctBatch(shopId, id, { greenLb, roastedLb, because, note }, by, at) {
      const isOther = greenLb !== undefined || roastedLb !== undefined;
      one(
        await trx
          .updateTable("roast_batch")
          .set((e) => ({
            note,
            ...(because === undefined ? {} : { because, got_away: because === "got_away" }),
            green_lb: greenLb,
            roasted_lb: roastedLb,
            ...(isOther
              ? {
                  was_green_lb: e.fn.coalesce("was_green_lb", "green_lb"),
                  was_roasted_lb: e.fn.coalesce("was_roasted_lb", "roasted_lb"),
                  corrected_at: at,
                  corrected_by: by,
                }
              : {}),
          }))
          .where("id", "=", id)
          .where("roastery_id", "=", shopId)
          .executeTakeFirst(),
        "batch",
      );
    },

    async batchIn(shopId, { roastId, coffeeId, number }) {
      const b = await trx
        .selectFrom("roast_batch")
        .select(["id", "green_lb", "roasted_lb"])
        .where("roastery_id", "=", shopId)
        .where("roast_id", "=", roastId)
        .where("product_id", "=", coffeeId)
        .where("batch_number", "=", number)
        .executeTakeFirst();
      return b ? { id: b.id, greenLb: Number(b.green_lb), roastedLb: Number(b.roasted_lb) } : null;
    },

    async greenOnItsWay(shopId) {
      const { rows } = await sql<{
        id: string;
        lot_id: string;
        name: string;
        pounds: string;
        bag_lb: string;
        ordered_on: PlainDate | null;
        expected_on: PlainDate | null;
        from_whom: string | null;
      }>`select * from app_green_on_its_way(${shopId})`.execute(trx);
      return rows.map((g) => ({
        id: g.id,
        lotId: g.lot_id,
        name: g.name,
        pounds: Number(g.pounds),
        bagLb: Number(g.bag_lb),
        orderedOn: g.ordered_on,
        expectedOn: g.expected_on,
        from: g.from_whom,
      }));
    },

    async greenIsHere(shopId, { purchaseId, lotId, name, pounds, on }, by, at) {
      await mustWorkAt(trx, who, shopId);
      const { rows } = await sql<{ purchase_id: string; lot_name: string }>`
        select * from app_green_is_here(${shopId}, ${purchaseId}::uuid, ${lotId}::uuid, ${name}, ${pounds}::numeric, ${on}::date,
                                        ${by}, ${at}::timestamptz)`.execute(trx);
      return rows[0] ? { id: rows[0].purchase_id, name: rows[0].lot_name } : null;
    },
  } satisfies Partial<Numbers>;
}
