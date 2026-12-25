import { describe, expect, it } from "vitest";
import {
  areaTitle,
  coffeeSays,
  coffeeTitle,
  roastDays,
  roasterSays,
  roasterTitle,
  tasteTitle,
} from "./found";

const shop = {
  id: "1",
  slug: "blue-door",
  name: "Blue Door Roasters",
  neighborhood: "Logan Square",
} as never;
const door = {
  kind: "shop" as const,
  name: "Blue Door Roasters",
  area: { slug: "logan-square", name: "Logan Square" },
  town: "Chicago",
  roastDays: [2, 5],
  story: "Two friends and a red roaster. We have been here since 2015.",
  pickup: true,
  ships: false,
};

describe("a search result", () => {
  it("names a coffee, who roasts it and what it costs", () => {
    const sizes = [{ priceCents: 5800 }, { priceCents: 2200 }] as never;
    const c = { name: "Ethiopia Guji Hambela", shop, sizes, notes: ["blueberry", "jasmine"], set: [] };
    expect(coffeeTitle(c)).toBe("Ethiopia Guji Hambela by Blue Door Roasters, $22");
    expect(coffeeSays({ ...c, shippingCents: null })).toBe(
      "Blueberry, jasmine. Roasted fresh by Blue Door Roasters in Logan Square, with the date on every bag. Pick it up there.",
    );
  });

  it("names a roastery, where it is and when it roasts, and never a date", () => {
    expect(roasterTitle(door)).toBe("Blue Door Roasters, Logan Square: coffees and roast days");
    expect(roasterSays(door)).toBe(
      "Roasts every Tuesday and Friday in Logan Square. Pick up at the shop. Two friends and a red roaster.",
    );
    expect(roasterTitle({ ...door, kind: "listing", area: null })).toBe(
      "Blue Door Roasters, Chicago: hours, prices, website",
    );
    expect(roastDays({ roastDays: [] })).toBeNull();
    expect(roastDays({ roastDays: [0, 1] })).toBe("Roasts every Monday and Sunday");
    expect(roastDays({ roastDays: [1, 2, 3, 4, 5] })).toBe("Roasts almost every day");
  });

  it("names a neighborhood with its city, and a suburb without", () => {
    expect(areaTitle({ name: "Logan Square", kind: "city_area" }, "Chicago")).toBe(
      "Coffee roasters in Logan Square, Chicago",
    );
    expect(areaTitle({ name: "Evanston", kind: "suburb" }, "Chicago")).toBe("Coffee roasters in Evanston");
    expect(tasteTitle("fruity_bright", "Chicago")).toBe("Fruity and bright coffee from Chicago roasters");
  });
});
