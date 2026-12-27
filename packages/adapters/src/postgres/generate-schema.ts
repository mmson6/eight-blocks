import { writeFile } from "node:fs/promises";
import path from "node:path";
import pg from "pg";

/**
 * Reads a migrated database and writes two files from it: the table types for Kysely
 * (`schema.ts`) and the list of all tables for people (`docs/TABLES.md`).
 * A test compares both with what a fresh database would give, so they never get old.
 *
 *   DATABASE_URL=… pnpm --filter @eightblocks/adapters schema
 */

interface Column {
  readonly table: string;
  readonly name: string;
  readonly type: string;
  readonly nullable: boolean;
  readonly hasDefault: boolean;
  readonly generated: "always" | "by default" | null;
  readonly comment: string | null;
}

const TYPES: Readonly<Record<string, string>> = {
  text: "string",
  citext: "string",
  uuid: "string",
  bpchar: "string",
  time: "string",
  // A day without a time stays the text "2027-04-15", like PlainDate in core.
  date: "PlainDate",
  timestamptz: "Date",
  int2: "number",
  int4: "number",
  int8: "number",
  float8: "number",
  numeric: "number",
  bool: "boolean",
  jsonb: "Json",
};

function tsType(udt: string): string {
  const base = udt.startsWith("_") ? TYPES[udt.slice(1)] : TYPES[udt];
  if (!base) throw new Error(`No TypeScript type for the column type "${udt}"`);
  return udt.startsWith("_") ? `${base}[]` : base;
}

/** `CHECK ((status = ANY (ARRAY['a'::text, 'b'::text])))` gives the words that a column may hold. */
function allowedWords(definition: string): { column: string; words: string[] } | null {
  const match = /^CHECK \(\((\w+) = ANY \(ARRAY\[(.+?)\]\)\)\)$/.exec(definition);
  if (match?.[1] && match[2]) {
    const words = [...match[2].matchAll(/'((?:[^']|'')*)'::text/g)].map((w) =>
      (w[1] ?? "").replaceAll("''", "'"),
    );
    return words.length > 0 ? { column: match[1], words } : null;
  }
  const single = /^CHECK \(\((\w+) = '((?:[^']|'')*)'::text\)\)$/.exec(definition);
  return single?.[1] && single[2] !== undefined ? { column: single[1], words: [single[2]] } : null;
}

export async function readSchema(connectionString: string) {
  const client = new pg.Client({ connectionString });
  await client.connect();
  try {
    const columns = await client.query<Column>(`
      select c.table_name as table, c.column_name as name, c.udt_name as type,
             c.is_nullable = 'YES' as nullable, c.column_default is not null as "hasDefault",
             case when c.is_generated = 'ALWAYS' then 'always'
                  when c.identity_generation = 'ALWAYS' then 'always'
                  when c.identity_generation = 'BY DEFAULT' then 'by default' end as generated,
             col_description((quote_ident(c.table_schema) || '.' || quote_ident(c.table_name))::regclass, c.ordinal_position) as comment
      from information_schema.columns c
      join information_schema.tables t using (table_schema, table_name)
      where c.table_schema = 'public' and t.table_type = 'BASE TABLE' and c.table_name <> 'schema_migration'
      order by c.table_name, c.ordinal_position`);
    const checks = await client.query<{ table: string; definition: string }>(`
      select conrelid::regclass::text as table, pg_get_constraintdef(oid) as definition
      from pg_constraint where contype = 'c' and connamespace = 'public'::regnamespace`);
    const keys = await client.query<{ table: string; type: string; definition: string }>(`
      select conrelid::regclass::text as table, contype as type, pg_get_constraintdef(oid) as definition
      from pg_constraint where contype in ('p', 'u', 'f') and connamespace = 'public'::regnamespace
      order by 1, 2, 3`);
    const comments = await client.query<{ table: string; comment: string | null }>(`
      select c.relname as table, obj_description(c.oid) as comment
      from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'`);

    const words = new Map<string, string[]>();
    for (const { table, definition } of checks.rows) {
      const found = allowedWords(definition);
      if (found) words.set(`${table}.${found.column}`, found.words);
    }
    return {
      columns: columns.rows,
      words,
      keys: keys.rows,
      comments: new Map(comments.rows.map((c) => [c.table, c.comment])),
    };
  } finally {
    await client.end();
  }
}

type Schema = Awaited<ReturnType<typeof readSchema>>;

const pascal = (name: string) => name.replace(/(^|_)(\w)/g, (_, __, letter: string) => letter.toUpperCase());

function byTable(schema: Schema) {
  const tables = new Map<string, Column[]>();
  for (const column of schema.columns) {
    const list = tables.get(column.table) ?? [];
    list.push(column);
    tables.set(column.table, list);
  }
  return tables;
}

export function schemaTypes(schema: Schema): string {
  const out = [
    'import type { PlainDate } from "@eightblocks/core";',
    'import type { ColumnType, Generated, GeneratedAlways } from "kysely";',
    "",
    "/*",
    " * Made by `pnpm --filter @eightblocks/adapters schema` from db/migrations. Do not edit it by hand:",
    " * change the database with a new migration and run the command again. A test compares the two.",
    " */",
    "",
    "export type Json = null | boolean | number | string | Json[] | { [key: string]: Json | undefined };",
    "/** Read as a value, written as JSON text or a value. */",
    "export type JsonColumn = ColumnType<Json, unknown, unknown>;",
    "",
  ];
  const tables = byTable(schema);
  for (const [table, columns] of tables) {
    out.push(`export interface ${pascal(table)}Table {`);
    for (const c of columns) {
      const words = schema.words.get(`${table}.${c.name}`);
      let type =
        words && c.type === "text" ? words.map((w) => JSON.stringify(w)).join(" | ") : tsType(c.type);
      if (c.type === "jsonb") type = "JsonColumn";
      if (c.nullable && c.generated !== "always")
        type = c.type === "jsonb" ? "ColumnType<Json | null, unknown, unknown>" : `${type} | null`;
      if (c.generated === "always") type = `GeneratedAlways<${type}${c.nullable ? " | null" : ""}>`;
      else if (c.hasDefault)
        type = c.type === "jsonb" ? "ColumnType<Json, unknown, unknown>" : `Generated<${type}>`;
      out.push(`  ${c.name}: ${type};`);
    }
    out.push("}", "");
  }
  out.push("export interface DB {");
  for (const table of tables.keys()) out.push(`  ${table}: ${pascal(table)}Table;`);
  out.push("}", "");
  return out.join("\n");
}

export function schemaList(schema: Schema): string {
  const out = [
    "# All tables",
    "",
    "Made by `pnpm --filter @eightblocks/adapters schema` from `db/migrations`. Do not edit it by hand.",
    "`?` may be empty, `=` the database fills it in by itself.",
    "",
  ];
  for (const [table, columns] of byTable(schema)) {
    const primary = schema.keys.find((k) => k.table === table && k.type === "p")?.definition ?? "";
    const inKey = new Set((/\((.+)\)/.exec(primary)?.[1] ?? "").split(", "));
    const points = new Map<string, string>();
    for (const k of schema.keys.filter((k) => k.table === table && k.type === "f")) {
      const m = /^FOREIGN KEY \((\w+)\) REFERENCES (\w+)/.exec(k.definition);
      if (m?.[1] && m[2]) points.set(m[1], m[2]);
    }
    const cells = columns.map((c) => {
      const words = schema.words.get(`${table}.${c.name}`);
      const kind = points.has(c.name) ? `→${points.get(c.name)}` : words ? words.join("/") : c.type;
      return `${inKey.has(c.name) ? "**" : ""}${c.name}${inKey.has(c.name) ? "**" : ""}${c.nullable ? "?" : ""}${c.hasDefault || c.generated ? "=" : ""} ${kind}`;
    });
    const comment = schema.comments.get(table);
    out.push(`**${table}**${comment ? ` (${comment})` : ""}: ${cells.join(", ")}`, "");
  }
  return out.join("\n");
}

export const SCHEMA_FILE = path.resolve(import.meta.dirname, "schema.ts");
export const LIST_FILE = path.resolve(import.meta.dirname, "../../../../docs/TABLES.md");

export async function writeSchema(connectionString: string) {
  const schema = await readSchema(connectionString);
  await writeFile(SCHEMA_FILE, schemaTypes(schema));
  await writeFile(LIST_FILE, schemaList(schema));
}
