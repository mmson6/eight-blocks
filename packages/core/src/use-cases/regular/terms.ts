import { boxOf } from "../../pricing/parcel";
import type { NotNow } from "../../regular/rhythm";
import type { MenuCoffee, MenuSize } from "../menu";
import { howToGetIt } from "../price-bag";
import type { Tx } from "../tx";
import type { RegularOrder } from "./book";

/** `has`: how they have it. null: nobody has picked anything yet, and all that the shop offers is right. */
export function whyNot(
  coffee: MenuCoffee,
  size: MenuSize | undefined,
  has: (Pick<RegularOrder, "get" | "grind"> & { readonly region: string | null }) | null,
): NotNow {
  if (coffee.status !== "published" || coffee.saleState === "season_over" || !size?.available) return "gone";
  // A box is no bag at a counter two hours away, and whole beans are nothing for somebody without a grinder. So nobody makes the one out of the other
  // without asking.
  if (has && howToGetIt(coffee.shop, has.get) !== has.get) return "way";
  if (has && !size.grinds.includes(has.grind)) return "grind";
  if (has?.region && !coffee.shop.market.shipsTo.includes(has.region)) return "address";
  if (!coffee.shop.takesOrders) return "shop_away";
  return coffee.saleState === "sold_out" ? "sold_out" : null;
}

/** The same for a regular order as it is. */
export async function whyNotNow(tx: Tx, coffee: MenuCoffee, r: RegularOrder): Promise<NotNow> {
  const to =
    r.get === "shipping"
      ? (await tx.accounts.addresses(r.person.userId)).find((a) => a.id === r.addressId)
      : undefined;
  return whyNot(coffee, sizeOf(coffee, r), { ...r, region: to?.region.toUpperCase() ?? null });
}

export const sizeOf = (coffee: MenuCoffee, r: Pick<RegularOrder, "variantId">): MenuSize | undefined =>
  coffee.sizes.find((s) => s.variantId === r.variantId);

/** What the box of one turn weighs, in grams. */
export const weightOf = (coffee: MenuCoffee, r: Pick<RegularOrder, "variantId" | "quantity">): number =>
  boxOf([{ grams: sizeOf(coffee, r)?.grams ?? 340, quantity: r.quantity }]).grams;
