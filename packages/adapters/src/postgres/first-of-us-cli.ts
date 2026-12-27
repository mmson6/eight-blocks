import { createDatabase } from "./database";
import { firstOfUs } from "./first-of-us";

// Usage: pnpm first-of-us mike@eightblocks.market "Mike Son"
// Once, on the day the site goes online. Everybody after the first one is added on the page "Staff and log".
const connectionString = process.env.MIGRATION_DATABASE_URL ?? process.env.DATABASE_URL;
const [email, ...name] = process.argv.slice(2).filter((a) => a !== "--");
if (!connectionString || !email || name.length === 0) {
  console.error(
    'Usage: MIGRATION_DATABASE_URL=postgres://owner... pnpm first-of-us you@example.com "Your Name"',
  );
  process.exit(1);
}
const database = createDatabase(connectionString);
try {
  const done = await firstOfUs(database, { email, name: name.join(" ") }, new Date());
  console.log(
    done === "added"
      ? `${email} may do everything. Sign in at /admin/signin with a code by email, then make your passkey.`
      : "Somebody may do everything already. Add people on the page “Staff and log”.",
  );
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await database.destroy();
}
