import { milesTo, type Point } from "./miles";

/** The middle of some places, and how many miles a map has to show so that all of them are on it. */
export function around(
  places: readonly Point[],
  fallback: Point,
): { readonly center: Point; readonly miles: number } {
  if (places.length === 0) return { center: fallback, miles: 10 };
  const [lats, lngs] = [places.map((p) => p.lat), places.map((p) => p.lng)];
  const [top, bottom, left, right] = [
    Math.max(...lats),
    Math.min(...lats),
    Math.min(...lngs),
    Math.max(...lngs),
  ];
  const center = { lat: (top + bottom) / 2, lng: (left + right) / 2 };
  const wide = milesTo({ lat: center.lat, lng: left }, { lat: center.lat, lng: right });
  const high = milesTo({ lat: bottom, lng: center.lng }, { lat: top, lng: center.lng });
  // Pins are as wide as a thumb, and a map in a page is a little wider than high.
  return { center, miles: Math.max(3, wide * 1.5, high * 2.1) };
}
