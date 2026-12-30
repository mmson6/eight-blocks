import { type Boxes, type BoxRecord, cents, NotFound, sizeFor } from "@eightblocks/core";
import { type Selectable, sql } from "kysely";
import type { Scoped } from "../actor";
import { asSystem } from "../roles";
import type { DB } from "../schema";

const record = (s: Selectable<DB["shipment"]>): BoxRecord => ({
  id: s.id,
  orderId: s.order_id,
  status: s.status,
  grams: s.grams ?? 0,
  size:
    s.length_in && s.width_in && s.height_in
      ? { length: s.length_in, width: s.width_in, height: s.height_in }
      : sizeFor([], s.grams ?? 0),
  paidBy: s.postage_paid_by,
  labelRef: s.label_ref,
  tracking: s.tracking_number,
  expectedOn: s.expected_on,
  postage: cents(s.postage_cents),
  scannedAt: s.first_scan_at,
  askedAt: s.created_at,
});

export function boxStore(trx: Scoped): Boxes {
  const one = async (column: "id" | "tracking_number" | "label_ref", value: string) => {
    const s = await trx
      .selectFrom("shipment")
      .selectAll()
      .where(column, "=", value)
      .orderBy("created_at", "desc")
      .limit(1)
      .executeTakeFirst();
    return s ? record(s) : null;
  };
  return {
    add: (o) =>
      asSystem(trx, () =>
        trx
          .insertInto("shipment")
          .values({
            order_id: o.orderId,
            service: "ground_advantage",
            grams: o.grams,
            length_in: o.size.length,
            width_in: o.size.width,
            height_in: o.size.height,
            postage_cents: 0,
            postage_paid_by: o.paidBy,
            created_at: o.at,
          })
          .returning("id")
          .executeTakeFirstOrThrow(),
      ),

    sizesOf: (roasteryId) =>
      asSystem(trx, async () => {
        const rows = await trx
          .selectFrom("shop_box")
          .select([
            "up_to_grams as upToGrams",
            "length_in as length",
            "width_in as width",
            "height_in as height",
          ])
          .where("roastery_id", "=", roasteryId)
          .orderBy("up_to_grams")
          .execute();
        return rows;
      }),

    keepSize: ({ shopId, box, by, at }) =>
      asSystem(trx, async () => {
        const measured = {
          length_in: box.length,
          width_in: box.width,
          height_in: box.height,
          typed_by: by,
          typed_at: at,
        };
        await trx
          .insertInto("shop_box")
          .values({ roastery_id: shopId, up_to_grams: box.upToGrams, ...measured })
          .onConflict((c) => c.columns(["roastery_id", "up_to_grams"]).doUpdateSet(measured))
          .execute();
      }),

    get: (id) =>
      asSystem(trx, async () => {
        const s = await one("id", id);
        if (!s) throw new NotFound("box");
        return s;
      }),

    openOf: (orderId) =>
      asSystem(trx, async () => {
        const s = await trx
          .selectFrom("shipment")
          .selectAll()
          .where("order_id", "=", orderId)
          .where("status", "in", ["buying", "label", "in_transit", "late", "returning"])
          .orderBy("created_at", "desc")
          .limit(1)
          .executeTakeFirst();
        return s ? record(s) : null;
      }),

    last: (orderId) =>
      asSystem(trx, async () => {
        const s = await trx
          .selectFrom("shipment")
          .selectAll()
          .where("order_id", "=", orderId)
          .where("status", "not in", ["cancelled", "buying"])
          .orderBy("created_at", "desc")
          .limit(1)
          .executeTakeFirst();
        return s ? record(s) : null;
      }),

    claim: (boxId, c) =>
      asSystem(trx, async () => {
        await trx
          .insertInto("carrier_claim")
          .values({
            shipment_id: boxId,
            kind: c.kind,
            worth_cents: c.worth,
            can_send_from: c.from,
            send_until: c.until,
          })
          .onConflict((x) => x.column("shipment_id").doNothing())
          .execute();
      }),

    byTracking: (trackingNumber) => asSystem(trx, () => one("tracking_number", trackingNumber)),
    byRef: (ref) => asSystem(trx, () => one("label_ref", ref)),

    corrected: (boxId, shopId, news, at) =>
      asSystem(trx, async () => {
        const before = await trx
          .selectFrom("postage_correction")
          .select("amount_cents")
          .where("id", "=", news.billId)
          .forUpdate()
          .executeTakeFirst();
        const found = {
          amount_cents: news.more,
          because: news.because,
          grams: news.grams,
          length_in: news.size?.length ?? null,
          width_in: news.size?.width ?? null,
          height_in: news.size?.height ?? null,
        };
        await trx
          .insertInto("postage_correction")
          .values({ id: news.billId, shipment_id: boxId, roastery_id: shopId, created_at: at, ...found })
          .onConflict((c) => c.column("id").doUpdateSet(found))
          .execute();
        return before?.amount_cents ?? 0;
      }),

    correctedSince: (shopId, since) =>
      asSystem(trx, async () => {
        const { n } = await trx
          .selectFrom("postage_correction")
          .select((e) => e.fn.count<number>("shipment_id").distinct().as("n"))
          .where("roastery_id", "=", shopId)
          .where("amount_cents", ">", 0)
          .where("created_at", ">", since)
          .executeTakeFirstOrThrow();
        return Number(n);
      }),

    hasLabel: (orderId) =>
      asSystem(trx, async () => {
        const s = await trx
          .selectFrom("shipment")
          .select("id")
          .where("order_id", "=", orderId)
          .where("status", "not in", ["buying", "cancelled"])
          .executeTakeFirst();
        return s !== undefined;
      }),

    postageLeft: (orderIds) =>
      asSystem(trx, async () => {
        const { rows } = await sql<{ id: string; left: number }>`
          select o.id, greatest(0,
            o.shipping_cents
            + (select coalesce(sum(p.amount_cents), 0) from postage_payment p
               where p.order_id = o.id and p.status = 'paid')
            - (select coalesce(sum(f.shipping_cents), 0) from refund f where f.order_id = o.id)
            - coalesce((
                select sum(t.amount_cents) from journal_entry j
                join posting t on t.journal_entry_id = j.id
                join account a on a.id = t.account_id
                where j.order_id = o.id and j.kind in ('label', 'label_cancelled')
                  and a.code = 'postage_payable'), 0)
          )::int as left
          from orders o where o.id = any (${[...orderIds]}::uuid[])`.execute(trx);
        return new Map(rows.map((r) => [r.id, cents(r.left)]));
      }),

    prepared: (id, ref) =>
      asSystem(trx, async () => {
        const row = await trx
          .updateTable("shipment")
          .set({ label_ref: sql`coalesce(label_ref, ${ref})` })
          .where("id", "=", id)
          .returning("label_ref")
          .executeTakeFirstOrThrow();
        return row.label_ref ?? ref;
      }),

    bought: (id, label) =>
      asSystem(trx, async () => {
        const done = await trx
          .updateTable("shipment")
          .set({
            status: "label",
            label_ref: label.ref,
            tracking_number: label.trackingNumber,
            postage_cents: label.price,
            expected_on: label.expectedOn,
            label_url: label.url,
          })
          .where("id", "=", id)
          .where("status", "=", "buying")
          .executeTakeFirst();
        return done.numUpdatedRows === 1n;
      }),

    cancelled: (id) =>
      asSystem(trx, async () => {
        const done = await trx
          .updateTable("shipment")
          .set({ status: "cancelled" })
          .where("id", "=", id)
          .where("status", "in", ["buying", "label"])
          .executeTakeFirst();
        return done.numUpdatedRows === 1n;
      }),

    heard: (id, means, news) =>
      asSystem(trx, async () => {
        const status = {
          moving: "in_transit",
          late: "late",
          delivered: "delivered",
          returning: "returning",
          returned: "returned",
          other: null,
        }[means] as BoxRecord["status"] | null;
        await trx
          .updateTable("shipment")
          .set((e) => ({
            // Two pieces of news can come at the same moment. A box that is there is not on its way again.
            ...(status
              ? {
                  status: sql<
                    BoxRecord["status"]
                  >`case when status in ('delivered', 'returned') then status else ${status} end`,
                  first_scan_at: e.fn.coalesce("first_scan_at", e.val(news.at)),
                }
              : {}),
            ...(news.expectedOn ? { expected_on: news.expectedOn } : {}),
            ...(means === "delivered" ? { delivered_at: news.at } : {}),
            ...(means === "returning" && news.kind === "returning"
              ? { return_reason: e.fn.coalesce("return_reason", e.val(news.note)) }
              : {}),
            last_news: news.note,
            last_news_at: news.at,
          }))
          .where("id", "=", id)
          .execute();
      }),

    countAgain: (id) =>
      asSystem(trx, async () => {
        await trx
          .updateTable("shipment")
          .set({ status: "label" })
          .where("id", "=", id)
          .where("status", "=", "cancelled")
          .execute();
      }),

    wentAnyway: (id, at) =>
      asSystem(trx, async () => {
        const done = await trx
          .updateTable("shipment")
          .set({ used_anyway_at: at })
          .where("id", "=", id)
          .where("status", "=", "cancelled")
          .where("used_anyway_at", "is", null)
          .executeTakeFirst();
        return done.numUpdatedRows === 1n;
      }),

    close: (orderId) =>
      asSystem(trx, async () => {
        // It stays "returned": the next label is a new row, and "came back" means the newest one.
        await trx
          .updateTable("shipment")
          .set({ settled_at: sql`now()` })
          .where("order_id", "=", orderId)
          .where("status", "=", "returned")
          .where("settled_at", "is", null)
          .execute();
      }),

    onTheWay: (heardSince) =>
      asSystem(trx, async () => {
        const rows = await trx
          .selectFrom("orders as o")
          .select("o.id")
          .where("o.status", "=", "shipped")
          .where("o.is_test", "=", false)
          .where((e) =>
            e.exists(
              e
                .selectFrom("shipment as s")
                .select("s.id")
                .whereRef("s.order_id", "=", "o.id")
                .where(sql<Date>`coalesce(s.heard_at, s.created_at)`, ">", heardSince),
            ),
          )
          .orderBy("o.arrives_until")
          .execute();
        return rows.map((r) => r.id);
      }),

    silentSince: (before) =>
      asSystem(trx, async () => {
        const rows = await trx
          .selectFrom("shipment")
          .select(["id", "label_ref as ref"])
          .where((e) =>
            e.or([
              e("status", "in", ["label", "in_transit", "late", "returning"]),
              // A label that was called off before anybody had bought it cannot be on a box.
              e.and([
                e("status", "=", "cancelled"),
                e("used_anyway_at", "is", null),
                e("tracking_number", "is not", null),
              ]),
            ]),
          )
          .where(sql<Date>`coalesce(heard_at, created_at)`, "<", before)
          // After two months the program stops asking. By then a person has looked at it.
          .where("created_at", ">", new Date(before.getTime() - 60 * 86_400_000))
          .orderBy("created_at")
          .execute();
        return rows.flatMap((r) => (r.ref ? [{ id: r.id, ref: r.ref }] : []));
      }),

    heardOf: (id, at) =>
      asSystem(trx, async () => {
        await trx.updateTable("shipment").set({ heard_at: at }).where("id", "=", id).execute();
      }),

    neverUsed: (before) =>
      asSystem(trx, async () => {
        const rows = await trx
          .selectFrom("shipment as s")
          .innerJoin("orders as o", "o.id", "s.order_id")
          .select("o.id")
          .where("s.status", "=", "label")
          .where("s.first_scan_at", "is", null)
          .where("s.created_at", "<", before)
          .where("o.status", "in", ["cancelled", "refunded", "fulfilled"])
          .execute();
        return rows.map((r) => r.id);
      }),

    printedAt: (roasteryId) =>
      asSystem(trx, async () => {
        const rows = await trx
          .selectFrom("shipment as s")
          .innerJoin("orders as o", "o.id", "s.order_id")
          .select(["s.id", "s.label_ref"])
          .where("o.roastery_id", "=", roasteryId)
          .where("s.status", "=", "label")
          .where("s.first_scan_at", "is", null)
          // A test stays in the shop. Only in the made-up shop everything is one.
          .where(sql<boolean>`(not o.is_test or o.is_sample)`)
          .execute();
        return rows.flatMap((r) => (r.label_ref ? [{ id: r.id, labelRef: r.label_ref }] : []));
      }),

    collect: ({ roasteryId, on, boxes, by, at }) =>
      asSystem(trx, async () => {
        const before = await trx
          .selectFrom("carrier_pickup")
          .select(["id", "confirmation"])
          .where("roastery_id", "=", roasteryId)
          .where("on_date", "=", on)
          .where("cancelled_at", "is", null)
          .executeTakeFirst();
        if (before) {
          await trx.updateTable("carrier_pickup").set({ boxes }).where("id", "=", before.id).execute();
          return before;
        }
        return trx
          .insertInto("carrier_pickup")
          .values({ roastery_id: roasteryId, on_date: on, boxes, asked_by: by, created_at: at })
          .returning(["id", "confirmation"])
          .executeTakeFirstOrThrow();
      }),

    collectConfirmed: (id, confirmation) =>
      asSystem(trx, async () => {
        await trx.updateTable("carrier_pickup").set({ confirmation }).where("id", "=", id).execute();
      }),
  };
}
