import { describe, expect, it } from "vitest";
import { poundsOf, weightIn } from "./weights";

describe("a weight that somebody types", () => {
  it("is in pounds, however it is written", () => {
    expect(poundsOf("23.4")).toBe(23.4);
    expect(poundsOf("23,4 lb")).toBe(23.4);
    expect(poundsOf("1,200 lbs")).toBe(1200);
    expect(poundsOf(" 4 lb. ")).toBe(4);
  });
  it("can come from a scale that knows only kilograms", () => {
    expect(poundsOf("10.5 kg")).toBe(23.15);
    expect(poundsOf("10500 g")).toBe(23.15);
    expect(poundsOf("2.135 kg")).toBe(4.71);
    expect(poundsOf("2.13", "kg")).toBe(4.7);
    expect(poundsOf("12 oz")).toBe(0.75);
  });
  it("is nothing when it could mean two things, or is no weight", () => {
    for (const text of ["", " ", "-3", "abc", "4.7.1", "3 bags", "1.234"]) expect(poundsOf(text)).toBeNull();
  });
  it("is shown as their scale shows it", () => {
    expect(weightIn(4.7, "lb")).toBe("4.70 lb");
    expect(weightIn(4.7, "kg")).toBe("2.13 kg");
    expect(weightIn(4.7, "g")).toBe("2,132 g");
  });
});
