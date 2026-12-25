/** Where somebody is, as far as they told us: a neighborhood, never a position. It stays in this browser. */
export interface PlaceChoice {
  readonly market: string;
  readonly slug: string;
  readonly name: string;
}

export const PLACE_COOKIE = "hb_place";
export const YEAR = 31_536_000;

export function readPlace(raw: string | undefined): PlaceChoice | null {
  const [market = "", slug = "", name = ""] = decode(raw).split("|");
  return /^[a-z0-9-]+$/.test(market) && /^[a-z0-9-]+$/.test(slug) && name ? { market, slug, name } : null;
}
export const writePlace = (p: PlaceChoice): string => encodeURIComponent(`${p.market}|${p.slug}|${p.name}`);

function decode(raw: string | undefined): string {
  try {
    return decodeURIComponent(raw ?? "");
  } catch {
    return "";
  }
}
