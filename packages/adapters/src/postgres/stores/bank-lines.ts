import {
  type BankMemory,
  type BankRow,
  type ConnectionBook,
  cents,
  NotFound,
  sortPayments,
  type Who,
} from "@eightblocks/core";
import { type Selectable, sql } from "kysely";
import type { Scoped } from "../actor";
import { inParts } from "../long-lists";
import type { DB } from "../schema";
import { mustWorkAt } from "./shops";

const paymentOf = (r: Selectable<DB["bank_line"]>): BankRow => ({
  id: r.id,
  connectionId: r.connection_id,
  on: r.left_on,
  amount: cents(r.amount_cents),
  description: r.description,
  status: r.status,
});

/** What left a bank account, whom it went to, and what it became in the numbers. */
export function bankLines(trx: Scoped, who: Who) {
  return {
    async addPayments(c, all, at) {
      const rows: BankRow[] = [];
      const told = all.map((p) => ({ ...p, description: p.description.slice(0, 500) }));
      const [first] = told.map((p) => p.on).sort();
      if (!first) return [];
      const here = await trx
        .selectFrom("bank_line")
        .selectAll()
        .where("connection_id", "=", c.id)
        .where("left_on", ">=", first)
        .execute();
      const { fresh, renamed } = sortPayments(
        here.map((r) => ({ ...paymentOf(r), id: r.external_id, is: r.id })),
        told,
      );
      for (const r of renamed)
        await trx.updateTable("bank_line").set({ external_id: r.id }).where("id", "=", r.is).execute();
      for (const some of inParts(fresh, 1000)) {
        const added = await trx
          .insertInto("bank_line")
          .values(
            some.map((p) => ({
              roastery_id: c.shopId,
              connection_id: c.id,
              external_id: p.id,
              left_on: p.on,
              amount_cents: p.amount,
              description: p.description,
              created_at: at,
            })),
          )
          .onConflict((o) => o.columns(["connection_id", "external_id"]).doNothing())
          .returningAll()
          .execute();
        rows.push(...added.map(paymentOf));
      }
      return rows.sort((a, b) => (a.on < b.on ? -1 : a.on > b.on ? 1 : 0));
    },

    payments: async (shopId, status) =>
      (
        await trx
          .selectFrom("bank_line")
          .selectAll()
          .where("roastery_id", "=", shopId)
          .where("status", "=", status)
          .orderBy("left_on", "desc")
          .orderBy("id")
          .limit(500)
          .execute()
      ).map(paymentOf),

    async settle(id, status, expenseId) {
      const done = await trx
        .updateTable("bank_line")
        .set({ status, expense_id: expenseId })
        .where("id", "=", id)
        .executeTakeFirst();
      if (done.numUpdatedRows === 0n) throw new NotFound("payment");
    },

    payees: async (shopId) => {
      const row = await trx
        .selectFrom("import_memory")
        .select("names")
        .where("roastery_id", "=", shopId)
        .where("kind", "=", "bank")
        .executeTakeFirst();
      return (row?.names ?? {}) as BankMemory;
    },

    async rememberPayee(shopId, key, as, at) {
      await mustWorkAt(trx, who, shopId, "manager");
      const names = JSON.stringify({ [key]: as });
      await trx
        .insertInto("import_memory")
        .values({ roastery_id: shopId, kind: "bank", source: "bank", names, updated_at: at })
        .onConflict((c) =>
          c.columns(["roastery_id", "kind", "source"]).doUpdateSet({
            names: sql`import_memory.names || excluded.names`,
            updated_at: at,
          }),
        )
        .execute();
    },

    taken: async (shopId) =>
      new Set(
        (
          await trx
            .selectFrom("bank_line")
            .select("expense_id")
            .where("roastery_id", "=", shopId)
            .where("expense_id", "is not", null)
            .execute()
        ).flatMap((r) => (r.expense_id ? [r.expense_id] : [])),
      ),
  } satisfies Partial<ConnectionBook>;
}
