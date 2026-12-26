import { readFileSync } from "node:fs";
import path from "node:path";
import { createDatabase } from "./database";
import { loadPlaces, namedPlaces, postalAreas } from "./load-places";

// Usage: MIGRATION_DATABASE_URL=postgres://owner... pnpm places chicago ~/Downloads/US.txt data/places_chicagoland.csv
// Once before the list of roasteries comes in (docs/DEPLOY.md, part 4), and again whenever one of the two lists has changed.
const connectionString = process.env.MIGRATION_DATABASE_URL ?? process.env.DATABASE_URL;
const [city, codes, places] = process.argv.slice(2).filter((a) => a !== "--");
if (!connectionString || !city || !codes || !places) {
  console.error(
    "Usage: MIGRATION_DATABASE_URL=postgres://owner... pnpm places chicago US.txt data/places_chicagoland.csv\n" +
      "US.txt is in https://download.geonames.org/export/zip/US.zip",
  );
  process.exit(1);
}
/** pnpm starts this in the folder of the package. The files are named from where somebody typed the command. */
const read = (file: string) => readFileSync(path.resolve(process.env.INIT_CWD ?? ".", file), "utf8");
const database = createDatabase(connectionString);
try {
  const done = await loadPlaces(database, {
    city,
    codes: postalAreas(read(codes)),
    places: namedPlaces(read(places)),
  });
  console.log(`${done.codes} ZIP codes, ${done.places} places, ${done.listings} pages got their place.`);
  if (done.unknown.length > 0) console.log(`Not on the list of ZIP codes: ${done.unknown.join(", ")}`);
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await database.destroy();
}
