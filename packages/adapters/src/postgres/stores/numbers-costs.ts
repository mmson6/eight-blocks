import { type CostKind, cents, NotFound, type Numbers, type SalesPlace, type Who } from "@eightblocks/core";
import { sql } from "kysely";
import type { Scoped } from "../actor";
import { receiptOf } from "./numbers-desk";
import { ownRows } from "./numbers-rows";
import { mustWorkAt } from "./shops";

/** What a shop spends, its receipts, and whom it sells to without us. */
export function costRows(trx: Scoped, who: Who) {
  const { one, save, forget } = ownRows(trx, who);

  return {
    saveRegular: (shopId, r, at) =>
      save(
        "regular_cost",
        shopId,
        r.id,
        {
          name: r.name,
          category: r.category,
          amount_cents: r.amount,
          every: r.every,
          next_on: r.nextOn,
          starts_on: r.startsOn,
          ended_on: r.endedOn,
        },
        { created_at: at },
      ),

    forgetRegular: (shopId, id) => forget("regular_cost", shopId, id),

    async saveExpense(shopId, e, by, at) {
      const id = await save(
        "expense",
        shopId,
        e.id,
        {
          paid_on: e.paidOn,
          paid_to: e.paidTo,
          category: e.category,
          amount_cents: e.amount,
          note: e.note,
          lasts_years: e.lastsYears,
          regular_cost_id: e.regularId,
          receipt_id: e.receiptId,
        },
        { added_by: by, created_at: at },
      );
      await trx
        .insertInto("payee_memory")
        .values({ roastery_id: shopId, paid_to: e.paidTo, category: e.category })
        .onConflict((c) => c.columns(["roastery_id", "paid_to"]).doUpdateSet({ category: e.category }))
        .execute();
      return id;
    },

    forgetExpense: (shopId, id) => forget("expense", shopId, id),

    async soldUntil(shopId, day, { here, own }) {
      const { rows } = await sql<{ place: SalesPlace; cents: string }>`
        select place, cents from app_sold_until(${shopId}, ${day}::date, ${here}::timestamptz, ${own}::timestamptz)`.execute(
        trx,
      );
      const of = (place: SalesPlace) => cents(Number(rows.find((r) => r.place === place)?.cents ?? 0));
      return {
        eightblocks: of("eightblocks"),
        website: of("website"),
        counter: of("counter"),
        wholesale: of("wholesale"),
      };
    },

    async payees(shopId) {
      const rows = await trx
        .selectFrom("payee_memory")
        .select(["paid_to", "category"])
        .where("roastery_id", "=", shopId)
        .execute();
      return new Map(rows.map((r) => [r.paid_to.toLowerCase(), r.category as CostKind]));
    },

    async addReceipt(shopId, r, at) {
      // An invoice that was forwarded comes in through the job, everything else through a person of the shop.
      if (who.kind !== "numbers") await mustWorkAt(trx, who, shopId, "manager");
      const id = crypto.randomUUID();
      await trx
        .insertInto("receipt")
        .values({
          id,
          roastery_id: shopId,
          file_key: r.fileKey,
          came_by: r.cameBy,
          from_whom: r.from,
          was_read: JSON.stringify(r.words),
          keep_until: r.keepUntil,
          created_at: at,
        })
        .execute();
      return id;
    },

    async papersSince(shopId, since) {
      const row = await trx
        .selectFrom("receipt")
        .select((e) => e.fn.countAll<string>().as("count"))
        .where("roastery_id", "=", shopId)
        .where("came_by", "=", "email")
        .where("created_at", ">", since)
        .executeTakeFirstOrThrow();
      return Number(row.count);
    },

    async receipt(shopId, id) {
      const row = await trx
        .selectFrom("receipt")
        .selectAll()
        .where("id", "=", id)
        .where("roastery_id", "=", shopId)
        .executeTakeFirst();
      if (!row) throw new NotFound("receipt");
      const zone = await trx
        .selectFrom("roastery")
        .select("timezone")
        .where("id", "=", shopId)
        .executeTakeFirstOrThrow();
      return { ...receiptOf(row, zone.timezone), status: row.status };
    },

    async useReceipt(shopId, id, as) {
      await mustWorkAt(trx, who, shopId, "manager");
      one(
        await trx
          .updateTable("receipt")
          .set({ status: as })
          .where("id", "=", id)
          .where("roastery_id", "=", shopId)
          .executeTakeFirst(),
        "receipt",
      );
    },

    saveBuyer: (shopId, b, at) =>
      save(
        "wholesale_customer",
        shopId,
        b.id,
        {
          name: b.name,
          email: b.email,
          sells_it_on: b.sellsItOn,
          resale_certificate: b.certificate,
          certificate_from: b.certificateFrom,
          ...(b.fileKey ? { certificate_key: b.fileKey } : {}),
        },
        { created_at: at },
      ),

    forgetBuyer: (shopId, id) => forget("wholesale_customer", shopId, id),

    async buyerPaper(shopId, id) {
      const row = await trx
        .selectFrom("wholesale_customer")
        .select("certificate_key")
        .where("id", "=", id)
        .where("roastery_id", "=", shopId)
        .executeTakeFirst();
      if (!row) throw new NotFound("buyer");
      return row.certificate_key;
    },

    async bought(shopId, buyerId, period, amount, by) {
      await mustWorkAt(trx, who, shopId, "manager");
      const set = { amount_cents: amount, typed_by: by };
      await trx
        .insertInto("wholesale_taxed")
        .values({ wholesale_customer_id: buyerId, roastery_id: shopId, period_start: period, ...set })
        .onConflict((c) => c.columns(["wholesale_customer_id", "period_start"]).doUpdateSet(set))
        .execute();
    },
  } satisfies Partial<Numbers>;
}
