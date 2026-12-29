import type { BagWish } from "@eightblocks/contracts";
import { describe, expect, it, vi } from "vitest";

vi.mock("@eightblocks/phone/platform/kept", () => ({
  kept: { get: () => null, set: () => undefined, remove: () => undefined },
}));
const { bagsIn, changeLine, EMPTY, withLine, withShop } = await import("./bag");

const line = (more: Partial<BagWish> = {}): BagWish => ({
  variantId: "guji-12",
  grind: "whole_bean",
  quantity: 1,
  from: "roast",
  saw: { priceCents: 2200, day: "2027-04-20" },
  ...more,
});

describe("the bag", () => {
  it("counts the same coffee as one line, with the price that somebody saw last", () => {
    const bag = withLine(
      withLine(EMPTY, line()),
      line({ quantity: 2, saw: { priceCents: 2300, day: "2027-04-22" } }),
    );
    expect(bag.lines).toEqual([line({ quantity: 3, saw: { priceCents: 2300, day: "2027-04-22" } })]);
    expect(bagsIn(bag)).toBe(3);
  });

  it("keeps another grind and a bag from the shelf apart", () => {
    const bag = [line(), line({ grind: "drip" }), line({ from: "shelf" })].reduce(withLine, EMPTY);
    expect(bag.lines).toHaveLength(3);
  });

  it("never holds more of one coffee than the server takes", () => {
    expect(withLine(withLine(EMPTY, line({ quantity: 15 })), line({ quantity: 15 })).lines[0]?.quantity).toBe(
      20,
    );
  });

  it("takes a line out at zero, and makes one of two that became the same", () => {
    const two = withLine(withLine(EMPTY, line()), line({ grind: "drip", quantity: 2 }));
    expect(changeLine(two, 0, { quantity: 0 }).lines).toEqual([line({ grind: "drip", quantity: 2 })]);
    expect(changeLine(two, 1, { grind: "whole_bean" }).lines).toEqual([line({ quantity: 3 })]);
    expect(changeLine(two, 7, { quantity: 3 })).toBe(two);
  });

  it("knows one way to get it for each shop", () => {
    const bag = withShop(withShop(EMPTY, { roasteryId: "a", get: "pickup", trips: "one" }), {
      roasteryId: "a",
      get: "shipping",
      trips: "one",
    });
    expect(bag.shops).toEqual([{ roasteryId: "a", get: "shipping", trips: "one" }]);
  });
});
