import {
  ChangedMeanwhile,
  type FileMemory,
  type FileOrder,
  localTime,
  NotFound,
  type Numbers,
  type PlainDate,
  type Sheet,
  type Who,
} from "@eightblocks/core";
import { sql } from "kysely";
import type { Scoped } from "../actor";
import { inParts } from "../long-lists";
import { customersOf } from "./connections";
import { mustWorkAt } from "./shops";
import { cutOutTyped } from "./typed-days";

/** Files with the sales of other places: kept, read, remembered and brought in. */
export function fileRows(trx: Scoped, who: Who) {
  return {
    async keepFile(shopId, f, by, at) {
      await mustWorkAt(trx, who, shopId, "manager");
      const row = await trx
        .insertInto("business_file")
        .values({
          roastery_id: shopId,
          kind: f.kind,
          place: f.place,
          source: f.source,
          name: f.name,
          sheet: JSON.stringify(f.sheet),
          sent_by: by,
          sent_at: at,
        })
        .returning("id")
        .executeTakeFirstOrThrow();
      return row.id;
    },

    async openFile(shopId, id) {
      const row = await trx
        .selectFrom("business_file as f")
        .innerJoin("roastery as r", "r.id", "f.roastery_id")
        .select([
          "f.id",
          "f.kind",
          "f.place",
          "f.source",
          "f.name",
          "f.sheet",
          "f.sent_at",
          "f.brought",
          "f.connection_id",
          "r.timezone",
        ])
        .where("f.id", "=", id)
        .where("f.roastery_id", "=", shopId)
        .executeTakeFirst();
      if (!row) throw new NotFound("file");
      const pulled =
        row.connection_id && row.sheet
          ? { connectionId: row.connection_id, orders: (row.sheet as { orders?: FileOrder[] }).orders ?? [] }
          : null;
      return {
        id: row.id,
        kind: row.kind,
        place: row.place,
        source: row.source,
        name: row.name,
        on: localTime(row.sent_at, row.timezone).day,
        sheet: pulled ? { columns: [], rows: [] } : (row.sheet as unknown as Sheet | null),
        brought: row.brought,
        pulled,
      };
    },

    async dropFile(shopId, id) {
      await mustWorkAt(trx, who, shopId, "manager");
      await trx
        .deleteFrom("business_file")
        .where("id", "=", id)
        .where("roastery_id", "=", shopId)
        .where("done_at", "is", null)
        .execute();
    },

    async fileMemory(shopId, kind, source) {
      const row = await trx
        .selectFrom("import_memory")
        .select(["columns", "names"])
        .where("roastery_id", "=", shopId)
        .where("kind", "=", kind)
        .where("source", "=", source)
        .executeTakeFirst();
      return {
        columns: (row?.columns ?? {}) as FileMemory["columns"],
        names: (row?.names ?? {}) as unknown as FileMemory["names"],
      };
    },

    async rememberFile(shopId, kind, source, memory, at) {
      await mustWorkAt(trx, who, shopId, "manager");
      const set = {
        columns: JSON.stringify(memory.columns),
        names: JSON.stringify(memory.names),
        updated_at: at,
      };
      await trx
        .insertInto("import_memory")
        .values({ roastery_id: shopId, kind, source, ...set })
        .onConflict((c) => c.columns(["roastery_id", "kind", "source"]).doUpdateSet(set))
        .execute();
    },

    async hereAlready(shopId, of, ids) {
      const here = new Set<string>();
      for (let i = 0; i < ids.length; i += 5000) {
        const some = ids.slice(i, i + 5000);
        const rows =
          of === "batches"
            ? await trx
                .selectFrom("roast_batch")
                .select("external_id")
                .where("roastery_id", "=", shopId)
                .where("external_id", "in", some)
                .execute()
            : await trx
                .selectFrom("imported_order")
                .select("external_id")
                .where("roastery_id", "=", shopId)
                .where("place", "=", of.place)
                .where("external_id", "in", some)
                .execute();
        for (const r of rows) if (r.external_id) here.add(r.external_id);
      }
      return here;
    },

    async bringOrders(shopId, fileId, place, orders, at) {
      await mustWorkAt(trx, who, shopId, "manager");
      const people = await customersOf(trx, shopId, orders, at);
      let brought = 0;
      for (const some of inParts(orders, 1000)) {
        const rows = await trx
          .insertInto("imported_order")
          .values(
            some.map((o) => ({
              roastery_id: shopId,
              place,
              external_id: o.id,
              sold_at: o.at,
              amount_cents: o.cents,
              own_customer_id: o.person ? (people.get(o.person.email) ?? null) : null,
              mailed: o.mailed,
              free_postage: o.freePostage,
              business_file_id: fileId,
              created_at: at,
            })),
          )
          // Sending the same file twice never counts twice.
          .onConflict((c) => c.columns(["roastery_id", "place", "external_id"]).doNothing())
          .returning(["id", "external_id"])
          .execute();
        brought += rows.length;
        const ids = new Map(rows.map((r) => [r.external_id, r.id]));
        const lines = some.flatMap((o) => {
          const id = ids.get(o.id);
          return id
            ? o.lines.map((l) => ({
                imported_order_id: id,
                roastery_id: shopId,
                product_id: l.coffeeId,
                name: l.name.slice(0, 300),
                what: l.what,
                grams: l.grams,
                quantity: l.quantity,
                amount_cents: l.cents,
              }))
            : [];
        });
        for (const part of inParts(lines, 2000)) {
          await trx.insertInto("imported_order_line").values(part).execute();
        }
      }
      return brought;
    },

    async finishFile(shopId, id, o, at) {
      await mustWorkAt(trx, who, shopId, "manager");
      const row = await trx
        .updateTable("business_file")
        .set({ sheet: null, brought: o.brought, covers_from: o.from, covers_until: o.until, done_at: at })
        .where("id", "=", id)
        .where("roastery_id", "=", shopId)
        .where("done_at", "is", null)
        .returning(["kind", "place"])
        .executeTakeFirst();
      if (!row) throw new ChangedMeanwhile("file");
      if (row.kind !== "sales" || !row.place || !o.from || !o.until) return;
      // One day has one number. The file knows more than what was typed, but only about what is in it.
      for (const what of o.about) await cutOutTyped(trx, shopId, row.place, what, o.from, o.until);
    },

    async started() {
      const { rows } = await sql<{
        id: string;
        timezone: string;
        reviewed: PlainDate | null;
        changed_at: Date | null;
      }>`
        select r.id, r.timezone, (select max(w.week_start) from weekly_review w where w.roastery_id = r.id) as reviewed,
               greatest((select max(t.updated_at) from sales_total t where t.roastery_id = r.id),
                        (select max(f.done_at) from business_file f where f.roastery_id = r.id)) as changed_at
        from numbers_setting s join roastery r on r.id = s.roastery_id
        where r.status <> 'offboarded'
        order by r.id`.execute(trx);
      return rows.map((r) => ({
        id: r.id,
        timeZone: r.timezone,
        reviewed: r.reviewed,
        changedAt: r.changed_at,
      }));
    },

    async tidyFiles(before) {
      const done = await trx
        .deleteFrom("business_file")
        .where("done_at", "is", null)
        // What a connected store has handed in comes only once. It waits as long as it has to.
        .where("connection_id", "is", null)
        .where("sent_at", "<", before)
        .executeTakeFirst();
      return Number(done.numDeletedRows);
    },

    async tidyPapers(today, at) {
      const { rows } = await sql<{ gone: number }>`
        select forget_old_papers(${today}::date, ${at}::timestamptz) as gone`.execute(trx);
      return rows[0]?.gone ?? 0;
    },
  } satisfies Partial<Numbers>;
}
