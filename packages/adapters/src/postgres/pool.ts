import pg from "pg";

// The line to the database. Each wait has an end. Without one, a single question that is stuck holds its connection, ten of them hold
// the whole site, and nobody hears why.

/** A page: whoever waits longer has gone. A job at night may count for a while. */
export const LONGEST_MS = { page: 15_000, job: 300_000 } as const;
/** For a free connection, or a new one. */
const CONNECT_MS = 5_000;
/** A transaction in which nothing happens any more: its program is stuck, and everybody waits for its rows. */
const IDLE_MS = 60_000;

export interface PoolOptions {
  readonly url: string;
  /** Open at the same time. */
  readonly connections: number;
  /** For one question, with the time that it waits for rows of somebody else. */
  readonly longestMs?: number;
  readonly types?: pg.CustomTypesConfig;
  /** An idle connection broke. The pool replaces it by itself. */
  readonly onIdleError: (error: Error) => void;
}

export function openPool({ url, connections, longestMs, types, onIdleError }: PoolOptions): pg.Pool {
  const pool = new pg.Pool({
    connectionString: url,
    max: connections,
    connectionTimeoutMillis: CONNECT_MS,
    statement_timeout: longestMs ?? LONGEST_MS.job,
    idle_in_transaction_session_timeout: IDLE_MS,
    keepAlive: true,
    keepAliveInitialDelayMillis: 10_000,
    ...(types ? { types } : {}),
  });
  // Without a listener, an error on a connection is an unhandled 'error' event and takes the whole process down. The pool listens to
  // those that are idle, and nobody to one that is at work. There the next question fails, and that is all that has to happen.
  pool.on("error", onIdleError);
  pool.on("connect", (client) => client.on("error", () => undefined));
  return pool;
}

const NOBODY_THERE = new Set([
  "ECONNREFUSED",
  "ECONNRESET",
  "ENOTFOUND",
  "EAI_AGAIN",
  "ETIMEDOUT",
  "EPIPE",
  "EHOSTUNREACH",
  "ENETUNREACH",
]);
/** Class 08: the connection. 57P01 to 57P05: it shuts down, starts, or closed this session. 53300: too many at once. */
const NOT_NOW = /^(08...|57P0[1-5]|53300)$/;
const LINE_IS_CUT =
  /timeout exceeded when trying to connect|connection terminated|connection error and is not queryable|client was closed/i;

/** A policy says that this row is not theirs (row-level security). */
export const isNotTheirs = (error: unknown): boolean =>
  error instanceof Error && "code" in error && error.code === "42501";

/** The database is not there at the moment: it starts again, it is too full, or the line to it is cut. No mistake of ours. */
export function isDatabaseAway(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const code = "code" in error && typeof error.code === "string" ? error.code : "";
  return (
    NOBODY_THERE.has(code) ||
    NOT_NOW.test(code) ||
    LINE_IS_CUT.test(error.message) ||
    isDatabaseAway(error.cause)
  );
}
