import type { RegularChoices, RegularOrderPage, RegularWish } from "@eightblocks/contracts";
import { describe, expect, it } from "vitest";
import { firstWish, fitting, isSame } from "./wish";

type Coffee = RegularChoices["coffees"][number];
const coffee = (id: string, more: Partial<Coffee> = {}): Coffee => ({
  id,
  name: id,
  look: { color: "sky", bag: null } as unknown as Coffee["look"],
  taste: null,
  isClose: false,
  rhythms: [1, 2, 4],
  sizes: [
    { variantId: `${id}-12`, label: "12 oz", priceCents: 2100, grinds: ["whole_bean", "drip"] },
    { variantId: `${id}-32`, label: "2 lb", priceCents: 5200, grinds: ["whole_bean"] },
  ],
  ...more,
});
const was: RegularWish = {
  variantId: "pink-12",
  grind: "drip",
  quantity: 2,
  everyWeeks: 1,
  get: "shipping",
  addressId: "home",
};
const order = {
  ...was,
  size: "12 oz",
  coffee: { id: "pink" },
  address: { id: "home" },
} as unknown as RegularOrderPage;

describe("changing a regular order", () => {
  it("keeps the size, the grind and the rhythm where the other coffee has them", () => {
    expect(fitting(coffee("guji"), was, "12 oz")).toEqual({ ...was, variantId: "guji-12" });
    const less = coffee("peru", {
      rhythms: [2, 4],
      sizes: [{ variantId: "peru-16", label: "1 lb", priceCents: 2400, grinds: ["whole_bean"] }],
    });
    expect(fitting(less, was, "12 oz")).toMatchObject({
      variantId: "peru-16",
      grind: "whole_bean",
      everyWeeks: 4,
    });
  });

  it("begins with what it is, with a picked coffee, or with the closest one if theirs is over", () => {
    const ways = ["pickup", "shipping"] as const;
    const all = { ways: [...ways], coffees: [coffee("pink"), coffee("guji")] };
    expect(firstWish(order, all, null)).toEqual(was);
    expect(isSame(firstWish(order, all, null), was)).toBe(true);
    expect(firstWish(order, all, null, "guji").variantId).toBe("guji-12");
    expect(firstWish(order, { ways: [...ways], coffees: [coffee("guji")] }, null).variantId).toBe("guji-12");
    expect(firstWish(order, { ways: ["pickup"], coffees: [coffee("pink")] }, null).get).toBe("pickup");
  });

  it("does not look at the address of something that is picked up", () => {
    const pickup = { ...was, get: "pickup" as const };
    expect(isSame(pickup, { ...pickup, addressId: null })).toBe(true);
    expect(isSame(was, { ...was, addressId: "work" })).toBe(false);
  });
});
