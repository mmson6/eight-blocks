import { describe, expect, it } from "vitest";
import { bpsOf, centsOf, inField, percentInField, poundsOf, wholeOf } from "./typed";

describe("what somebody types", () => {
  it("is read as an amount, however it is written", () => {
    expect(centsOf("$1,444")).toBe(144_400);
    expect(centsOf("1444.5")).toBe(144_450);
    expect(centsOf(" 1 444 ")).toBe(144_400);
    expect(centsOf("70¢")).toBe(70);
    expect(centsOf(".70")).toBe(70);
    expect(centsOf("0")).toBe(0);
  });
  it("is no amount when it could mean two things", () => {
    for (const text of ["", " ", "abc", "-5", "1.444.00", "12.345", "."])
      expect(centsOf(text), text).toBeNull();
  });
  it("is read as a part of a hundred", () => {
    expect(bpsOf("18%")).toBe(1800);
    expect(bpsOf("2.75")).toBe(275);
    expect(bpsOf("2,75")).toBe(275);
    expect(bpsOf("much")).toBeNull();
  });
  it("is read as a weight", () => {
    expect(poundsOf("23.4")).toBe(23.4);
    expect(poundsOf("23,4 lb")).toBe(23.4);
    expect(poundsOf("1,200 lbs")).toBe(1200);
    expect(poundsOf("-3")).toBeNull();
  });
  it("is read as a whole number", () => {
    expect(wholeOf("1,200")).toBe(1200);
    expect(wholeOf("12.5")).toBeNull();
  });
  it("stands in a field as we would write it", () => {
    expect(inField(144_400)).toBe("$1,444");
    expect(inField(740)).toBe("$7.40");
    expect(inField(null)).toBe("");
    expect(percentInField(1650)).toBe("16.5%");
    expect(centsOf(inField(98_765_43))).toBe(9_876_543);
  });
});
