import { SYSTEM } from "@eightblocks/core";
import { sql } from "kysely";
import { readCsv } from "../services/sheets";
import { withActor } from "./actor";
import type { Database } from "./database";
import { asSystem } from "./roles";
import { slugOf } from "./slug";

/** A ZIP code with its town and its middle. */
export interface PostalArea {
  readonly code: string;
  readonly town: string;
  readonly region: string;
  readonly lat: number;
  readonly lng: number;
}
/** A part of a city, or a town around it, as people call it. No ZIP codes: all of the town with this name. */
export interface NamedPlace {
  readonly name: string;
  readonly kind: "city_area" | "suburb";
  readonly codes: readonly string[];
}

/**
 * The list of GeoNames, https://download.geonames.org/export/zip/US.zip: a line for each ZIP code with tabs between country, code, town,
 * state, its two letters, county, its number, two empty ones, latitude, longitude and how exact it is. Free under CC BY 4.0, and
 * our terms name them for it.
 */
export function postalAreas(text: string): PostalArea[] {
  return text.split(/\r?\n/).flatMap((line): PostalArea[] => {
    const cells = line.split("\t");
    const [, code = "", town = "", , region = ""] = cells;
    const [lat, lng] = [Number(cells[9]), Number(cells[10])];
    // Addresses of the army have no place on a map.
    const isPlace =
      /^\d{5}$/.test(code) && town !== "" && /^[A-Z]{2}$/.test(region) && lat !== 0 && lng !== 0;
    return isPlace && Number.isFinite(lat) && Number.isFinite(lng) ? [{ code, town, region, lat, lng }] : [];
  });
}

/** `data/places_….csv`: name, kind, and the ZIP codes with a space between them. */
export function namedPlaces(text: string): NamedPlace[] {
  const [, ...rows] = readCsv(text.replace(/^\uFEFF/, ""));
  return rows
    .filter((r) => (r[0] ?? "").trim() !== "")
    .map(([name = "", kind = "", codes = ""]) => {
      const k = kind.trim();
      if (k !== "city_area" && k !== "suburb")
        throw new Error(`"${name}" is a city_area or a suburb, not "${kind}"`);
      return { name: name.trim(), kind: k, codes: codes.split(/\s+/).filter(Boolean) };
    });
}

export interface PlacesLoaded {
  readonly codes: number;
  readonly places: number;
  /** Pages about roasteries that have their part of the city now. */
  readonly listings: number;
  /** Named, but none of its ZIP codes is on the list. */
  readonly unknown: readonly string[];
}

const AT_ONCE = 2000;

/**
 * What "0.8 miles away", the choice of a neighborhood and a typed ZIP code need. It can run again whenever a list is newer: what is
 * there is brought up to date, and nothing that points to it gets lost.
 */
export async function loadPlaces(
  database: Database,
  o: { readonly city: string; readonly codes: readonly PostalArea[]; readonly places: readonly NamedPlace[] },
): Promise<PlacesLoaded> {
  const twice = o.places.flatMap((p) => p.codes).filter((code, i, all) => all.indexOf(code) !== i);
  if (twice.length > 0) throw new Error(`These ZIP codes belong to two places: ${twice.join(", ")}`);
  return withActor(database, SYSTEM, (trx) =>
    asSystem(trx, async () => {
      const market = await trx
        .selectFrom("market")
        .select(["id", "center_region", "shipping_regions"])
        .where("slug", "=", o.city)
        .executeTakeFirst();
      if (!market) throw new Error(`There is no city "${o.city}"`);
      for (let i = 0; i < o.codes.length; i += AT_ONCE) {
        await trx
          .insertInto("postal_area")
          .values(
            o.codes.slice(i, i + AT_ONCE).map((c) => ({
              postal_code: c.code,
              city: c.town,
              region: c.region,
              lat: c.lat,
              lng: c.lng,
            })),
          )
          .onConflict((c) =>
            c.columns(["country", "postal_code"]).doUpdateSet((e) => ({
              city: e.ref("excluded.city"),
              region: e.ref("excluded.region"),
              lat: e.ref("excluded.lat"),
              lng: e.ref("excluded.lng"),
            })),
          )
          .execute();
      }
      const unknown: string[] = [];
      let places = 0;
      for (const p of o.places) {
        let its = trx.selectFrom("postal_area").select(["postal_code", "lat", "lng"]);
        its =
          p.codes.length > 0
            ? its.where("postal_code", "in", [...p.codes])
            : its
                .where(sql`lower(city)`, "=", p.name.toLowerCase())
                .where("region", "=", market.center_region ?? "");
        const found = await its.execute();
        if (found.length === 0) {
          unknown.push(p.name);
          continue;
        }
        const middle = (of: "lat" | "lng") => found.reduce((sum, f) => sum + f[of], 0) / found.length;
        const values = { name: p.name, kind: p.kind, center_lat: middle("lat"), center_lng: middle("lng") };
        const { id } = await trx
          .insertInto("neighborhood")
          .values({ market_id: market.id, slug: slugOf(p.name, "place"), ...values })
          .onConflict((c) => c.columns(["market_id", "slug"]).doUpdateSet(values))
          .returning("id")
          .executeTakeFirstOrThrow();
        const codes = found.map((f) => f.postal_code);
        await trx
          .updateTable("postal_area")
          .set({ neighborhood_id: id })
          .where("postal_code", "in", codes)
          .execute();
        places += 1;
      }
      // Pages that were there before. What one of us has chosen by hand stays.
      const { numAffectedRows = 0n } = await sql`
        update listing l
        set neighborhood_id = p.neighborhood_id, lat = coalesce(l.lat, p.lat), lng = coalesce(l.lng, p.lng)
        from postal_area p
        where p.postal_code = left(l.postal_code, 5) and l.market_id = ${market.id}
          and l.neighborhood_id is null and p.neighborhood_id is not null`.execute(trx);
      return { codes: o.codes.length, places, listings: Number(numAffectedRows), unknown };
    }),
  );
}
