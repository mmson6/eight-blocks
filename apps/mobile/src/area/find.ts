import { type AnswerOf, listAreas, listCities } from "@eightblocks/contracts";
import { ask } from "@eightblocks/phone/api/ask";
import { useAsk } from "@eightblocks/phone/api/query";
import * as Location from "expo-location";
import type { Area } from "../me/visitor";
import { byDistance, milesTo, type Point } from "./miles";

export type AreaPage = AnswerOf<typeof listAreas>;
export type AreaRow = AreaPage["areas"][number];

export type Whereabouts =
  | { readonly kind: "near"; readonly area: Area }
  /** Nobody of ours is near. */
  | { readonly kind: "far"; readonly far: FarAway }
  /** They said no to the question of the phone. That is fine. */
  | { readonly kind: "refused" }
  | { readonly kind: "failed" };

export interface FarAway {
  /** "Milwaukee, WI". null: only the phone knows where it is. */
  readonly name: string | null;
  readonly at: Point;
  readonly miles: number;
  /** The closest city of ours. */
  readonly city: string;
  readonly market: string;
}

export const areaOf = (market: string, a: Pick<AreaRow, "slug" | "name" | "zips">): Area => ({
  market,
  slug: a.slug,
  name: a.name,
  ...(a.zips[0] ? { zip: a.zips[0] } : {}),
});

export type LocationState = "yes" | "no" | "not_asked";
/** What somebody has told the phone. It does not ask. */
export async function locationState(): Promise<LocationState> {
  const { granted, status } = await Location.getForegroundPermissionsAsync();
  return granted ? "yes" : status === "undetermined" ? "not_asked" : "no";
}

/** In a cellar a phone looks for its place for minutes. Typing a neighborhood takes ten seconds. */
const PATIENCE = 12_000;
const orTooLong = <T>(work: Promise<T>): Promise<T> =>
  Promise.race([
    work,
    new Promise<never>((_, no) => setTimeout(() => no(new Error("It takes too long")), PATIENCE)),
  ]);

/** Somebody at a counter waits no longer than this for a question. */
const QUICKLY = 2_500;
/**
 * How far this phone is from a place, if it may know that already and finds out fast. It never asks for it, and nobody else learns the
 * answer.
 */
export async function milesFrom(place: Point): Promise<number | null> {
  try {
    if ((await locationState()) !== "yes") return null;
    const found =
      (await Location.getLastKnownPositionAsync({ maxAge: 60_000 })) ??
      (await Promise.race([
        Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }),
        new Promise<null>((done) => setTimeout(() => done(null), QUICKLY)),
      ]));
    return found && milesTo({ lat: found.coords.latitude, lng: found.coords.longitude }, place);
  } catch {
    return null;
  }
}

async function position(): Promise<Point | "refused"> {
  const { granted } = await Location.requestForegroundPermissionsAsync();
  if (!granted) return "refused";
  // A few blocks are exact enough, and a place of ten minutes ago is, too.
  const last = await Location.getLastKnownPositionAsync({ maxAge: 600_000 }).catch(() => null);
  const { coords } =
    last ?? (await orTooLong(Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced })));
  return { lat: coords.latitude, lng: coords.longitude };
}

/**
 * Which neighborhood this phone is in. It asks for the middle of every one and looks for the closest by itself, so nobody learns where
 * somebody is.
 */
export async function findMe(): Promise<Whereabouts> {
  try {
    const me = await position();
    if (me === "refused") return { kind: "refused" };
    const { cities } = await ask(listCities, { query: {} });
    const [city] = byDistance(
      me,
      cities.filter((c) => c.isOpen).map((c) => ({ ...c, at: c.center })),
    );
    if (!city) return { kind: "failed" };
    const miles = milesTo(me, city.center);
    if (miles > city.nearbyMiles)
      return {
        kind: "far",
        far: { name: null, at: me, miles: Math.round(miles), city: city.name, market: city.slug },
      };
    const { areas } = await ask(listAreas, { query: { market: city.slug } });
    const [closest] = byDistance(me, areas);
    return closest ? { kind: "near", area: areaOf(city.slug, closest) } : { kind: "failed" };
  } catch {
    return { kind: "failed" };
  }
}

/** The neighborhoods that somebody means, or all of them. */
export const useAreas = (market: string | undefined, typed: string) =>
  useAsk(
    listAreas,
    { query: { market: market ?? "", ...(typed.trim() ? { q: typed.trim() } : {}) } },
    { when: Boolean(market), last: true, fresh: 3600 },
  );

/** Where a neighborhood is, for sorting what lies around it. */
export const placeOf = (page: AreaPage | undefined, slug: string | undefined): Point | null =>
  page?.areas.find((a) => a.slug === slug)?.at ?? page?.market.center ?? null;
