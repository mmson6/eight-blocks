import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import pg from "pg";

export interface MigrateOptions {
  readonly connectionString: string;
  /** Folder of `NNNN_name.sql` files. */
  readonly dir: string;
  readonly log?: (line: string) => void;
}

export interface MigrateResult {
  readonly applied: string[];
  readonly alreadyApplied: string[];
}

/** Any fixed number. Two migration runs at once wait for each other on this lock. */
const ADVISORY_LOCK_KEY = 4_873_201;

/**
 * Plain-SQL migration runner.
 * - Files run in name order, each in its own transaction.
 * - What has run is recorded in `schema_migration` with a checksum.
 * - A file that changed after it ran stops the run (CLAUDE.md rule 9: add a new file instead).
 */
export async function migrate(options: MigrateOptions): Promise<MigrateResult> {
  const log = options.log ?? (() => {});
  const client = new pg.Client({ connectionString: options.connectionString });
  await client.connect();

  const applied: string[] = [];
  const alreadyApplied: string[] = [];

  try {
    await client.query("select pg_advisory_lock($1)", [ADVISORY_LOCK_KEY]);
    await client.query(`
      create table if not exists schema_migration (
        name        text primary key,
        checksum    text not null,
        applied_at  timestamptz not null default now()
      )`);

    const recorded = await client.query<{ name: string; checksum: string }>(
      "select name, checksum from schema_migration",
    );
    const done = new Map(recorded.rows.map((r) => [r.name, r.checksum]));

    const files = (await readdir(options.dir)).filter((f) => /^\d{4}_.+\.sql$/.test(f)).sort();

    for (const file of files) {
      const sqlText = await readFile(path.join(options.dir, file), "utf8");
      const checksum = createHash("sha256").update(sqlText).digest("hex");
      const previous = done.get(file);

      if (previous !== undefined) {
        if (previous !== checksum) {
          throw new Error(
            `Migration ${file} was edited after it ran. Restore it and put the change in a new file.`,
          );
        }
        alreadyApplied.push(file);
        continue;
      }

      await client.query("begin");
      try {
        await client.query(sqlText);
        await client.query("insert into schema_migration (name, checksum) values ($1, $2)", [file, checksum]);
        await client.query("commit");
      } catch (error) {
        await client.query("rollback");
        throw new Error(`Migration ${file} failed and was rolled back`, { cause: error });
      }
      applied.push(file);
      log(`applied ${file}`);
    }

    if (applied.length === 0) log("nothing to apply");
    return { applied, alreadyApplied };
  } finally {
    // The lock is tied to this connection, so closing the connection releases it.
    await client.end();
  }
}
