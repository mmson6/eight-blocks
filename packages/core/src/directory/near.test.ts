import { describe, expect, it } from "vitest";
import { milesBetween, milesShown, nearest } from "./near";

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

  it("is written the way people say it", () => {
    expect(milesShown(0.79)).toBe("0.8 mi");
    expect(milesShown(3.12)).toBe("3.1 mi");
    expect(milesShown(3)).toBe("3.0 mi");
    expect(milesShown(9.97)).toBe("10 mi");
    expect(milesShown(81.4)).toBe("81 mi");
    expect(milesShown(0)).toBe("0.1 mi");
  });

  it("puts the closest first, stops at the limit, and skips who has no point on the map", () => {
    const at = (lat: number) => ({ lat, lng: CHICAGO.lng });
    const shops = [
      { name: "far", at: at(42.6) },
      { name: "second", at: at(41.92) },
      { name: "first", at: at(41.89) },
      { name: "nobody knows where", at: null },
    ];
    expect(nearest(shops, CHICAGO, 40).map((found) => found.place.name)).toEqual(["first", "second"]);
    expect(nearest(shops, CHICAGO, 60).map((found) => found.place.name)).toEqual(["first", "second", "far"]);
    expect(nearest(shops, MILWAUKEE, 20)).toEqual([]);
  });
});
