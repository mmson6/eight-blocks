import { FakeClock, InMemoryFeePlans, seedLaunchFeePlans } from "@hereabouts/testing";
import { afterEach, describe, expect, it } from "vitest";
import { buildApp } from "../src/app";
import { loadConfig } from "../src/config";
import { type Adapters, buildContainer } from "../src/container";

// The whole HTTP app, in-process, with fakes behind every port. No network, no database.

const ROASTERY = "7b0c2f52-6d0f-4d0b-9c58-3d3f6c1f0a11";
const FRIEND = "0d9a4f1e-58c1-4c0e-8a35-6a1d2e3f4b5c";

let open: Array<{ close(): Promise<unknown> }> = [];
afterEach(async () => {
  await Promise.all(open.map((a) => a.close()));
  open = [];
});

interface Setup {
  databaseUp?: boolean;
  env?: string;
  feePlans?: InMemoryFeePlans;
  checkDatabase?: () => Promise<boolean>;
  log?: { write(line: string): void };
}

async function setup(options: Setup = {}) {
  const feePlans = options.feePlans ?? seedLaunchFeePlans();
  const clock = new FakeClock("2026-12-01T12:00:00Z");
  let closed = false;

  const adapters: Adapters = {
    clock,
    feePlans,
    checkDatabase: options.checkDatabase ?? (async () => options.databaseUp ?? true),
    close: async () => {
      closed = true;
    },
  };
  const config = loadConfig({ NODE_ENV: options.env ?? "test", DATABASE_URL: "postgres://not-used" });
  const app = await buildApp({
    container: buildContainer(config, adapters),
    adapters,
    ...(options.log && { logger: { level: "info", stream: options.log } }),
  });
  open.push(app);

  return { app, feePlans, clock, wasClosed: () => closed };
}

const quoteUrl = (params: Record<string, string>) =>
  `/v1/dev/commission-quote?${new URLSearchParams(params).toString()}`;

describe("health", () => {
  it("GET /healthz says the process is alive", async () => {
    const { app } = await setup();
    const res = await app.inject({ method: "GET", url: "/healthz" });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ status: "ok" });
  });

  it("GET /readyz is 200 when the database answers", async () => {
    const { app } = await setup({ databaseUp: true });
    const res = await app.inject({ method: "GET", url: "/readyz" });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ status: "ok", database: "ok" });
  });

  it("GET /readyz is 503 when the database is down, while /healthz stays 200", async () => {
    const { app } = await setup({ databaseUp: false });

    const ready = await app.inject({ method: "GET", url: "/readyz" });
    expect(ready.statusCode).toBe(503);
    expect(ready.json()).toEqual({ status: "unavailable", database: "down" });

    const health = await app.inject({ method: "GET", url: "/healthz" });
    expect(health.statusCode).toBe(200);
  });
});

describe("GET /v1/dev/commission-quote", () => {
  it("quotes 25% = $5.50 on a $22 platform-acquired first order under the standard plan", async () => {
    const { app } = await setup();
    const res = await app.inject({
      method: "GET",
      url: quoteUrl({
        roasteryId: ROASTERY,
        acquisition: "platform",
        orderSeq: "first",
        itemSubtotalCents: "2200",
      }),
    });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({
      planCode: "standard",
      acquisition: "platform",
      orderSeq: "first",
      rateBps: 2500,
      at: "2026-12-01T12:00:00.000Z",
      itemSubtotalCents: 2200,
      commissionCents: 550,
    });
  });

  it("quotes 0 for the roastery's own customer", async () => {
    const { app } = await setup();
    const res = await app.inject({
      method: "GET",
      url: quoteUrl({
        roasteryId: ROASTERY,
        acquisition: "roastery",
        orderSeq: "repeat",
        itemSubtotalCents: "2200",
      }),
    });

    expect(res.json()).toMatchObject({ rateBps: 0, commissionCents: 0 });
  });

  it("quotes 0 for a roastery assigned to the friend_trial plan", async () => {
    const { app, feePlans } = await setup();
    feePlans.assign(FRIEND, "friend_trial", "2026-11-01T00:00:00Z");

    const res = await app.inject({
      method: "GET",
      url: quoteUrl({
        roasteryId: FRIEND,
        acquisition: "platform",
        orderSeq: "first",
        itemSubtotalCents: "2200",
      }),
    });

    expect(res.json()).toMatchObject({ planCode: "friend_trial", rateBps: 0, commissionCents: 0 });
  });

  it("returns only the rate when no amount is given", async () => {
    const { app } = await setup();
    const res = await app.inject({
      method: "GET",
      url: quoteUrl({ roasteryId: ROASTERY, acquisition: "platform", orderSeq: "repeat" }),
    });

    expect(res.json()).toMatchObject({ rateBps: 1000, itemSubtotalCents: null, commissionCents: null });
  });

  it("answers for the date passed in `at`", async () => {
    const { app, feePlans } = await setup();
    feePlans.assign(ROASTERY, "partner", "2026-06-01T00:00:00Z", "2026-09-01T00:00:00Z");

    const res = await app.inject({
      method: "GET",
      url: quoteUrl({
        roasteryId: ROASTERY,
        acquisition: "platform",
        orderSeq: "first",
        at: "2026-07-04T00:00:00Z",
      }),
    });

    expect(res.json()).toMatchObject({ planCode: "partner", rateBps: 2000, at: "2026-07-04T00:00:00.000Z" });
  });

  it.each([
    ["a roasteryId that is not a uuid", { roasteryId: "abc", acquisition: "platform", orderSeq: "first" }],
    ["a missing acquisition", { roasteryId: ROASTERY, orderSeq: "first" }],
    ["an unknown orderSeq", { roasteryId: ROASTERY, acquisition: "platform", orderSeq: "third" }],
    [
      "a fractional amount",
      { roasteryId: ROASTERY, acquisition: "platform", orderSeq: "first", itemSubtotalCents: "21.99" },
    ],
    [
      "a negative amount",
      { roasteryId: ROASTERY, acquisition: "platform", orderSeq: "first", itemSubtotalCents: "-1" },
    ],
    [
      "a date that is not ISO 8601",
      { roasteryId: ROASTERY, acquisition: "platform", orderSeq: "first", at: "yesterday" },
    ],
  ])("rejects %s with 400", async (_label, params) => {
    const { app } = await setup();
    const res = await app.inject({ method: "GET", url: quoteUrl(params as Record<string, string>) });

    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe("invalid_request");
    expect(typeof res.json().error.message).toBe("string");
  });

  it("answers 500 without leaking detail when fee plans are misconfigured", async () => {
    const { app } = await setup({ feePlans: new InMemoryFeePlans() }); // no plans at all
    const res = await app.inject({
      method: "GET",
      url: quoteUrl({ roasteryId: ROASTERY, acquisition: "platform", orderSeq: "first" }),
    });

    expect(res.statusCode).toBe(500);
    expect(res.json()).toEqual({ error: { code: "pricing_config", message: "Fee plans are misconfigured" } });
  });

  it("is not mounted in production", async () => {
    const { app } = await setup({ env: "production" });
    const res = await app.inject({
      method: "GET",
      url: quoteUrl({ roasteryId: ROASTERY, acquisition: "platform", orderSeq: "first" }),
    });

    expect(res.statusCode).toBe(404);
  });
});

describe("app shell", () => {
  it("answers unknown routes with the standard error shape", async () => {
    const { app } = await setup();
    const res = await app.inject({ method: "GET", url: "/nope" });

    expect(res.statusCode).toBe(404);
    expect(res.json()).toEqual({ error: { code: "not_found", message: "No such route" } });
  });

  it.each([
    ["an address that is no address", "GET", "/%zz", 400],
    ["a body that is no JSON", "POST", "/echo", 400],
    ["a body of a kind we do not read", "PUT", "/echo", 415],
  ] as const)("speaks our own codes for %s", async (_, method, url, status) => {
    const { app } = await setup();
    app.route({ method: ["POST", "PUT"], url: "/echo", handler: () => ({}) });
    const type = method === "PUT" ? "application/x-unknown" : "application/json";
    const res = await app.inject({ method, url, headers: { "content-type": type }, payload: "{" });

    expect([res.statusCode, res.json()]).toEqual([
      status,
      { error: { code: "invalid_request", message: expect.any(String) } },
    ]);
  });

  it("serves an OpenAPI document that lists the routes", async () => {
    const { app } = await setup();
    const res = await app.inject({ method: "GET", url: "/openapi.json" });
    const doc = res.json();

    expect(doc.openapi).toMatch(/^3\./);
    expect(Object.keys(doc.paths)).toEqual(
      expect.arrayContaining(["/healthz", "/readyz", "/v1/dev/commission-quote"]),
    );
    const params = doc.paths["/v1/dev/commission-quote"].get.parameters.map((p: { name: string }) => p.name);
    expect(params).toEqual(expect.arrayContaining(["roasteryId", "acquisition", "orderSeq"]));
  });

  it("releases adapter resources when the server closes", async () => {
    const { app, wasClosed } = await setup();
    expect(wasClosed()).toBe(false);
    await app.close();
    expect(wasClosed()).toBe(true);
  });
});

// The privacy page (11.10) says what we keep. A log is kept too, and links in our emails open things.
describe("the log", () => {
  it("holds the pattern of an address, and neither the person nor the key in a link", async () => {
    const lines: string[] = [];
    const { app } = await setup({ log: { write: (line) => void lines.push(line) } });

    await app.inject({
      method: "GET",
      url: "/healthz?email=dana%40example.com",
      remoteAddress: "203.0.113.9",
      headers: { cookie: "session=s3cret-cookie", authorization: "Bearer s3cret-token" },
    });
    await app.inject({ method: "GET", url: "/v1/shop/stop/s3cret-link", remoteAddress: "203.0.113.9" });
    const broken = await app.inject({
      method: "GET",
      url: "/v1/shop/stop/s3cret%zz",
      remoteAddress: "203.0.113.9",
    });
    expect(broken.body).not.toContain("s3cret");

    const log = lines.join("");
    expect(log).toContain('"route":"/healthz"');
    expect(log).toContain('"statusCode":200');
    for (const secret of ["dana", "203.0.113.9", "s3cret"]) expect(log).not.toContain(secret);
  });

  it("drops the values a database puts into its errors", async () => {
    const lines: string[] = [];
    const { app } = await setup({
      log: { write: (line) => void lines.push(line) },
      checkDatabase: async () => {
        throw Object.assign(new Error("duplicate key value violates unique constraint"), {
          code: "23505",
          detail: "Key (email)=(dana@example.com) already exists.",
        });
      },
    });

    const res = await app.inject({ method: "GET", url: "/readyz" });

    expect(res.statusCode).toBe(500);
    const log = lines.join("");
    expect(log).toContain("23505");
    expect(log).not.toContain("dana@example.com");
  });
});

describe("loadConfig", () => {
  it("stops start-up with a readable message when DATABASE_URL is missing", () => {
    expect(() => loadConfig({})).toThrow(/DATABASE_URL/);
  });

  it("turns dev routes off in production", () => {
    expect(loadConfig({ NODE_ENV: "production", DATABASE_URL: "postgres://x" }).exposeDevRoutes).toBe(false);
    expect(loadConfig({ NODE_ENV: "development", DATABASE_URL: "postgres://x" }).exposeDevRoutes).toBe(true);
  });
});
