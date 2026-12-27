import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { expect, it } from "vitest";

// A column that no program names was planned once and forgotten. Mostly it hides something that a page promises and nobody does, or it
// keeps something about a person that nobody needs. It needs no database, only the text of both.

const root = path.resolve(import.meta.dirname, "../../..");
const files = (folder: string): string[] =>
  readdirSync(path.join(root, folder), { recursive: true, withFileTypes: true })
    .filter((f) => f.isFile() && /\.ts$/.test(f.name) && !/\.test\.ts$|^schema\.ts$/.test(f.name))
    .map((f) => path.join(f.parentPath, f.name))
    .filter((f) => !f.includes("node_modules") && !f.includes(`${path.sep}testing${path.sep}`));
const plain = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|\s)\/\/.*$/gm, "$1");

/** Tables that wait for the app on the phone (docs/BUILD_PLAN.md). */
const FOR_THE_APP = ["DeviceTable", "BrewLogTable", "ShelfBagTable"];
/** Better Auth reads and writes these by itself. */
const FOR_SIGNING_IN = /^Auth/;
/** Who did something, kept for the day on which somebody asks. No page shows it. */
const KEPT_AS_PROOF = ["AnnouncementTable.written_by"];

it("every column of every table is used by a program", () => {
  const code = ["packages/adapters/src", "packages/backend/src", "apps/api/src", "apps/worker/src"]
    .flatMap(files)
    .map((f) => plain(readFileSync(f, "utf8")))
    .join("\n");
  const words = new Set(code.match(/[a-z][a-z0-9_]*/g));
  const migrations = path.join(root, "db/migrations");
  // What a function or a policy of the database reads counts, too.
  const inDatabase = new Set(
    readdirSync(migrations)
      .flatMap((f) => {
        const sql = readFileSync(path.join(migrations, f), "utf8").replace(/--.*$/gm, "");
        return [...sql.matchAll(/\$\$[\s\S]*?\$\$/g), ...sql.matchAll(/create (?:policy|view)[\s\S]*?;/g)];
      })
      .flatMap(([body]) => body.match(/[a-z][a-z0-9_]*/g) ?? []),
  );
  const schema = readFileSync(path.join(root, "packages/adapters/src/postgres/schema.ts"), "utf8");
  const forgotten = [...schema.matchAll(/export interface (\w+Table) \{([\s\S]*?)\n\}/g)].flatMap(
    ([, table = "", body = ""]) =>
      FOR_THE_APP.includes(table) || FOR_SIGNING_IN.test(table)
        ? []
        : [...body.matchAll(/^ {2}(\w+)\??:/gm)]
            .map(([, column = ""]) => column)
            .filter((column) => !words.has(column) && !inDatabase.has(column))
            .map((column) => `${table}.${column}`),
  );
  expect(forgotten.filter((c) => !KEPT_AS_PROOF.includes(c))).toEqual([]);
});
