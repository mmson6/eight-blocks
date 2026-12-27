/** Where somebody is, as far as they told us: a neighborhood, never a position. It stays in this browser. */
export interface PlaceChoice {
  readonly market: string;
  readonly slug: string;
  readonly name: string;
}

export const PLACE_COOKIE = "eb_place";
/** The proxy says with it which city stands in the address, so the frame of a page fits what it shows. */
export const CITY_HEADER = "x-city";
export const YEAR = 31_536_000;

export function readPlace(raw: string | undefined): PlaceChoice | null {
  const [market = "", slug = "", name = ""] = decode(raw).split("|");
  return /^[a-z0-9-]+$/.test(market) && /^[a-z0-9-]+$/.test(slug) && name ? { market, slug, name } : null;
}
/** Somebody chose a city and said no neighborhood (Web 12.11). */
export const readCity = (raw: string | undefined): string | null => {
  const [market = ""] = decode(raw).split("|");
  return /^[a-z0-9-]+$/.test(market) ? market : null;
};
export const writePlace = (p: PlaceChoice): string => encodeURIComponent(`${p.market}|${p.slug}|${p.name}`);

function decode(raw: string | undefined): string {
  try {
    return decodeURIComponent(raw ?? "");
  } catch {
    return "";
  }
}
