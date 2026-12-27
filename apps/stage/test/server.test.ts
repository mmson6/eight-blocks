import { cancelOrder, type EndpointSpec, openReceipt, pathOf, saveAddress } from "@eightblocks/contracts";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { adminUrl, type StageForTest, startStage } from "./harness";

// What holds for every call, whatever it does: the shape of a no, where a request may come from, and what the log keeps.

const PALMER = {
  id: null,
  recipient: "Dana Kimsecret",
  street: "2718 W Palmer St",
  unit: "Apt 2",
  city: "Chicago",
  region: "IL",
  postalCode: "60647",
  isDefault: true,
};

describe.skipIf(!adminUrl)("the server", () => {
  let stage: StageForTest;
  const lines: string[] = [];
  beforeAll(async () => {
    stage = await startStage({}, (line) => void lines.push(line));
  });
  afterAll(async () => {
    await stage.close();
  });
  const get = async (url: string) => {
    const answer = await stage.server.inject({ method: "GET", url });
    return [answer.statusCode, answer.json() as unknown];
  };

  it("says how it is", async () => {
    expect(await get("/healthz")).toEqual([200, { status: "ok" }]);
    expect(await get("/readyz")).toEqual([200, { status: "ok", database: "ok" }]);
    // The worker of this stage has not run yet, and somebody outside has to hear that.
    expect(await get("/workerz")).toEqual([503, { status: "silent" }]);
    await stage.settle();
    expect(await get("/workerz")).toEqual([200, { status: "ok" }]);
  });

  it.each([
    ["an address that is none", "GET", "/%zz", undefined, 400, "invalid_request"],
    ["an address that leads nowhere", "GET", "/v1/nothing-here", undefined, 404, "not_found"],
    ["a body that is no JSON", "POST", "/v1/shop/checkouts", "application/json", 400, "invalid_request"],
    [
      "a body of a kind that we do not read",
      "POST",
      "/v1/shop/checkouts",
      "text/x-odd",
      415,
      "invalid_request",
    ],
  ] as const)("answers in our own shape to %s", async (_, method, url, type, status, code) => {
    const answer = await stage.server.inject({
      method,
      url,
      ...(type ? { headers: { "content-type": type }, payload: "{" } : {}),
    });
    expect([answer.statusCode, answer.json()]).toEqual([
      status,
      { error: { code, message: expect.any(String) as string } },
    ]);
  });

  it("names the field that is wrong, and what is missing for a call that must count once", async () => {
    const { browser, email } = await stage.customer();
    const wrong = await browser.ask(saveAddress, { body: { ...PALMER, postalCode: "ABC" } });
    expect([wrong.status, wrong.code, wrong.details]).toEqual([
      400,
      "invalid_request",
      { fields: ["postalCode"] },
    ]);
    // A payment, a refund, a report: pressed twice, it happens once. So such a call has to bring its key.
    const { number } = await stage.given.order({
      email,
      lines: [{ coffee: "blue-door/ethiopia-guji-hambela" }],
    });
    const answer = await browser.raw({
      method: cancelOrder.method,
      url: pathOf(cancelOrder, { params: { number } }),
      body: {},
    });
    expect([answer.statusCode, answer.json()]).toMatchObject([
      400,
      { error: { code: "invalid_request", details: { field: "idempotency-key" } } },
    ]);
  });

  it("a page of somebody else cannot press our buttons", async () => {
    const { browser } = await stage.customer();
    const press = (origin: string) =>
      browser.raw({
        method: "PUT",
        url: "/v1/shop/me/name",
        body: { name: "Not Dana" },
        headers: { origin },
      });
    const refused = await press("https://evil.example");
    expect([refused.statusCode, refused.json()]).toMatchObject([403, { error: { code: "not_yours" } }]);
    expect((await press("http://localhost:3000")).statusCode).toBeLessThan(300);
  });

  it("the document names every call", async () => {
    const [, doc] = (await get("/openapi.json")) as [
      number,
      { paths: Record<string, Record<string, unknown>> },
    ];
    const named = Object.values(doc.paths).flatMap((p) =>
      Object.values(p).map((o) => (o as { operationId?: string }).operationId),
    );
    const { opened } = stage.server as unknown as { opened: EndpointSpec[] };
    expect(named).toEqual(expect.arrayContaining(opened.map((c) => c.id)));
  });

  it("the log keeps which call and how it went, and nobody's name, address or key", async () => {
    lines.length = 0;
    const { browser, email } = await stage.customer("Dana Kimsecret");
    const from = { "x-visitor-address": "203.0.113.9", authorization: "Bearer s3cret-token" };
    browser.with(from);
    await browser.call(saveAddress, { body: PALMER });
    expect((await browser.ask(openReceipt, { params: { token: "s3cret-link-in-an-email" } })).status).toBe(
      404,
    );
    await browser.raw({ method: "GET", url: "/v1/shop/stop/s3cret%zz" });
    await browser.raw({ method: "GET", url: `/v1/shop/search?q=${encodeURIComponent(email)}` });
    // The database puts the values into its errors: "Key (email)=(dana@…) already exists".
    stage.server.log.error({
      err: Object.assign(new Error("duplicate key value violates unique constraint"), {
        code: "23505",
        detail: `Key (email)=(${email}) already exists.`,
      }),
    });

    const log = lines.join("");
    expect(log).toContain('"route":"/v1/shop/me/addresses"');
    expect(log).toContain('"route":"/v1/shop/receipts/:token"');
    expect(log).toContain('"statusCode":200');
    expect(log).toContain("23505");
    for (const secret of [
      email,
      "Kimsecret",
      "Palmer",
      "203.0.113.9",
      "s3cret",
      ...browser.cookies.values(),
    ]) {
      expect(log).not.toContain(secret);
    }
  });
});
