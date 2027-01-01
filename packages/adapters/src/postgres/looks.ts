import { type CoffeeColor, colorOf } from "@eightblocks/core";
import type { Scoped } from "./actor";
import { asSystem } from "./roles";

/** The color of a coffee in the app, and the keys of its first photo: as it is, and only the bag. */
export interface Look {
  readonly color: CoffeeColor;
  readonly photo: string | null;
  readonly cut: string | null;
}
/** For a coffee that is not there anymore. */
export const PLAIN: Look = { color: "straw", photo: null, cut: null };

/**
 * How coffees look that somebody has bought, also those that nobody sells anymore. The menu knows it of all others (`loadMenu`).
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
      .select(["product_id", "file_key", "cut_key"])
      .where("product_id", "in", ids)
      .where("status", "=", "ready")
      .orderBy("sort_order")
      .execute();
    return new Map(
      coffees.map((c) => {
        const first = photos.find((p) => p.product_id === c.id);
        const color = colorOf({
          chosen: c.color as CoffeeColor | null,
          decaf: c.is_decaf,
          notes: c.tasting_notes,
          taste: c.flavor_family,
        });
        return [c.id, { color, photo: first?.file_key ?? null, cut: first?.cut_key ?? null }];
      }),
    );
  });
}
