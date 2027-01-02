import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { buildServer } from "@eightblocks/api/server";
import { makeWorker, wire } from "@eightblocks/backend";
import { DESIGN_DAY, fakeOutside, SAMPLE_CITY, World } from "@eightblocks/backend/testing";
import {
  createFilledDatabase,
  createMigratedDatabase,
  ensureApiLogin,
  FakeClock,
  MIGRATIONS_DIR,
} from "@eightblocks/testing";
import { testUtils } from "better-auth/plugins";
import { sql } from "kysely";
import { GivenSources } from "./given-sources";

/** Everything the filled database depends on. If one of these files changes, it is filled again. */
function keyOfTheCity(): string {
  const samples = path.resolve(import.meta.dirname, "../../../packages/backend/src/testing");
  const files = [
    ...readdirSync(MIGRATIONS_DIR).map((f) => path.join(MIGRATIONS_DIR, f)),
    ...readdirSync(samples).map((f) => path.join(samples, f)),
  ].sort();
  const hash = createHash("sha256");
  for (const f of files) hash.update(readFileSync(f));
  return hash.digest("hex");
}

/** Every id comes after the one before. So a list that only has its ids for an order is the same twice. */
async function idsInOrder(db: World["db"]): Promise<void> {
  await sql`
    create sequence ids_in_order;
    create function next_id() returns uuid language sql volatile security definer set search_path = public, pg_temp
      as $$ select ('00000000-0000-4000-8000-' || lpad(to_hex(nextval('ids_in_order')), 12, '0'))::uuid $$;
    do $$ declare c record; begin
      for c in select table_name, column_name from information_schema.columns
               where table_schema = 'public' and column_default = 'gen_random_uuid()' loop
        execute format('alter table %I alter column %I set default next_id()', c.table_name, c.column_name);
      end loop;
    end $$`.execute(db);
}

export interface StageOptions {
  /** A login that may create databases. */
  readonly adminUrl: string;
  /** Where the website is. Links in emails lead there, and only it may call us from a page. */
  readonly webUrl: string;
  /** Other settings than usual. */
  readonly env?: NodeJS.ProcessEnv;
  /** What a new installation has: the migrations and nothing else. No shop, no person, no open city. */
  readonly empty?: boolean;
  /** Gets every line of the log. Without it only what went wrong is kept, in `problems`. */
  readonly log?: (line: string) => void;
  /** Something that stands between our programs and the database, for a test that cuts the line. Gets its address, gives back another. */
  readonly between?: (databaseUrl: string) => string;
}

/** One world of its own: a database with the three sample shops, a server, and fakes that remember everything. */
export async function openStage({ adminUrl, webUrl, env, log, empty, between }: StageOptions) {
  // What a test has seen is compared with another run then (scripts/said.mjs), and that one would throw other ids.
  const isCompared = process.env.SAID !== undefined;
  const fill = async (url: string) => {
    const world = new World(url, new FakeClock(DESIGN_DAY));
    try {
      if (isCompared) await idsInOrder(world.db);
      await world.city(SAMPLE_CITY);
    } finally {
      await world.close();
    }
  };
  const database = empty
    ? await createMigratedDatabase(adminUrl)
    : await createFilledDatabase(adminUrl, `${keyOfTheCity()} ${isCompared}`, fill);
  const apiUrl = await ensureApiLogin(adminUrl, database.url);
  const outside = fakeOutside({
    databaseUrl: between ? between(apiUrl) : apiUrl,
    env: { WEB_URL: webUrl, FILES_URL: `${webUrl}/files`, ...env },
    signInPlugins: [testUtils()],
  });
  const { app, close } = wire(outside);
  const problems: string[] = [];
  const server = await buildServer({
    app,
    close,
    // An answer of "something went wrong" is never what a test wanted.
    logger: log
      ? { level: "info", stream: { write: log } }
      : { level: "error", stream: { write: (line) => void problems.push(line) } },
  });
  await server.ready();
  const world = new World(database.url, outside.clock);
  const worker = makeWorker(app, {
    error: (what, error) => {
      // The database says which row it was.
      const detail = error instanceof Error && "detail" in error ? ` ${error.detail}` : "";
      problems.push(`${what}: ${error instanceof Error ? error.stack : String(error)}${detail}`);
    },
  });

  // The payment company tells us over HTTP, like the real one.
  const webhook = async (url: string, news: unknown) => {
    const answer = await server.inject({
      method: "POST",
      url,
      headers: {
        "stripe-signature": "fake",
        "x-hmac-signature": "fake",
        "content-type": "application/json",
      },
      payload: JSON.stringify(news),
    });
    if (answer.statusCode !== 200) problems.push(`${url}: ${answer.body}`);
  };
  const onTheWay = new Set<Promise<void>>();
  const tellUs = (news: unknown): Promise<void> => {
    const arrives = webhook("/v1/shop/webhooks/stripe", news).finally(() => onTheWay.delete(arrives));
    onTheWay.add(arrives);
    return arrives;
  };
  outside.payments.onNews = tellUs;
  outside.payouts.onNews = tellUs;

  let turn: Promise<void> = Promise.resolve();
  /**
   * Runs the jobs that are due and sends what waits, until nothing is left and no news are on their way to us. One round after
   * the other.
   */
  const settle = (first?: () => void): Promise<void> => {
    const sendAll = async () => {
      for (let round = 0; round < 50; round++) {
        const sent = (await worker.sendWhatWaits()) + (await outside.payouts.tell());
        const arriving = [...onTheWay];
        await Promise.all(arriving);
        if (sent + arriving.length === 0) break;
      }
    };
    turn = turn.then(async () => {
      first?.();
      // A clock that jumps by an hour jumps over everything that would have been sent in it. Our own watch does not have to see that.
      if (first) await sendAll();
      await worker.runJobs();
      await sendAll();
    });
    return turn;
  };

  const given = new GivenSources({ app, outside, world, settle, webhook, problems });
  return {
    app,
    server,
    world,
    outside,
    given,
    problems,
    settle,
    /** Nothing that began before is still going on. */
    atRest: (): Promise<void> => turn,
    async close() {
      await turn.catch(() => undefined);
      await world.close();
      await server.close();
      await database.drop();
    },
  };
}
export type Stage = Awaited<ReturnType<typeof openStage>>;
