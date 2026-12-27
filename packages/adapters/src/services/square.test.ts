import type { StoreKeys } from "@eightblocks/core";
import { FakeClock } from "@eightblocks/core/testing";
import { afterEach, describe, expect, it, vi } from "vitest";
import { makeSquare, pulledFromSquare, type SquareOrder } from "./square";

const NOW = "2027-04-15T14:12:00Z";
const CHICAGO = "America/Chicago";
const settings = { appId: "sq-1", appSecret: "shh", isSandbox: false };
const square = () => makeSquare(settings, new FakeClock(NOW));

type Line = NonNullable<SquareOrder["line_items"]>[number];
const line = (name: string, amount: number, o: Partial<Line> = {}): Line => ({
  name,
  quantity: "1",
  item_type: "ITEM",
  total_money: { amount },
  total_tax_money: { amount: 0 },
  ...o,
});
const order = (o: Partial<SquareOrder> = {}): SquareOrder => ({
  id: "order-1",
  state: "COMPLETED",
  created_at: "2027-04-14T13:01:00Z",
  updated_at: "2027-04-14T13:03:00Z",
  closed_at: "2027-04-14T13:02:00Z",
  source: { name: "Point of Sale" },
  line_items: [line("Cortado", 450)],
  ...o,
});
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
function answers(by: (path: string, body: Record<string, unknown>) => Response) {
  const calls: { url: string; body: Record<string, unknown>; headers: Headers }[] = [];
  vi.stubGlobal("fetch", async (url: string, o: RequestInit) => {
    const body = o.body ? JSON.parse(String(o.body)) : {};
    calls.push({ url, body, headers: new Headers(o.headers) });
    return by(new URL(url).pathname, body);
  });
  return calls;
}
const TOKEN = {
  access_token: "a1",
  expires_at: "2027-05-15T14:12:00Z",
  merchant_id: "M1",
  refresh_token: "r1",
};

afterEach(() => vi.unstubAllGlobals());

describe("the yes of the owner", () => {
  it("asks for the orders and the name of the shop, and always for the sign-in", () => {
    const url = new URL(square().askUrl("s"));
    expect(url.origin + url.pathname).toBe("https://connect.squareup.com/oauth2/authorize");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      client_id: "sq-1",
      scope: "ORDERS_READ MERCHANT_PROFILE_READ",
      state: "s",
      session: "false",
    });
    const practice = makeSquare({ ...settings, isSandbox: true }, new FakeClock(NOW));
    expect(practice.askUrl("s")).toMatch(
      /^https:\/\/connect\.squareupsandbox\.com\/oauth2\/authorize\?(?!.*session)/,
    );
  });
  it("turns the code into keys, and finds out who it is", async () => {
    const calls = answers((path) =>
      path === "/oauth2/token"
        ? json(TOKEN)
        : json({
            locations: [
              { id: "L1", name: "Logan", business_name: "Blue Door Roasters", status: "ACTIVE" },
              { id: "L2", name: "Pilsen", business_name: "Blue Door Roasters", status: "ACTIVE" },
              { id: "L3", name: "Closed", status: "INACTIVE" },
            ],
          }),
    );
    expect(await square().opened({ code: "c", state: "s" })).toEqual({
      externalId: "M1",
      name: "Blue Door Roasters, 2 places",
      keys: {
        access: "a1",
        accessUntil: new Date("2027-05-15T14:12:00Z"),
        refresh: "r1",
        refreshUntil: null,
      },
    });
    expect(calls[0]?.body).toEqual({
      client_id: "sq-1",
      client_secret: "shh",
      grant_type: "authorization_code",
      code: "c",
    });
    expect(calls[1]?.headers.get("authorization")).toBe("Bearer a1");
  });
  it("asks nobody after a no", async () => {
    const calls = answers(() => json({}));
    expect(await square().opened({ error: "access_denied", state: "s" })).toBeNull();
    expect(calls).toHaveLength(0);
  });
  it("is worth nothing after five minutes, and a silent Square is no no", async () => {
    for (const status of [400, 401, 404]) {
      answers(() => json({ errors: [{ code: "UNAUTHORIZED" }] }, status));
      expect(await square().opened({ code: "old", state: "s" }), String(status)).toBeNull();
    }
    answers(() => json({}, 503));
    await expect(square().opened({ code: "c" })).rejects.toMatchObject({ name: "HelperSilent" });
  });
});

describe("keys", () => {
  const keys = (until: string): StoreKeys => ({
    access: "a1",
    accessUntil: new Date(until),
    refresh: "r1",
    refreshUntil: null,
  });
  it("are renewed each week, long before they run out", async () => {
    const calls = answers(() => json({ ...TOKEN, access_token: "a2" }));
    expect(await square().renewed("M1", keys("2027-05-14T14:12:00Z"))).toBeNull();
    expect(calls).toHaveLength(0);
    expect(await square().renewed("M1", keys("2027-05-07T14:12:00Z"))).toMatchObject({ access: "a2" });
    expect(calls[0]?.body).toMatchObject({ grant_type: "refresh_token", refresh_token: "r1" });
  });
  it("go back when somebody disconnects", async () => {
    const calls = answers(() => json({ success: true }));
    await square().close("M1", keys("2027-05-14T14:12:00Z"));
    expect(calls[0]).toMatchObject({
      url: "https://connect.squareup.com/oauth2/revoke",
      body: { client_id: "sq-1", access_token: "a1" },
    });
    expect(calls[0]?.headers.get("authorization")).toBe("Client shh");
  });
  it("that they do not take any more say that we are out", async () => {
    answers(() => json({ errors: [{ code: "ACCESS_TOKEN_REVOKED" }] }, 401));
    await expect(square().renewed("M1", keys("2027-04-16T14:12:00Z"))).rejects.toMatchObject({
      name: "SignedOut",
    });
    answers(() => json({ errors: [{ code: "INVALID_REQUEST" }] }, 400));
    await expect(square().renewed("M1", keys("2027-04-16T14:12:00Z"))).rejects.toMatchObject({
      name: "SignedOut",
    });
  });
  it("that did not open are changed at once, whatever stands on them", async () => {
    answers(() => json({ ...TOKEN, access_token: "a2" }));
    expect(await square().renewed("M1", keys("2027-05-14T14:12:00Z"), true)).toMatchObject({ access: "a2" });
  });
});

describe("one order of the register in our words", () => {
  it("counts without tax, on the day it was paid, and names sizes as their file does", () => {
    const o = order({
      closed_at: "2027-04-14T04:10:00Z",
      line_items: [
        line("Cortado", 475, { variation_name: "Regular", total_tax_money: { amount: 25 } }),
        line("Guji Hambela", 4400, { variation_name: "12 oz", quantity: "2" }),
        line("", 300, { item_type: "CUSTOM_AMOUNT" }),
        line("Gift card", 2500, { item_type: "GIFT_CARD" }),
      ],
    });
    expect(pulledFromSquare(o, CHICAGO)).toEqual([
      {
        id: "order-1",
        on: "2027-04-13",
        minutes: 23 * 60 + 10,
        place: "counter",
        isGone: false,
        email: null,
        person: null,
        mayWrite: false,
        mailed: false,
        freePostage: false,
        lines: [
          { name: "Cortado", grams: null, category: "", quantity: 1, cents: 450 },
          { name: "Guji Hambela, 12 oz", grams: 340, category: "", quantity: 2, cents: 4400 },
          { name: "Custom amount", grams: null, category: "", quantity: 1, cents: 300 },
        ],
      },
    ]);
  });
  it("what came back is an order of its own with a minus", () => {
    const { line_items: _, ...rest } = order({
      id: "order-2",
      returns: [{ return_line_items: [line("Guji Hambela", 2200, { variation_name: "12 oz" })] }],
    });
    expect(pulledFromSquare(rest, CHICAGO)).toMatchObject([
      { id: "order-2 refund", lines: [{ name: "Guji Hambela, 12 oz", quantity: -1, cents: -2200 }] },
    ]);
  });
  it("an exchange is both", () => {
    const o = order({ returns: [{ return_line_items: [line("Tote", 1500)] }] });
    expect(pulledFromSquare(o, CHICAGO).map((x) => x.id)).toEqual(["order-1", "order-1 refund"]);
  });
  it("knows their online store, and what was called off", () => {
    const online = order({ source: { name: "Square Online" }, fulfillments: [{ type: "SHIPMENT" }] });
    expect(pulledFromSquare(online, CHICAGO)).toMatchObject([
      { place: "website", mailed: true, freePostage: true },
    ]);
    expect(pulledFromSquare(order({ state: "CANCELED" }), CHICAGO)[0]?.isGone).toBe(true);
  });
  it("a paid one that nobody has packed counts, on the day it was paid", () => {
    const { closed_at: _, ...open } = order({
      state: "OPEN",
      created_at: "2027-04-12T22:58:00Z",
      tenders: [{ created_at: "2027-04-12T23:01:00Z" }],
      net_amount_due_money: { amount: 0 },
      fulfillments: [{ type: "PICKUP" }],
    });
    expect(pulledFromSquare(open, CHICAGO)).toMatchObject([{ on: "2027-04-12", minutes: 18 * 60 + 1 }]);
    // Picked up two days later: it is the same sale on the same day.
    const packed = { ...open, state: "COMPLETED", closed_at: "2027-04-14T15:00:00Z" };
    expect(pulledFromSquare(packed, CHICAGO)).toEqual(pulledFromSquare(open, CHICAGO));
  });
  it("a tab that is still open, or paid in part, is no sale yet", () => {
    const tab = { state: "OPEN" } as const;
    expect(pulledFromSquare(order(tab), CHICAGO)).toEqual([]);
    expect(pulledFromSquare(order({ ...tab, net_amount_due_money: { amount: 0 } }), CHICAGO)).toEqual([]);
    const half = { ...tab, tenders: [{}], net_amount_due_money: { amount: 200 } };
    expect(pulledFromSquare(order(half), CHICAGO)).toEqual([]);
  });
  it("a bill to a café is wholesale, and not over the counter", () => {
    expect(pulledFromSquare(order({ source: { name: "Invoices" } }), CHICAGO)).toEqual([]);
  });
  it("a gift card alone is no sale", () => {
    const o = order({ line_items: [line("Gift card", 2500, { item_type: "GIFT_CARD" })] });
    expect(pulledFromSquare(o, CHICAGO)).toEqual([]);
  });
});

describe("the orders since the last time", () => {
  const ask = {
    externalId: "M1",
    access: "a1",
    since: new Date("2027-04-15T12:00:00Z"),
    timeZone: CHICAGO,
    people: false,
  };
  const places = (n: number) =>
    json({ locations: Array.from({ length: n }, (_, i) => ({ id: `L${i}`, status: "ACTIVE" })) });

  it("come page by page, ten places at a time", async () => {
    const calls = answers((path, body) => {
      if (path === "/v2/locations") return places(12);
      const ids = body.location_ids as string[];
      if (ids[0] === "L10") return json({ orders: [order({ id: "late" })] });
      return body.cursor
        ? json({ orders: [order({ id: "second" })] })
        : json({ orders: [order({ id: "first" })], cursor: "c1" });
    });
    const got = await square().orders(ask);
    expect(got.orders.map((o) => o.id)).toEqual(["first", "second", "late"]);
    expect([got.until, got.more]).toEqual([new Date(NOW), false]);
    const asked = calls.filter((c) => c.url.endsWith("/v2/orders/search"));
    expect(asked.map((c) => (c.body.location_ids as string[]).length)).toEqual([10, 10, 2]);
    expect(asked[0]?.body.query).toEqual({
      filter: {
        date_time_filter: { updated_at: { start_at: "2027-04-15T12:00:00.000Z" } },
        state_filter: { states: ["OPEN", "COMPLETED", "CANCELED"] },
      },
      sort: { sort_field: "UPDATED_AT", sort_order: "ASC" },
    });
    expect(asked[0]?.headers.get("square-version")).toBe("2026-12-16");
  });
  it("go on from where a long reading stopped", async () => {
    answers((path) =>
      path === "/v2/locations"
        ? places(1)
        : json({ orders: [order({ updated_at: "2027-04-15T13:30:00Z" })], cursor: "always" }),
    );
    const got = await square().orders(ask);
    expect([got.orders.length, got.more, got.until]).toEqual([40, true, new Date("2027-04-15T13:30:00Z")]);
  });
  it("say who is to blame", async () => {
    for (const [status, name] of [
      [401, "SignedOut"],
      [403, "SignedOut"],
      [429, "HelperSilent"],
      [500, "HelperSilent"],
    ] as const) {
      answers(() => json({ errors: [{ code: "X" }] }, status));
      await expect(square().orders(ask), String(status)).rejects.toMatchObject({ name });
    }
    answers(() => json({ errors: [{ code: "BAD_REQUEST" }] }, 400));
    await expect(square().orders(ask)).rejects.toThrow("Square refused /v2/locations: 400 BAD_REQUEST");
  });
  it("without an app of ours nothing works, and the page says so before", () => {
    expect(makeSquare(null, new FakeClock(NOW)).works).toBe(false);
  });
});
