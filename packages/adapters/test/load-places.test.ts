import { readFileSync } from "node:fs";
import path from "node:path";
import { createMigratedDatabase, type TempDatabase } from "@eightblocks/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDatabase, type Database, loadPlaces, namedPlaces, postalAreas } from "../src";

const adminUrl = process.env.DATABASE_URL;
const line = (code: string, town: string, region: string, lat: string, lng: string) =>
  ["US", code, town, "State", region, "County", "031", "", "", lat, lng, "4"].join("\t");
const CODES = [
  line("60647", "Chicago", "IL", "41.92", "-87.70"),
  line("60613", "Chicago", "IL", "41.95", "-87.66"),
  line("60657", "Chicago", "IL", "41.94", "-87.65"),
  line("60201", "Evanston", "IL", "42.05", "-87.69"),
  line("60202", "Evanston", "IL", "42.03", "-87.69"),
  line("47708", "Evanston", "IN", "38.03", "-86.80"),
  "US\t09001\tAPO AA\t\t\tErie\t029\t\t\t\t\t",
  "",
].join("\r\n");

it("reads the list of ZIP codes, and leaves out what has no place on a map", () => {
  expect(postalAreas(CODES)).toHaveLength(6);
  expect(postalAreas(CODES)[0]).toEqual({
    code: "60647",
    town: "Chicago",
    region: "IL",
    lat: 41.92,
    lng: -87.7,
  });
});

it("every place around our first city is named once, and no ZIP code twice", () => {
  const places = namedPlaces(
    readFileSync(path.resolve(import.meta.dirname, "../../../data/places_chicagoland.csv"), "utf8"),
  );
  expect(places.length).toBeGreaterThan(90);
  expect(new Set(places.map((p) => p.name)).size).toBe(places.length);
  const codes = places.flatMap((p) => p.codes);
  expect(new Set(codes).size).toBe(codes.length);
  expect(codes.every((c) => /^\d{5}$/.test(c))).toBe(true);
  expect(() => namedPlaces("name,kind,zip_codes\nLoop,town,60601")).toThrow("city_area or a suburb");
});

describe.skipIf(!adminUrl)("the places of a city", () => {
  let temp: TempDatabase;
  let db: Database;
  beforeAll(async () => {
    temp = await createMigratedDatabase(adminUrl as string);
    db = createDatabase(temp.url);
  });
  afterAll(async () => {
    await db.destroy();
    await temp.drop();
  });
  const codes = postalAreas(CODES);
  const places = namedPlaces(
    "name,kind,zip_codes\nLogan Square,city_area,60647\nLakeview,city_area,60613 60657\nEvanston,suburb,\nAtlantis,suburb,\n",
  );
  const load = (o: Partial<Parameters<typeof loadPlaces>[1]> = {}) =>
    loadPlaces(db, { city: "chicago", codes, places, ...o });

  it("get their middle from their ZIP codes, a town from all codes with its name in our state", async () => {
    const market = await db.selectFrom("market").select("id").executeTakeFirstOrThrow();
    await db
      .insertInto("listing")
      .values({
        slug: "two-hearted",
        name: "Two Hearted",
        region: "IL",
        market_id: market.id,
        status: "draft",
        postal_code: "60647",
      })
      .execute();
    expect(await load()).toEqual({ codes: 6, places: 3, listings: 1, unknown: ["Atlantis"] });

    const areas = await db.selectFrom("neighborhood").selectAll().orderBy("slug").execute();
    expect(areas.map((a) => [a.slug, a.kind, a.center_lat?.toFixed(3), a.center_lng?.toFixed(3)])).toEqual([
      ["evanston", "suburb", "42.040", "-87.690"],
      ["lakeview", "city_area", "41.945", "-87.655"],
      ["logan-square", "city_area", "41.920", "-87.700"],
    ]);
    const page = await db.selectFrom("listing").select(["neighborhood_id", "lat"]).executeTakeFirstOrThrow();
    expect(page).toEqual({ neighborhood_id: areas[2]?.id, lat: 41.92 });
    const other = await db
      .selectFrom("postal_area")
      .select("neighborhood_id")
      .where("postal_code", "=", "47708")
      .executeTakeFirstOrThrow();
    expect(other.neighborhood_id).toBeNull();
  });

  it("can be loaded again with a newer list, and keep their address", async () => {
    const before = await db.selectFrom("neighborhood").select(["id", "slug"]).orderBy("slug").execute();
    const moved = codes.map((c) => (c.code === "60647" ? { ...c, lat: 41.93 } : c));
    expect(await load({ codes: moved })).toMatchObject({ places: 3, listings: 0 });
    expect(await db.selectFrom("neighborhood").select(["id", "slug"]).orderBy("slug").execute()).toEqual(
      before,
    );
    const square = await db
      .selectFrom("neighborhood")
      .select("center_lat")
      .where("slug", "=", "logan-square")
      .executeTakeFirstOrThrow();
    expect(square.center_lat).toBeCloseTo(41.93);
  });

  it("says what cannot be right, and changes nothing", async () => {
    const twice = [...places, { name: "Lake View East", kind: "city_area" as const, codes: ["60657"] }];
    await expect(load({ places: twice })).rejects.toThrow("belong to two places: 60657");
    await expect(load({ city: "gotham" })).rejects.toThrow('There is no city "gotham"');
  });
});
