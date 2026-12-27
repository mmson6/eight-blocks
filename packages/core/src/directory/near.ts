// How far is it? The home page, the lists and the 40 miles ask here, and no map service is needed.

/** A point on the map, in degrees. */
export interface Place {
  readonly lat: number;
  readonly lng: number;
}

export const EARTH_MILES = 3958.8;
const rad = (degrees: number): number => (degrees * Math.PI) / 180;

/** Miles in a straight line. Roads are longer, so a page says "0.8 mi" and never "you drive 3 minutes". */
export function milesBetween(a: Place, b: Place): number {
  const half =
    Math.sin(rad(b.lat - a.lat) / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 2 * EARTH_MILES * Math.asin(Math.min(1, Math.sqrt(half)));
}
