import { type Boxes, type BoxRecord, cents, NotFound } from "@hereabouts/core";
import { type Selectable, sql } from "kysely";
import type { Scoped } from "../actor";
import { asSystem } from "../roles";
import type { DB } from "../schema";

const record = (s: Selectable<DB["shipment"]>): BoxRecord => ({
  id: s.id,
  orderId: s.order_id,
  status: s.status,
  grams: s.grams ?? 0,
  paidBy: s.postage_paid_by,
  labelRef: s.label_ref,
  tracking: s.tracking_number,
  expectedOn: s.expected_on,
  postage: cents(s.postage_cents),
  scannedAt: s.first_scan_at,
});

export function boxStore(trx: Scoped): Boxes {
  const one = async (column: "id" | "tracking_number", value: string) => {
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
            postage_cents: 0,
            postage_paid_by: o.paidBy,
            created_at: o.at,
          })
          .returning("id")
          .executeTakeFirstOrThrow(),
      ),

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

    hasLabel: (orderId) =>
      asSystem(trx, async () => {
        const s = await trx
          .selectFrom("shipment")
          .select("id")
          .where("order_id", "=", orderId)
          .where("label_ref", "is not", null)
          .where("status", "!=", "cancelled")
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

    heard: (id, news) =>
      asSystem(trx, async () => {
        const status = {
          scanned: "in_transit",
          moving: "in_transit",
          late: "late",
          delivered: "delivered",
          returning: "returning",
          returned: "returned",
          other: null,
        }[news.kind] as BoxRecord["status"] | null;
        // News do not always come in the order in which things happened. A box that is there is not on its way again.
        const isBack = status === "in_transit" || status === "late";
        await trx
          .updateTable("shipment")
          .set((e) => ({
            ...(status
              ? {
                  status: isBack
                    ? sql<
                        BoxRecord["status"]
                      >`case when status in ('delivered', 'returned') then status else ${status} end`
                    : status,
                }
              : {}),
            ...(news.expectedOn ? { expected_on: news.expectedOn } : {}),
            ...(status === null ? {} : { first_scan_at: e.fn.coalesce("first_scan_at", e.val(news.at)) }),
            ...(news.kind === "delivered" ? { delivered_at: news.at } : {}),
            ...(news.kind === "returning" ? { return_reason: news.note } : {}),
            last_news: news.note,
            last_news_at: news.at,
          }))
          .where("id", "=", id)
          .execute();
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

    onTheWay: () =>
      asSystem(trx, async () => {
        const rows = await trx
          .selectFrom("orders")
          .select("id")
          .where("status", "=", "shipped")
          .where("is_test", "=", false)
          .orderBy("arrives_until")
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
