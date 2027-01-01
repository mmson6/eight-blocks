import { NotFound, type Who } from "@eightblocks/core";
import type { Insertable, Updateable } from "kysely";
import type { Scoped } from "../actor";
import type { DB } from "../schema";
import { mustWorkAt } from "./shops";

/** A row with an id is changed, one without is new. All of it as the person who asks. */
export const ownRows = (trx: Scoped, who: Who) => {
  const one = (result: { numUpdatedRows?: bigint; numDeletedRows?: bigint }, what: string) => {
    if ((result.numUpdatedRows ?? result.numDeletedRows ?? 0n) === 0n) throw new NotFound(what);
  };
  /** A row with an id is changed, one without is new. */
  async function save<
    T extends
      | "supplier"
      | "green_lot"
      | "green_purchase"
      | "regular_cost"
      | "expense"
      | "wholesale_customer"
      | "plan_event"
      | "timeline_note",
  >(
    table: T,
    shopId: string,
    id: string | null,
    set: Updateable<DB[T]>,
    first: Partial<Insertable<DB[T]>>,
  ): Promise<string> {
    await mustWorkAt(trx, who, shopId, "manager");
    // All of them have these two columns, so one of them may stand for the others.
    const same = table as "supplier";
    if (id) {
      const done = await trx
        .updateTable(same)
        .set(set as never)
        .where("id", "=", id)
        .where("roastery_id", "=", shopId)
        .executeTakeFirst();
      one(done, table);
      return id;
    }
    const row = await trx
      .insertInto(same)
      .values({ roastery_id: shopId, ...set, ...first } as never)
      .returning("id")
      .executeTakeFirstOrThrow();
    return row.id;
  }
  async function forget(
    table:
      | "green_purchase"
      | "regular_cost"
      | "expense"
      | "wholesale_customer"
      | "plan_event"
      | "timeline_note",
    shopId: string,
    id: string,
  ): Promise<void> {
    await mustWorkAt(trx, who, shopId, "manager");
    one(
      await trx.deleteFrom(table).where("id", "=", id).where("roastery_id", "=", shopId).executeTakeFirst(),
      table,
    );
  }
  return { one, save, forget };
};
