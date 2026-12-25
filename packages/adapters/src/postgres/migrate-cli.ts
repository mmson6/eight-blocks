import path from "node:path";
import { migrate } from "./migrate";

// Usage: MIGRATION_DATABASE_URL=postgres://owner... pnpm db:migrate
// Migrations must run as the role that owns the tables. The API's own login (DATABASE_URL)
// deliberately has no such rights in production, so a separate variable comes first.
const connectionString = process.env.MIGRATION_DATABASE_URL ?? process.env.DATABASE_URL;
if (!connectionString) {
  console.error("Set MIGRATION_DATABASE_URL (or DATABASE_URL). Copy .env.example to .env and fill it in.");
  process.exit(1);
}

const dir = path.resolve(import.meta.dirname, "../../../../db/migrations");

try {
  await migrate({ connectionString, dir, log: (line) => console.log(`[migrate] ${line}`) });
} catch (error) {
  console.error("[migrate] failed:", error);
  process.exit(1);
}
