import { createDatabase } from "./database";
import { lostPasskey } from "./first-of-us";

// Usage: MIGRATION_DATABASE_URL=postgres://owner... pnpm lost-passkey you@example.com
// When the passkey of the only one of us is gone. Whoever has a colleague asks them: "Staff and log", "Their passkey is gone".
const connectionString = process.env.MIGRATION_DATABASE_URL ?? process.env.DATABASE_URL;
const [email] = process.argv.slice(2).filter((a) => a !== "--");
if (!connectionString || !email) {
  console.error("Usage: MIGRATION_DATABASE_URL=postgres://owner... pnpm lost-passkey you@example.com");
  process.exit(1);
}
const database = createDatabase(connectionString);
try {
  const done = await lostPasskey(database, email, new Date());
  console.log(
    done === "forgotten"
      ? `Every passkey of ${email} is forgotten. Sign in at /admin/signin with a code by email, then make a new one.`
      : `${email} is not on the list of our people.`,
  );
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await database.destroy();
}
