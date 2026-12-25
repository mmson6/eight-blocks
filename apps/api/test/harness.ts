import { type App, makeWorker, type Wired, wire } from "@hereabouts/backend";
import { type FakeOutside, fakeOutside, type PersonInWorld, World } from "@hereabouts/backend/testing";
import { type AnswerOf, type EndpointSpec, type InputOf, pathOf } from "@hereabouts/contracts";
import { createMigratedDatabase, ensureApiLogin } from "@hereabouts/testing";
import { testUtils } from "better-auth/plugins";
import { buildServer, type Server } from "../src/server";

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
  private keys = 0;
  private readonly id = Math.random().toString(36).slice(2);

  constructor(
    private readonly server: Server,
    private readonly app: App,
  ) {}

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
      ...(spec.once ? { headers: { "idempotency-key": key ?? `${this.id}-${++this.keys}` } } : {}),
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
