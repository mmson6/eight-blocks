import { randomBytes } from "node:crypto";
import path from "node:path";
import pg from "pg";

export const MIGRATIONS_DIR = path.resolve(import.meta.dirname, "../../../db/migrations");

export interface TempDatabase {
  /** Connection string of the new, empty database. */
  readonly url: string;
  drop(): Promise<void>;
}

/**
 * Creates an empty database next to the one `adminUrl` points at, for one test file.
 * Tests that need Postgres read DATABASE_URL and skip themselves when it is not set.
 */
export async function createTempDatabase(adminUrl: string): Promise<TempDatabase> {
  const name = `hb_test_${randomBytes(6).toString("hex")}`;

  await withAdmin(adminUrl, (c) => c.query(`create database ${name}`));

  const url = new URL(adminUrl);
  url.pathname = `/${name}`;

  return {
    url: url.toString(),
    drop: () =>
      withAdmin(adminUrl, async (c) => {
        // A pg pool reports "ended" slightly before its sockets are really closed. Wait for the
        // server to see them gone, so the forced drop below does not kill a connection mid-close.
        for (let attempt = 0; attempt < 40; attempt++) {
          const open = await c.query<{ n: number }>(
            "select count(*)::int as n from pg_stat_activity where datname = $1",
            [name],
          );
          if (open.rows[0]?.n === 0) break;
          await new Promise((resolve) => setTimeout(resolve, 50));
        }
        await c.query(`drop database if exists ${name} with (force)`);
      }),
  };
}

async function withAdmin(adminUrl: string, run: (client: pg.Client) => Promise<unknown>) {
  const client = new pg.Client({ connectionString: adminUrl });
  await client.connect();
  try {
    await run(client);
  } finally {
    await client.end();
  }
}

/**
 * Creates (once per cluster) a login shaped like the API's production login: it owns nothing
 * and inherits nothing, and may only switch into hb_app, hb_system or hb_numbers. Call it after the
 * migrations have run, because those create the group roles.
 * Returns the connection string for `databaseUrl` as that login.
 */
export async function ensureApiLogin(adminUrl: string, databaseUrl: string): Promise<string> {
  const NAME = "hb_api_test";
  await withAdmin(adminUrl, async (c) => {
    // Roles are shared by every database in the cluster, and test files run in parallel.
    await c.query("select pg_advisory_lock(7788991)");
    try {
      const exists = await c.query("select 1 from pg_roles where rolname = $1", [NAME]);
      if (exists.rowCount === 0) {
        await c.query(`create role ${NAME} login noinherit password '${NAME}'`);
      }
      await c.query(`grant hb_app, hb_system, hb_numbers to ${NAME}`);
    } finally {
      await c.query("select pg_advisory_unlock(7788991)");
    }
  });
  const url = new URL(databaseUrl);
  url.username = NAME;
  url.password = NAME;
  return url.toString();
}
