import { Kysely, PostgresDialect, sql } from "kysely";
import pg from "pg";
import type { DB } from "./schema";

export type Database = Kysely<DB>;

export interface CreateDatabaseOptions {
  /** Called when an idle pooled connection breaks (server restart, network drop). */
  readonly onIdleError?: (error: Error) => void;
}

export function createDatabase(connectionString: string, options: CreateDatabaseOptions = {}): Database {
  const pool = new pg.Pool({ connectionString, max: 10 });
  // Without a listener, an error on an idle connection is an unhandled 'error' event and
  // takes the whole process down. The pool replaces the broken connection by itself.
  pool.on(
    "error",
    options.onIdleError ?? ((error) => console.error("[postgres] idle connection error:", error.message)),
  );
  return new Kysely<DB>({ dialect: new PostgresDialect({ pool }) });
}

/** True when the database answers a trivial query. Used by the readiness check. */
export async function pingDatabase(db: Database): Promise<boolean> {
  try {
    await sql`select 1`.execute(db);
    return true;
  } catch {
    return false;
  }
}
