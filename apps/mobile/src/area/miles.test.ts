import { describe, expect, it } from "vitest";
import { byDistance, milesTo } from "./miles";

const logan = { lat: 41.9285, lng: -87.7067 };
const pilsen = { lat: 41.8525, lng: -87.6614 };

describe("how far something is", () => {
  it("is measured on the phone, as the crow flies", () => {
    expect(milesTo(logan, pilsen)).toBeCloseTo(5.75, 1);
    expect(milesTo(logan, logan)).toBe(0);
  });

  it("the nearest stands first, and what has no place comes last", () => {
    const all = [
      { name: "nowhere", at: null },
      { name: "far", at: pilsen },
      { name: "near", at: logan },
    ];
    expect(byDistance(logan, all).map((x) => x.name)).toEqual(["near", "far", "nowhere"]);
  });
});
