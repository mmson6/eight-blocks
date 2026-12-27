import type { DB } from "@eightblocks/adapters";
import type { PlainDate } from "@eightblocks/core";
import type { Kysely } from "kysely";

// What Blue Door pays, as the designs have it. "You keep" and every page of the review come from these numbers.

/** Green coffee: dollars a pound, delivered, and pounds on the shelf on April 15, 2027. */
export const GREEN = {
  brazil: { name: "Brazil Cerrado", price: 4.35, onHand: 404, bag: 132, from: "Midwest Green Importers" },
  sumatra: {
    name: "Sumatra Mandheling",
    price: 5.25,
    onHand: 131,
    bag: 132,
    from: "Midwest Green Importers",
  },
  guji: { name: "Ethiopia Guji Hambela", price: 7.4, onHand: 92, bag: 66, from: "Lakefront Coffee Traders" },
  marcala: { name: "Honduras Marcala", price: 5.55, onHand: 104, bag: 66, from: "Midwest Green Importers" },
  rwanda: { name: "Rwanda Nyamasheke", price: 6.85, onHand: 30, bag: 66, from: "Lakefront Coffee Traders" },
  decaf: { name: "Peru Cajamarca, decaf", price: 6.6, onHand: 66, bag: 66, from: "Midwest Green Importers" },
} as const;
type Lot = keyof typeof GREEN;

/** What is in each coffee, and what it loses in the roaster. By the key of the sample. */
export const MADE_OF: Readonly<
  Record<string, { readonly loss: number; readonly mix: Partial<Record<Lot, number>> }>
> = {
  house: { loss: 1800, mix: { brazil: 6000, sumatra: 4000 } },
  brazil: { loss: 1600, mix: { brazil: 10_000 } },
  guji: { loss: 1300, mix: { guji: 10_000 } },
  marcala: { loss: 1500, mix: { marcala: 10_000 } },
  rwanda: { loss: 1300, mix: { rwanda: 10_000 } },
  decafp: { loss: 1500, mix: { decaf: 10_000 } },
};
/** Bag, valve and label, in cents. */
const PACKAGING: Readonly<Record<string, number>> = { "12 oz": 68, "2 lb": 98 };

interface Shop {
  readonly id: string;
  readonly coffees: Readonly<Record<string, { readonly id: string; readonly sizes: Record<string, string> }>>;
}

/** Prices of green, losses, bags and card rates: enough to say what a bag leaves. */
export async function writeCosts(db: Kysely<DB>, shop: Shop, by: string): Promise<Record<Lot, string>> {
  const suppliers = new Map<string, string>();
  const lots = {} as Record<Lot, string>;
  for (const [key, lot] of Object.entries(GREEN) as [Lot, (typeof GREEN)[Lot]][]) {
    let supplier = suppliers.get(lot.from);
    if (!supplier) {
      const row = await db
        .insertInto("supplier")
        .values({ roastery_id: shop.id, name: lot.from })
        .returning("id")
        .executeTakeFirstOrThrow();
      supplier = row.id;
      suppliers.set(lot.from, supplier);
    }
    const row = await db
      .insertInto("green_lot")
      .values({ roastery_id: shop.id, supplier_id: supplier, name: lot.name, bag_lb: lot.bag })
      .returning("id")
      .executeTakeFirstOrThrow();
    lots[key] = row.id;
    await db
      .insertInto("green_purchase")
      .values({
        roastery_id: shop.id,
        green_lot_id: row.id,
        pounds: lot.onHand,
        cents_per_lb: Math.round(lot.price * 100),
        arrived_on: "2027-04-01" as PlainDate,
        added_by: by,
      })
      .execute();
  }
  for (const [key, { loss, mix }] of Object.entries(MADE_OF)) {
    const coffee = shop.coffees[key];
    if (!coffee) continue;
    await db
      .insertInto("coffee_made_of")
      .values(
        (Object.entries(mix) as [Lot, number][]).map(([lot, share_bps]) => ({
          product_id: coffee.id,
          green_lot_id: lots[lot],
          roastery_id: shop.id,
          share_bps,
        })),
      )
      .execute();
    await db
      .insertInto("coffee_loss")
      .values({ product_id: coffee.id, roastery_id: shop.id, loss_bps: loss, comes_from: "weighed" })
      .execute();
    for (const [label, variant] of Object.entries(coffee.sizes)) {
      await db
        .insertInto("bag_cost")
        .values({
          product_variant_id: variant,
          roastery_id: shop.id,
          packaging_cents: PACKAGING[label] ?? 68,
        })
        .execute();
    }
  }
  await db
    .insertInto("place_rate")
    .values([
      { roastery_id: shop.id, place: "counter", card_rate_bps: 260, card_fixed_cents: 15 },
      { roastery_id: shop.id, place: "website", card_rate_bps: 290, card_fixed_cents: 30 },
    ])
    .execute();
  return lots;
}
