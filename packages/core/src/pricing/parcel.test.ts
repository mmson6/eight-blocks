import { describe, expect, it } from "vitest";
import { boxOf } from "./parcel";

describe("boxOf", () => {
  it("weighs one 12 oz bag as 14 ounces, as on the page for labels (Web 7.12)", () => {
    expect(boxOf([{ grams: 340, quantity: 1 }])).toEqual({ grams: 395, ounces: 14 });
  });
  it("adds up the bags and their wrapping, rounded up to the next ounce", () => {
    expect(boxOf([{ grams: 340, quantity: 2 }])).toEqual({ grams: 750, ounces: 27 });
    // One 2 lb bag and one of 12 oz. Three bags do not fit in a mailer.
    expect(
      boxOf([
        { grams: 907, quantity: 1 },
        { grams: 340, quantity: 1 },
      ]).grams,
    ).toBe(1317);
    expect(boxOf([{ grams: 340, quantity: 3 }])).toEqual({ grams: 1215, ounces: 43 });
  });
  it("sends no empty box", () => {
    expect(() => boxOf([])).toThrow("An empty box is not sent");
  });
});
