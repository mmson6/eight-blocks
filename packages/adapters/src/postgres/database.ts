import { Kysely, PostgresDialect, sql } from "kysely";
import pg from "pg";
import { countQuery } from "../trace";
import { oneList } from "./long-lists";
import { openPool } from "./pool";
import type { DB } from "./schema";

export type Database = Kysely<DB>;

export interface CreateDatabaseOptions {
  /** Called when an idle pooled connection breaks (server restart, network drop). */
  readonly onIdleError?: (error: Error) => void;
  /** Open at the same time. */
  readonly connections?: number;
  /** The longest that one question may take (`LONGEST_MS`). */
  readonly longestMs?: number;
}

const { builtins } = pg.types;

/**
 * How a column arrives in the code. A day stays the text "2027-04-15" (`PlainDate`), because a moment at
 * midnight would become another day in another time zone. Counts and weights are numbers: none of ours
 * comes near the point where a number gets inexact.
 */
const columnTypes: pg.CustomTypesConfig = {
  getTypeParser(id: number, format?: "text" | "binary") {
    if (format !== "binary") {
      if (id === builtins.DATE) return (text: string) => text;
      if (id === builtins.INT8 || id === builtins.NUMERIC) return Number;
    }
    return pg.types.getTypeParser(id, format as "text");
  },
} as pg.CustomTypesConfig;

export function createDatabase(connectionString: string, options: CreateDatabaseOptions = {}): Database {
  const pool = openPool({
    url: connectionString,
    connections: options.connections ?? 10,
    types: columnTypes,
    onIdleError:
      options.onIdleError ?? ((error) => console.error("[postgres] idle connection error:", error.message)),
    ...(options.longestMs ? { longestMs: options.longestMs } : {}),
  });
  return new Kysely<DB>({ dialect: new PostgresDialect({ pool }), plugins: [oneList], log: countQuery });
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
