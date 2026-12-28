export interface Point {
  readonly lat: number;
  readonly lng: number;
}
const EARTH_MILES = 3958.8;
const rad = (d: number) => (d * Math.PI) / 180;

/** Worked out here, on the phone, so the position never leaves it. */
export function milesTo(a: Point, b: Point): number {
  const h =
    Math.sin(rad(b.lat - a.lat) / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 2 * EARTH_MILES * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** The nearest first. What has no place comes last. */
export const byDistance = <T extends { readonly at: Point | null }>(from: Point, all: readonly T[]): T[] =>
  all
    .map((x) => ({ x, miles: x.at ? milesTo(from, x.at) : 9e9 }))
    .sort((a, b) => a.miles - b.miles)
    .map(({ x }) => x);
