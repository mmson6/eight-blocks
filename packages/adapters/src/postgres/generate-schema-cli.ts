import { randomBytes } from "node:crypto";
import path from "node:path";
import pg from "pg";
import { writeSchema } from "./generate-schema";
import { migrate } from "./migrate";

// Makes a database, runs all migrations in it, writes the types and the list of tables, and drops it.
const admin = process.env.DATABASE_URL;
if (!admin) throw new Error("DATABASE_URL is required");
const name = `hb_schema_${randomBytes(4).toString("hex")}`;
const url = new URL(admin);
url.pathname = `/${name}`;

async function asAdmin(statement: string) {
  const client = new pg.Client({ connectionString: admin });
  await client.connect();
  await client.query(statement);
  await client.end();
}

await asAdmin(`create database ${name}`);
try {
  await migrate({
    connectionString: url.toString(),
    dir: path.resolve(import.meta.dirname, "../../../../db/migrations"),
  });
  await writeSchema(url.toString());
} finally {
  await asAdmin(`drop database ${name} with (force)`);
}
