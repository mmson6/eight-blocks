import { describe, expect, it } from "vitest";
import { boxOf, boxSize, ESTIMATED_GRAMS, sizeFor, USUAL_BOXES } from "./parcel";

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

describe("what a box measures", () => {
  it("has a usual size for each weight with a price, and one for all above", () => {
    expect(USUAL_BOXES.map((b) => b.upToGrams).slice(0, -1)).toEqual([...ESTIMATED_GRAMS]);
    expect(sizeFor([], 395)).toEqual({ length: 10, width: 7, height: 3 });
    expect(sizeFor([], 453)).toEqual(sizeFor([], 395));
    expect(sizeFor([], 750)).toEqual({ length: 12, width: 9, height: 4 });
    expect(sizeFor([], 60_000)).toEqual({ length: 18, width: 14, height: 12 });
  });
  it("stays below a cubic foot up to 20 pounds, because above it the mail charges for the space", () => {
    const small = USUAL_BOXES.slice(0, -1);
    expect(small.filter((b) => b.length * b.width * b.height > 1728)).toEqual([]);
    expect(USUAL_BOXES.map((b) => boxSize([b.length, b.width, b.height]))).not.toContain(null);
  });
  it("takes the box of the shop, and only for the weight it was typed for", () => {
    const own = [{ upToGrams: 907, length: 9, width: 9, height: 5 }];
    expect(sizeFor(own, 750)).toEqual({ length: 9, width: 9, height: 5 });
    expect(sizeFor(own, 395)).toEqual({ length: 10, width: 7, height: 3 });
  });
  it("puts the longest side first, to a tenth of an inch", () => {
    expect(boxSize([4, 12.04, 9.25])).toEqual({ length: 12, width: 9.3, height: 4 });
  });
  it("knows a box that does not go", () => {
    expect(boxSize([12, 9, 0])).toBeNull();
    expect(boxSize([5, 4, 3])).toBeNull();
    expect(boxSize([50, 20, 10])).toBeNull();
    expect(boxSize([48, 20, 10])).toEqual({ length: 48, width: 20, height: 10 });
    // The smallest that goes, and a tenth less of each side.
    expect(boxSize([6, 4, 0.5])).toEqual({ length: 6, width: 4, height: 0.5 });
    expect(boxSize([5.9, 4, 0.5])).toBeNull();
    expect(boxSize([6, 4, 0.4])).toBeNull();
  });
});
