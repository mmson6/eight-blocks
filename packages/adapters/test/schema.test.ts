import { readFile } from "node:fs/promises";
import { createMigratedDatabase, type TempDatabase } from "@eightblocks/testing";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { LIST_FILE, readSchema, SCHEMA_FILE, schemaList, schemaTypes } from "../src/postgres/generate-schema";

// The types of the tables and `docs/TABLES.md` come from the database. Whoever adds a migration and forgets to write them
// anew (`pnpm --filter @eightblocks/adapters schema`) hears it here.

const adminUrl = process.env.DATABASE_URL;
/** The file is formatted after it was written: other spaces, and a line before the first of many words. */
const flat = (text: string): string => text.replaceAll(/\s+/g, "").replaceAll(/([:<(])\|/g, "$1");

/** Links to another table with no index that begins with them and knows every row. One that leaves out only empty ones will do. */
const WITHOUT_AN_INDEX = `
  select format('%s (%s)', link.conrelid::regclass, col.attname) as link
  from pg_constraint link join pg_attribute col on col.attrelid = link.conrelid and col.attnum = link.conkey[1]
  where link.contype = 'f' and link.connamespace = 'public'::regnamespace
    and not exists (
      select from pg_index i where i.indrelid = link.conrelid and i.indkey[0] = col.attnum
        and (i.indpred is null or pg_get_expr(i.indpred, i.indrelid) = format('(%I IS NOT NULL)', col.attname)))
  order by 1`;

describe.skipIf(!adminUrl)("the tables as our code knows them", () => {
  let temp: TempDatabase;
  beforeAll(async () => {
    temp = await createMigratedDatabase(adminUrl ?? "");
  });
  afterAll(() => temp.drop());

  it("are the tables of the database", async () => {
    const schema = await readSchema(temp.url);
    expect(await readFile(LIST_FILE, "utf8")).toBe(schemaList(schema));
    expect(flat(await readFile(SCHEMA_FILE, "utf8"))).toBe(flat(schemaTypes(schema)));
  });

  // When a row goes, PostgreSQL looks for it in every table that points to it, and reads all of a table that has no index for that.
  it("have an index for each link to another table", async () => {
    const db = new pg.Client({ connectionString: temp.url });
    await db.connect();
    const { rows } = await db.query<{ link: string }>(WITHOUT_AN_INDEX);
    await db.end();
    expect(rows.map((row) => row.link)).toEqual([]);
  });
});
