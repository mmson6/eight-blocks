import { readFile } from "node:fs/promises";
import { createMigratedDatabase } from "@eightblocks/testing";
import { describe, expect, it } from "vitest";
import { LIST_FILE, readSchema, SCHEMA_FILE, schemaList, schemaTypes } from "../src/postgres/generate-schema";

// The types of the tables and `docs/TABLES.md` come from the database. Whoever adds a migration and forgets to write them
// anew (`pnpm --filter @eightblocks/adapters schema`) hears it here.

const adminUrl = process.env.DATABASE_URL;
/** The file is formatted after it was written: other spaces, and a line before the first of many words. */
const flat = (text: string): string => text.replaceAll(/\s+/g, "").replaceAll(/([:<(])\|/g, "$1");

describe.skipIf(!adminUrl)("the tables as our code knows them", () => {
  it("are the tables of the database", async () => {
    const { url, drop } = await createMigratedDatabase(adminUrl ?? "");
    try {
      const schema = await readSchema(url);
      expect(await readFile(LIST_FILE, "utf8")).toBe(schemaList(schema));
      expect(flat(await readFile(SCHEMA_FILE, "utf8"))).toBe(flat(schemaTypes(schema)));
    } finally {
      await drop();
    }
  });
});
