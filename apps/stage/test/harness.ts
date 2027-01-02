import { appendFileSync } from "node:fs";
import { buildServer, type Server } from "@eightblocks/api/server";
import { type App, makeWorker, type Wired, wire } from "@eightblocks/backend";
import { type FakeOutside, fakeOutside, type PersonInWorld, World } from "@eightblocks/backend/testing";
import { type AnswerOf, type EndpointSpec, type InputOf, pathOf } from "@eightblocks/contracts";
import { createMigratedDatabase, ensureApiLogin, isPage } from "@eightblocks/testing";
import { testUtils } from "better-auth/plugins";
import { sql } from "kysely";
import { expect } from "vitest";
import { openStage } from "../src/stage";
import { toldIn, writeDown } from "../src/told";

export const adminUrl = process.env.DATABASE_URL;

interface TestContext {
  readonly test: {
    getCookies(o: { userId: string }): Promise<readonly { name: string; value: string }[]>;
  };
}

/** The whole backend in this process: real database, real server, fakes for everything outside. */
export async function startBackend() {
  if (!adminUrl) throw new Error("These tests need DATABASE_URL");
  const temp = await createMigratedDatabase(adminUrl);
  const outside = fakeOutside({
    databaseUrl: await ensureApiLogin(adminUrl, temp.url),
    signInPlugins: [testUtils()],
  });
  const { app, close }: Wired = wire(outside);
  const server = await buildServer({ app, close });
  await server.ready();
  const world = new World(temp.url, outside.clock);
  const errors: unknown[] = [];
  const worker = makeWorker(app, { error: (what, error) => errors.push([what, error]) });

  // Stripe's messages arrive over HTTP, like the real ones.
  outside.payments.onNews = async (news) => {
    await server.inject({
      method: "POST",
      url: "/v1/shop/webhooks/stripe",
      headers: { "stripe-signature": "fake", "content-type": "application/json" },
      payload: JSON.stringify(news),
    });
  };

  return {
    app,
    server,
    world,
    outside: outside as FakeOutside,
    errors,
    browser: () => new Browser(server, app),
    /** Runs due jobs and sends what waits, until nothing is left to do. */
    async settle() {
      await worker.runJobs();
      while ((await worker.sendWhatWaits()) > 0);
      if (errors.length > 0) throw new Error(`The worker failed: ${String(errors.flat().join(" "))}`);
    },
    async stop() {
      await world.close();
      await server.close();
      await temp.drop();
    },
  };
}
export type Backend = Awaited<ReturnType<typeof startBackend>>;

/** STAGE_NOTES=/tmp/notes.jsonl: a file for every line that "What happened" got in these tests, to see which ones no test has made yet. */
const NOTES = process.env.STAGE_NOTES;
async function keepNotes(db: World["db"], file: string): Promise<void> {
  const { rows } = await sql<{ message: string; kind: string; title: string; body: string }>`
    select distinct message, kind, title, body from shop_note`.execute(db);
  for (const row of rows) appendFileSync(file, `${JSON.stringify(row)}\n`);
}

/** Pages that only the app has: a bag on the shelf, and "Buy again". `apps/mobile/src/links.test.ts` opens them. */
const IN_THE_APP = /^\/shelf\/(again\/[\w-]+\/[\w-]+|[\w:-]+)$/;

/** What nobody should read in a letter or a notice: a word of a program, a hole where something belongs, or one of something that is called many. */
const NONSENSE =
  /undefined|\bnull\b|NaN|Invalid Date|\[object|“”|\(\s*\)|, ,|\w [.,?!](?!\d)|[\w!?]\.\.(?!\.)|[!?]\.(?=\s|$)|\b([Oo]ne|1) (bags|boxes|coffees|customers|days|hours|months|orders|people|points|weeks)\b|\b(0|[Zz]ero) (bags|boxes|customers|days|orders|people)\b/;

/** How many worlds of this file are over. Each file has a process of its own. */
let closed = 0;
/** The city of the designs with everything in it, and what a test can say about how it came to be (`stage.given`). */
export async function startStage(
  env: NodeJS.ProcessEnv = {},
  log?: (line: string) => void,
  between?: (databaseUrl: string) => string,
) {
  if (!adminUrl) throw new Error("These tests need DATABASE_URL");
  const stage = await openStage({
    adminUrl,
    webUrl: "http://localhost:3000",
    env,
    ...(log ? { log } : {}),
    ...(between ? { between } : {}),
  });
  const browser = () => new Browser(stage.server, stage.app);
  let count = 0;
  return {
    ...stage,
    browser,
    /** Every email that these tests have sent leads to pages that exist and says no nonsense, and so does every notice on a phone. */
    async close(): Promise<void> {
      if (NOTES) await keepNotes(stage.world.db, NOTES);
      await stage.close();
      writeDown(expect.getState().testPath?.split("/apps/stage/")[1] ?? "", ++closed, toldIn(stage.outside));
      const lost = stage.outside.notices.shown.filter((n) => !isPage(n.opens) && !IN_THE_APP.test(n.opens));
      if (lost.length > 0)
        throw new Error(`These notices lead nowhere: ${lost.map((n) => n.opens).join(", ")}`);
      const ours = /href="http:\/\/localhost:3000(\/[^"]*)"/g;
      const wrong = stage.outside.mailbox.sent.flatMap((mail) =>
        [...mail.html.matchAll(ours)].flatMap(([, to = ""]) =>
          to.startsWith("/v1/") || isPage(to) ? [] : [`${mail.subject}: ${to}`],
        ),
      );
      if (wrong.length > 0) throw new Error(`These links in emails lead nowhere:\n${wrong.join("\n")}`);
      const read = [
        ...stage.outside.mailbox.sent.map((mail) => `${mail.subject} | ${mail.text}`),
        ...stage.outside.notices.shown.map((n) => `${n.title} | ${n.body}`),
      ].map((text) => text.replaceAll(/https?:\/\/\S+/g, ""));
      const odd = read.flatMap((text) => {
        const at = NONSENSE.exec(text)?.index;
        return at === undefined ? [] : [text.slice(Math.max(0, at - 80), at + 60)];
      });
      if (odd.length > 0)
        throw new Error(`Nobody should read this:\n${[...new Set(odd)].slice(0, 20).join("\n")}`);
    },
    /** Somebody new, signed in. */
    async customer(name = "Dana Kim"): Promise<{ email: string; browser: Browser }> {
      const email = `customer${++count}@example.com`;
      const { person } = await stage.given.signedIn({ email, name });
      return { email, browser: await browser().signIn(person) };
    },
    /** Somebody of a team in the designs, at work. */
    async team(who: "ana" | "mia" | "jamie" | "theo"): Promise<Browser> {
      const email = who === "theo" ? "theo@cedarandsons.example" : `${who}@bluedoorroasters.example`;
      const { person } = await stage.given.signedIn({ email });
      return browser().signIn(person);
    },
    /** One of us, with a passkey shown. */
    async us(who: "mike" | "jamie" = "mike"): Promise<Browser> {
      const { person } = await stage.given.signedIn({ email: `${who}@eightblocks.example` });
      const b = await browser().signIn(person);
      await stage.world.showedPasskey(person.id);
      return b;
    },
    /** Which emails somebody got, the first one first. */
    mailsTo: async (to: string) => (await stage.given.mails({ to })).map((m) => m.template ?? "").reverse(),
    /** Every table of ours, row by row as text. Returns the tables that still know one of these words. */
    async whoKnows(...words: string[]): Promise<string[]> {
      const { rows } = await sql<{ name: string }>`
        select c.relname as name from pg_class c join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public' and c.relkind in ('r', 'p') order by 1`.execute(stage.world.db);
      const found: string[] = [];
      for (const { name } of rows) {
        for (const word of words) {
          const hit = await sql<{ n: number }>`
            select count(*)::int as n from ${sql.table(name)} t where t::text ilike ${`%${word}%`}`.execute(
            stage.world.db,
          );
          if ((hit.rows[0]?.n ?? 0) > 0) found.push(`${name}: ${word}`);
        }
      }
      return found;
    },
    /** What stands in the database, for what no page says. */
    rows: async (query: ReturnType<typeof sql>) =>
      (await query.execute(stage.world.db)).rows as Record<string, unknown>[],
    /** What stands on each account for this payment, without zeros. */
    async books(number: string): Promise<Record<string, number>> {
      const rows = await stage.world.db
        .selectFrom("posting as p")
        .innerJoin("journal_entry as j", "j.id", "p.journal_entry_id")
        .innerJoin("account as a", "a.id", "p.account_id")
        .innerJoin("orders as o", "o.checkout_id", "j.checkout_id")
        .select((e) => ["a.code", e.fn.sum<number>("p.amount_cents").as("cents")])
        .where("o.number", "=", number)
        .groupBy("a.code")
        .execute();
      return Object.fromEntries(rows.map((r) => [r.code, Number(r.cents)]).filter(([, c]) => c !== 0));
    },
  };
}
export type StageForTest = Awaited<ReturnType<typeof startStage>>;

export class Answer<T> {
  constructor(
    readonly status: number,
    readonly body: T,
  ) {}
  get code(): string | undefined {
    return (this.body as { error?: { code?: string } } | null)?.error?.code;
  }
  get details(): Record<string, unknown> {
    return (this.body as { error?: { details?: Record<string, unknown> } } | null)?.error?.details ?? {};
  }
}

/** A browser without a screen: it keeps its cookies and sends them back. */
export class Browser {
  readonly cookies = new Map<string, string>();
  private always: Record<string, string> = {};
  private keys = 0;
  private readonly id = Math.random().toString(36).slice(2);

  constructor(
    private readonly server: Server,
    private readonly app: App,
  ) {}

  /** Sends these headers with everything. */
  with(headers: Record<string, string>): this {
    this.always = headers;
    return this;
  }

  /** Signed in at once. The tests about signing in go the long way. */
  async signIn(person: PersonInWorld): Promise<this> {
    const { auth } = this.app.signIn as unknown as { auth: { $context: Promise<TestContext> } };
    const { test } = await auth.$context;
    for (const c of await test.getCookies({ userId: person.id })) this.cookies.set(c.name, c.value);
    return this;
  }

  async raw(o: { method: string; url: string; body?: unknown; headers?: Record<string, string> }) {
    const response = await this.server.inject({
      method: o.method as "GET",
      url: o.url,
      headers: {
        ...(this.cookies.size > 0
          ? { cookie: [...this.cookies].map(([k, v]) => `${k}=${v}`).join("; ") }
          : {}),
        ...(o.body === undefined ? {} : { "content-type": "application/json" }),
        ...this.always,
        ...o.headers,
      },
      ...(o.body === undefined ? {} : { payload: JSON.stringify(o.body) }),
    });
    for (const c of response.cookies) {
      if (c.maxAge === 0 || c.value === "") this.cookies.delete(c.name);
      else this.cookies.set(c.name, encodeURIComponent(c.value));
    }
    return response;
  }

  /** A call of the library for signing in. Its answers look different from ours: the code stands on top. */
  async auth(path: string, body: unknown): Promise<{ readonly status: number; readonly code?: string }> {
    const response = await this.raw({
      method: "POST",
      url: `/v1/auth${path}`,
      body,
      headers: { origin: "http://localhost:3000" },
    });
    const { code } = (response.body ? response.json() : {}) as { code?: string };
    return { status: response.statusCode, ...(code ? { code } : {}) };
  }

  /** The body is a file. */
  send(url: string, bytes: Buffer, type: string) {
    return this.server.inject({
      method: "POST",
      url,
      headers: {
        cookie: [...this.cookies].map(([k, v]) => `${k}=${v}`).join("; "),
        "content-type": type,
      },
      payload: bytes,
    });
  }

  /** Asks and gives back whatever comes, also a no. */
  async ask<const E extends EndpointSpec>(
    spec: E,
    input: InputOf<E>,
    key?: string,
  ): Promise<Answer<AnswerOf<E>>> {
    const response = await this.raw({
      method: spec.method,
      url: pathOf(spec, input as object),
      ...("body" in (input as object) ? { body: (input as { body: unknown }).body } : {}),
      ...(spec.once || key ? { headers: { "idempotency-key": key ?? `${this.id}-${++this.keys}` } } : {}),
    });
    return new Answer(
      response.statusCode,
      response.body ? (response.json() as AnswerOf<E>) : (null as AnswerOf<E>),
    );
  }

  /** Asks and expects a yes. */
  async call<const E extends EndpointSpec>(spec: E, input: InputOf<E>, key?: string): Promise<AnswerOf<E>> {
    const answer = await this.ask(spec, input, key);
    if (answer.status >= 400) {
      throw new Error(`${spec.id} said no: ${answer.status} ${JSON.stringify(answer.body)}`);
    }
    return answer.body;
  }
}
