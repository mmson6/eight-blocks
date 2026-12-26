import { createDatabase } from "./database";
import { tenSums } from "./ten-sums";

// Usage: MIGRATION_DATABASE_URL=postgres://owner... pnpm ten-sums
// Once for the live database and once for a copy from before: docs/DEPLOY.md, part 8.
const connectionString = process.env.MIGRATION_DATABASE_URL ?? process.env.DATABASE_URL;
if (!connectionString) {
  console.error("Usage: MIGRATION_DATABASE_URL=postgres://owner... pnpm ten-sums");
  process.exit(1);
}
const database = createDatabase(connectionString);
try {
  const sums = await tenSums(database);
  const width = Math.max(...sums.map((s) => s.what.length));
  for (const s of sums) console.log(`${s.what.padEnd(width)}  ${s.value.padStart(14)}`);
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await database.destroy();
}
