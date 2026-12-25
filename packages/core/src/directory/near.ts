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

/** "0.8 mi" near by, "12 mi" further away. Never "0.0 mi": who lives next door reads "0.1 mi". */
export function milesShown(miles: number): string {
  return miles < 9.95
    ? `${Math.max(0.1, Math.round(miles * 10) / 10).toFixed(1)} mi`
    : `${Math.round(miles)} mi`;
}

/**
 * Who is near, the closest first. `withinMiles` is `market.nearby_miles`. A place without a point on the
 * map is left out, because "0 miles away" would put it on top.
 */
export function nearest<T extends { readonly at: Place | null }>(
  places: readonly T[],
  from: Place,
  withinMiles: number,
): { readonly place: T; readonly miles: number }[] {
  return places
    .flatMap((place) => (place.at ? [{ place, miles: milesBetween(from, place.at) }] : []))
    .filter((found) => found.miles <= withinMiles)
    .sort((a, b) => a.miles - b.miles);
}
