import { type CoffeeColor, colorOf } from "@eightblocks/core";
import type { Scoped } from "./actor";
import { asSystem } from "./roles";

/** The color of a coffee in the app, and the key of its bag without a background. */
export interface Look {
  readonly color: CoffeeColor;
  readonly cut: string | null;
}
/** For a coffee that is not there any more. */
export const PLAIN: Look = { color: "straw", cut: null };

/**
 * How coffees look that somebody has bought, also those that nobody sells any more. The menu knows it of all others (`loadMenu`).
 */
export async function looksOf(
  trx: Scoped,
  productIds: readonly string[],
): Promise<ReadonlyMap<string, Look>> {
  const ids = [...new Set(productIds)];
  if (ids.length === 0) return new Map();
  return asSystem(trx, async () => {
    const coffees = await trx
      .selectFrom("product")
      .select(["id", "color", "is_decaf", "tasting_notes", "flavor_family"])
      .where("id", "in", ids)
      .execute();
    const photos = await trx
      .selectFrom("product_photo")
      .select(["product_id", "cut_key"])
      .where("product_id", "in", ids)
      .where("status", "=", "ready")
      .orderBy("sort_order")
      .execute();
    return new Map(
      coffees.map((c) => [
        c.id,
        {
          color: colorOf({
            chosen: c.color as CoffeeColor | null,
            decaf: c.is_decaf,
            notes: c.tasting_notes,
            taste: c.flavor_family,
          }),
          cut: photos.find((p) => p.product_id === c.id)?.cut_key ?? null,
        },
      ]),
    );
  });
}
