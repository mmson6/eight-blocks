import { addDays, type PlainDate } from "@eightblocks/core";
import type { Scoped } from "../actor";

/**
 * Takes these days out of what was typed before. A number for a longer time keeps its other days: the amount is
 * divided by its days, because nobody told us more.
 */
export async function cutOutTyped(
  trx: Scoped,
  shopId: string,
  place: "counter" | "website" | "wholesale",
  what: "coffee" | "drinks_and_food" | "goods",
  from: PlainDate,
  until: PlainDate,
): Promise<void> {
  const old = await trx
    .selectFrom("sales_total")
    .selectAll()
    .where("roastery_id", "=", shopId)
    .where("place", "=", place)
    .where("what", "=", what)
    .where("starts_on", "<=", until)
    .where("ends_on", ">=", from)
    .forNoKeyUpdate()
    .execute();
  if (old.length === 0) return;
  await trx
    .deleteFrom("sales_total")
    .where(
      "id",
      "in",
      old.map((o) => o.id),
    )
    .execute();
  const days = (a: PlainDate, b: PlainDate) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000) + 1;
  for (const o of old) {
    const all = days(o.starts_on, o.ends_on);
    const rest = [
      { from: o.starts_on, until: addDays(from, -1) },
      { from: addDays(until, 1), until: o.ends_on },
    ].filter((r) => r.from <= r.until);
    for (const r of rest) {
      const share = days(r.from, r.until) / all;
      await trx
        .insertInto("sales_total")
        .values({
          roastery_id: shopId,
          place,
          what,
          starts_on: r.from,
          ends_on: r.until,
          amount_cents: Math.round(o.amount_cents * share),
          bags: o.bags === null ? null : Math.round(o.bags * share),
          typed_by: o.typed_by,
          updated_at: o.updated_at,
        })
        .execute();
    }
  }
}
