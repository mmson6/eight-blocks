import { describe, expect, it } from "vitest";
import { milesBetween } from "./near";

const CHICAGO = { lat: 41.8781, lng: -87.6298 };
const MILWAUKEE = { lat: 43.0389, lng: -87.9065 };

describe("near", () => {
  it("measures in a straight line, the same in both directions", () => {
    // One degree north is 69 miles everywhere. Milwaukee is 92 miles by road and 81 on the map.
    expect(milesBetween({ lat: 41, lng: -87 }, { lat: 42, lng: -87 })).toBeCloseTo(69.1, 1);
    expect(milesBetween(CHICAGO, MILWAUKEE)).toBeCloseTo(81.4, 1);
    expect(milesBetween(MILWAUKEE, CHICAGO)).toBe(milesBetween(CHICAGO, MILWAUKEE));
    expect(milesBetween(CHICAGO, CHICAGO)).toBe(0);
  });
});
