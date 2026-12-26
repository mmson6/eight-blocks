import { createHash, randomBytes } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import pg from "pg";

export const MIGRATIONS_DIR = path.resolve(import.meta.dirname, "../../../db/migrations");

export interface TempDatabase {
  /** Connection string of the new database, as its owner. */
  readonly url: string;
  drop(): Promise<void>;
}

/**
 * Creates an empty database next to the one `adminUrl` points at, for one test file.
 * Tests that need Postgres read DATABASE_URL and skip themselves when it is not set.
 */
export async function createTempDatabase(adminUrl: string): Promise<TempDatabase> {
  return fromTemplate(adminUrl, null);
}

/**
 * The same with all migrations in it. The first test file builds a template, every other one copies it,
 * which takes a tenth of a second. A changed migration makes a new template.
 */
export async function createMigratedDatabase(adminUrl: string): Promise<TempDatabase> {
  const files = readdirSync(MIGRATIONS_DIR)
    .filter((f) => /^\d{4}_.+\.sql$/.test(f))
    .sort()
    .map((f) => readFileSync(path.join(MIGRATIONS_DIR, f), "utf8"));
  const hash = createHash("sha256").update(files.join("\n--\n")).digest("hex").slice(0, 12);
  const template = `hb_template_${hash}`;

  await withAdmin(adminUrl, async (c) => {
    await c.query("select pg_advisory_lock(7788992)");
    try {
      if (await isThere(c, template)) return;
      await dropUnused(c, "hb_template_");
      await c.query(`create database ${template}`);
      const inside = new pg.Client({ connectionString: urlOf(adminUrl, template) });
      await inside.connect();
      try {
        for (const sql of files) await inside.query(`begin; ${sql}; commit;`);
      } finally {
        await inside.end();
      }
      await c.query(`alter database ${template} is_template true`);
      await isThere(c, template);
    } finally {
      await c.query("select pg_advisory_unlock(7788992)");
    }
  });
  return fromTemplate(adminUrl, template);
}

/**
 * A copy of a migrated database that `fill` has put something into. Filled once for each `key`, then copied, so
 * a test with three shops starts as fast as an empty one. A changed key makes a new template.
 */
export async function createFilledDatabase(
  adminUrl: string,
  key: string,
  fill: (url: string) => Promise<void>,
): Promise<TempDatabase> {
  const template = `hb_filled_${createHash("sha256").update(key).digest("hex").slice(0, 12)}`;
  await withAdmin(adminUrl, async (c) => {
    await c.query("select pg_advisory_lock(7788993)");
    try {
      if (await isThere(c, template)) return;
      await dropUnused(c, "hb_filled_");
      const fresh = await createMigratedDatabase(adminUrl);
      await fill(fresh.url);
      await c.query(`create database ${template} template ${new URL(fresh.url).pathname.slice(1)}`);
      await c.query(`alter database ${template} is_template true`);
      await isThere(c, template);
      await fresh.drop();
    } finally {
      await c.query("select pg_advisory_unlock(7788993)");
    }
  });
  return fromTemplate(adminUrl, template);
}

/** Two copies of the repository can test at the same time, with other migrations. Neither may take the other's template. */
const UNUSED_HOURS = 6;

/** Is this template there? Then it is noted that somebody uses it now. */
async function isThere(c: pg.Client, template: string): Promise<boolean> {
  const found = await c.query("select 1 from pg_database where datname = $1 and datistemplate", [template]);
  if (found.rowCount !== 1) return false;
  await c.query(`comment on database ${template} is '${new Date().toISOString()}'`);
  return true;
}

async function dropUnused(c: pg.Client, start: string): Promise<void> {
  const all = await c.query<{ datname: string; used: string | null }>(
    "select datname, shobj_description(oid, 'pg_database') as used from pg_database where starts_with(datname, $1)",
    [start],
  );
  const before = Date.now() - UNUSED_HOURS * 3_600_000;
  for (const { datname, used } of all.rows) {
    if (used && Date.parse(used) > before) continue;
    await c.query(`alter database ${datname} is_template false`);
    await c.query(`drop database ${datname} with (force)`);
  }
}

function urlOf(adminUrl: string, database: string): string {
  const url = new URL(adminUrl);
  url.pathname = `/${database}`;
  return url.toString();
}

async function fromTemplate(adminUrl: string, template: string | null): Promise<TempDatabase> {
  const name = `hb_test_${randomBytes(6).toString("hex")}`;
  await withAdmin(adminUrl, (c) =>
    c.query(`create database ${name}${template ? ` template ${template}` : ""}`),
  );

  return {
    url: urlOf(adminUrl, name),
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
 * and may only switch into hb_app, hb_system or hb_numbers. The one thing it holds all the time is
 * hb_auth, the tables of the sign-in library (migration 0009). Call it after the migrations have run,
 * because those create the group roles.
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
      await c.query(`grant hb_auth to ${NAME} with inherit true`);
    } finally {
      await c.query("select pg_advisory_unlock(7788991)");
    }
  });
  const url = new URL(databaseUrl);
  url.username = NAME;
  url.password = NAME;
  return url.toString();
}
