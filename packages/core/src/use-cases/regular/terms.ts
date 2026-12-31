import { boxOf } from "../../pricing/parcel";
import type { NotNow } from "../../regular/rhythm";
import type { MenuCoffee, MenuSize } from "../menu";
import { howToGetIt } from "../price-bag";
import type { RegularOrder } from "./book";

/** `get`: how they have it. null: nobody has picked a way yet, and any that the shop offers is right. */
export function whyNot(
  coffee: MenuCoffee,
  size: MenuSize | undefined,
  get: RegularOrder["get"] | null,
): NotNow {
  if (coffee.status !== "published" || coffee.saleState === "season_over" || !size?.available) return "gone";
  // A box is no bag at a counter two hours away, so nobody makes the one out of the other without asking.
  if (get !== null && howToGetIt(coffee.shop, get) !== get) return "way_gone";
  if (!coffee.shop.takesOrders) return "shop_away";
  return coffee.saleState === "sold_out" ? "sold_out" : null;
}

export const sizeOf = (coffee: MenuCoffee, r: Pick<RegularOrder, "variantId">): MenuSize | undefined =>
  coffee.sizes.find((s) => s.variantId === r.variantId);

/** What the box of one turn weighs, in grams. */
export const weightOf = (coffee: MenuCoffee, r: Pick<RegularOrder, "variantId" | "quantity">): number =>
  boxOf([{ grams: sizeOf(coffee, r)?.grams ?? 340, quantity: r.quantity }]).grams;
