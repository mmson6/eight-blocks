import { boxOf } from "../../pricing/parcel";
import type { MenuCoffee, MenuSize } from "../menu";
import type { RegularOrder } from "./book";

/** Why this coffee cannot be had now. `gone`: it does not come back by itself. */
export type NotNow = "gone" | "sold_out" | "shop_away" | null;

export function whyNot(coffee: MenuCoffee, size: MenuSize | undefined): NotNow {
  if (coffee.status !== "published" || coffee.saleState === "season_over" || !size?.available) return "gone";
  if (!coffee.shop.takesOrders) return "shop_away";
  return coffee.saleState === "sold_out" ? "sold_out" : null;
}

export const sizeOf = (coffee: MenuCoffee, r: Pick<RegularOrder, "variantId">): MenuSize | undefined =>
  coffee.sizes.find((s) => s.variantId === r.variantId);

/** What the box of one turn weighs, in grams. */
export const weightOf = (coffee: MenuCoffee, r: Pick<RegularOrder, "variantId" | "quantity">): number =>
  boxOf([{ grams: sizeOf(coffee, r)?.grams ?? 340, quantity: r.quantity }]).grams;
