import { createHmac } from "node:crypto";
import type { StoreKeys } from "@hereabouts/core";
import { FakeClock } from "@hereabouts/core/testing";
import { afterEach, describe, expect, it, vi } from "vitest";
import { isFromShopify, makeShopify, pulledFrom, type ShopifyOrder } from "./shopify";

const NOW = "2027-04-15T14:12:00Z";
const CHICAGO = "America/Chicago";
const STORE = "blue-door.myshopify.com";
const settings = { clientId: "app-1", clientSecret: "shh" };
const pause = vi.fn(async () => {});
const shopify = () => makeShopify(settings, new FakeClock(NOW), pause);

const money = (dollars: number) => ({ shopMoney: { amount: dollars.toFixed(2) } });
type Line = ShopifyOrder["lineItems"]["nodes"][number];
const line = (title: string, dollars: number, o: Partial<Line> = {}): Line => ({
  title,
  variantTitle: null,
  quantity: 1,
  currentQuantity: o.quantity ?? 1,
  isGiftCard: false,
  requiresShipping: true,
  discountedUnitPriceAfterAllDiscountsSet: money(dollars),
  ...o,
});
const order = (lines: readonly Line[], o: Partial<ShopifyOrder> = {}): ShopifyOrder => ({
  name: "#1001",
  createdAt: "2027-04-13T02:30:00Z",
  updatedAt: "2027-04-13T02:31:00Z",
  cancelledAt: null,
  test: false,
  displayFinancialStatus: "PAID",
  sourceName: "web",
  taxesIncluded: false,
  currentSubtotalPriceSet: money(
    lines.reduce(
      (n, l) => n + Number(l.discountedUnitPriceAfterAllDiscountsSet.shopMoney.amount) * l.quantity,
      0,
    ),
  ),
  currentTotalTaxSet: money(0),
  totalRefundedSet: money(0),
  totalShippingPriceSet: money(8.1),
  shippingLine: { title: "USPS Ground Advantage" },
  email: "Dana@Example.com",
  customerAcceptsMarketing: true,
  billingAddress: { name: "Dana Reyes" },
  lineItems: { nodes: lines },
  ...o,
});

const signed = (query: Readonly<Record<string, string>>) => ({
  ...query,
  hmac: createHmac("sha256", settings.clientSecret)
    .update(
      Object.keys(query)
        .sort()
        .map((k) => `${k}=${query[k]}`)
        .join("&"),
    )
    .digest("hex"),
});
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
/** What was sent, and what comes back, in this order. The last answer stays. */
function answers(...list: readonly (() => Response)[]) {
  const calls: { url: string; body: Record<string, never>; headers: Headers }[] = [];
  vi.stubGlobal("fetch", async (url: string, o: RequestInit) => {
    calls.push({ url, body: JSON.parse(String(o.body)), headers: new Headers(o.headers) });
    return (list[calls.length - 1] ?? list.at(-1))?.();
  });
  return calls;
}

afterEach(() => {
  vi.unstubAllGlobals();
  pause.mockClear();
});

describe("the address of a store", () => {
  it.each([
    ["blue-door", STORE],
    ["Blue-Door.myshopify.com", STORE],
    ["https://blue-door.myshopify.com/admin/orders", STORE],
    ["https://admin.shopify.com/store/blue-door/orders?x=1", STORE],
    ["bluedoorroasters.com", null],
    ["", null],
    ["blue door", null],
    ["evil.com/blue-door.myshopify.com", null],
  ])("%s", (typed, store) => expect(shopify().storeAt(typed)).toBe(store));
});

describe("the yes of the owner", () => {
  it("asks for reading orders, and for nothing else", () => {
    const url = new URL(
      shopify().askUrl({ store: STORE, state: "s 1", backTo: "https://hereabouts.coffee/back" }),
    );
    expect(url.origin + url.pathname).toBe(`https://${STORE}/admin/oauth/authorize`);
    expect(Object.fromEntries(url.searchParams)).toEqual({
      client_id: "app-1",
      scope: "read_orders",
      redirect_uri: "https://hereabouts.coffee/back",
      state: "s 1",
    });
  });

  it("knows an address that Shopify wrote, and one that somebody changed", () => {
    const query = signed({ code: "c", shop: STORE, state: "s", timestamp: "1" });
    expect(isFromShopify(query, "shh")).toBe(true);
    expect(isFromShopify({ ...query, shop: "other.myshopify.com" }, "shh")).toBe(false);
    expect(isFromShopify({ ...query, hmac: "" }, "shh")).toBe(false);
    expect(isFromShopify(query, "another")).toBe(false);
  });

  it("turns the code into keys that run out", async () => {
    const calls = answers(() =>
      json({
        access_token: "a1",
        scope: "read_orders",
        expires_in: 3600,
        refresh_token: "r1",
        refresh_token_expires_in: 7_776_000,
      }),
    );
    const opened = await shopify().opened(signed({ code: "c", shop: STORE, state: "s", timestamp: "1" }), "");
    expect(opened).toEqual({
      externalId: STORE,
      name: STORE,
      keys: {
        access: "a1",
        accessUntil: new Date("2027-04-15T15:12:00Z"),
        refresh: "r1",
        refreshUntil: new Date("2027-07-14T14:12:00Z"),
      },
    });
    expect(calls[0]).toMatchObject({
      url: `https://${STORE}/admin/oauth/access_token`,
      body: { client_id: "app-1", client_secret: "shh", code: "c", expiring: "1" },
    });
  });

  it("asks nobody when the address is not theirs, or the owner said no", async () => {
    const calls = answers(() => json({}));
    expect(await shopify().opened({ code: "c", shop: STORE, hmac: "00" }, "")).toBeNull();
    expect(await shopify().opened(signed({ code: "c", shop: "evil.example.com" }), "")).toBeNull();
    expect(await shopify().opened(signed({ shop: STORE, error: "access_denied" }), "")).toBeNull();
    expect(calls).toHaveLength(0);
  });

  it("does not take a yes to less than the orders", async () => {
    answers(() => json({ access_token: "a1", scope: "read_products" }));
    expect(await shopify().opened(signed({ code: "c", shop: STORE }), "")).toBeNull();
  });
});

describe("keys that run out", () => {
  const keys = (until: string | null, refresh: string | null = "r1"): StoreKeys => ({
    access: "a1",
    accessUntil: until ? new Date(until) : null,
    refresh,
    refreshUntil: null,
  });

  it("are good for a while, or for good", async () => {
    const calls = answers(() => json({}));
    expect(await shopify().renewed(STORE, keys("2027-04-15T15:00:00Z"))).toBeNull();
    expect(await shopify().renewed(STORE, keys(null))).toBeNull();
    expect(calls).toHaveLength(0);
  });
  it("are changed ten minutes before", async () => {
    const calls = answers(() =>
      json({ access_token: "a2", scope: "read_orders", expires_in: 3600, refresh_token: "r2" }),
    );
    expect(await shopify().renewed(STORE, keys("2027-04-15T14:20:00Z"))).toMatchObject({
      access: "a2",
      refresh: "r2",
    });
    expect(calls[0]?.body).toMatchObject({ grant_type: "refresh_token", refresh_token: "r1" });
  });
  it("and when Shopify does not take the old ones, we are out", async () => {
    answers(() => json({ error: "invalid_grant" }, 400));
    await expect(shopify().renewed(STORE, keys("2027-04-15T14:00:00Z"))).rejects.toMatchObject({
      name: "SignedOut",
    });
    await expect(shopify().renewed(STORE, keys("2027-04-15T14:00:00Z", null))).rejects.toMatchObject({
      name: "SignedOut",
    });
  });
});

describe("one order in our words", () => {
  it("has the day and the minute of the shop, and the names of their own file", () => {
    const bags = [
      line("Guji Hambela", 19.8, { variantTitle: "12 oz", quantity: 2 }),
      line("Logo mug", 14, { variantTitle: "Default Title" }),
    ];
    expect(pulledFrom(order(bags), CHICAGO)).toEqual({
      id: "#1001",
      on: "2027-04-12",
      minutes: 21 * 60 + 30,
      place: "website",
      isGone: false,
      email: "dana@example.com",
      person: "Dana Reyes",
      mayWrite: true,
      mailed: true,
      freePostage: false,
      lines: [
        { name: "Guji Hambela - 12 oz", grams: 340, category: "", quantity: 2, cents: 3960 },
        { name: "Logo mug", grams: null, category: "", quantity: 1, cents: 1400 },
      ],
    });
  });

  it("a bag that came back lowers the money, and it was made all the same", () => {
    const o = order([line("Guji", 20, { quantity: 2, currentQuantity: 1 })], {
      currentSubtotalPriceSet: money(20),
      totalRefundedSet: money(21.75),
    });
    expect(pulledFrom(o, CHICAGO).lines).toMatchObject([{ quantity: 2, cents: 2000 }]);
  });
  it("money back without a bag is taken off, too, from all of them", () => {
    const o = order([line("Guji", 20), line("House", 15)], { totalRefundedSet: money(5) });
    expect(pulledFrom(o, CHICAGO).lines.map((l) => l.cents)).toEqual([1714, 1286]);
  });
  it("a rounded price for each bag is no refund, and does not hide one", () => {
    const bags = [line("Guji", 5.67, { quantity: 3 })];
    const sold = { currentSubtotalPriceSet: money(17) };
    expect(pulledFrom(order(bags, sold), CHICAGO).lines[0]?.cents).toBe(1700);
    const back = order(bags, { ...sold, totalRefundedSet: money(5) });
    expect(pulledFrom(back, CHICAGO).lines[0]?.cents).toBe(1200);
  });
  it("tax inside of the price is not ours to count, and a gift card is no coffee", () => {
    const o = order([line("Guji", 21.63), line("Gift card", 25, { isGiftCard: true })], {
      taxesIncluded: true,
      currentSubtotalPriceSet: money(46.63),
      currentTotalTaxSet: money(1.63),
    });
    expect(pulledFrom(o, CHICAGO).lines).toMatchObject([{ name: "Guji", cents: 2000 }]);
    expect(pulledFrom(order([line("Gift card", 25, { isGiftCard: true })]), CHICAGO).isGone).toBe(true);
  });
  it("is gone when it was a test, cancelled, or never paid", () => {
    const one = [line("Guji", 20)];
    const gone = (o: Partial<ShopifyOrder>) => pulledFrom(order(one, o), CHICAGO).isGone;
    expect(gone({ test: true })).toBe(true);
    expect(gone({ cancelledAt: "2027-04-13T09:00:00Z" })).toBe(true);
    for (const s of ["PENDING", "AUTHORIZED", "VOIDED", "EXPIRED"])
      expect(gone({ displayFinancialStatus: s }), s).toBe(true);
    for (const s of ["PAID", "PARTIALLY_PAID", "PARTIALLY_REFUNDED", "REFUNDED"])
      expect(gone({ displayFinancialStatus: s }), s).toBe(false);
    // A free order has no status of a payment.
    expect(gone({ displayFinancialStatus: null })).toBe(false);
  });
  it("knows the register, somebody who picks up, and postage for free", () => {
    const one = [line("Guji", 20)];
    expect(pulledFrom(order(one, { sourceName: "pos", shippingLine: null }), CHICAGO)).toMatchObject({
      place: "counter",
      mailed: false,
      freePostage: false,
    });
    expect(pulledFrom(order(one, { shippingLine: { title: "Pickup at the shop" } }), CHICAGO).mailed).toBe(
      false,
    );
    expect(pulledFrom(order(one, { totalShippingPriceSet: money(0) }), CHICAGO)).toMatchObject({
      mailed: true,
      freePostage: true,
    });
  });
  it("without the names there is nobody", () => {
    const {
      email: _e,
      billingAddress: _b,
      customerAcceptsMarketing: _c,
      ...rest
    } = order([line("Guji", 20)]);
    expect(pulledFrom(rest, CHICAGO)).toMatchObject({ email: null, person: null, mayWrite: false });
  });
});

describe("the orders since the last time", () => {
  const ask = {
    externalId: STORE,
    access: "a1",
    since: new Date("2027-04-15T12:00:00Z"),
    timeZone: CHICAGO,
    people: true,
  };
  const page = (names: readonly string[], next: string | null, updatedAt = "2027-04-15T13:00:00Z") =>
    json({
      data: {
        orders: {
          pageInfo: { hasNextPage: next !== null, endCursor: next },
          nodes: names.map((name) => order([line("Guji", 20)], { name, updatedAt })),
        },
      },
    });

  it("come page by page, from the first change on", async () => {
    const calls = answers(
      () => page(["#1", "#2"], "c1"),
      () => page(["#3"], null),
    );
    const got = await shopify().orders(ask);
    expect(got.orders.map((o) => o.id)).toEqual(["#1", "#2", "#3"]);
    expect([got.until, got.more]).toEqual([new Date(NOW), false]);
    expect(calls[0]?.url).toBe(`https://${STORE}/admin/api/2026-10/graphql.json`);
    expect(calls[0]?.headers.get("x-shopify-access-token")).toBe("a1");
    expect(calls.map((c) => c.body.variables)).toEqual([
      { after: null, since: "updated_at:>='2027-04-15T12:00:00.000Z'" },
      { after: "c1", since: "updated_at:>='2027-04-15T12:00:00.000Z'" },
    ]);
  });
  it("ask for names only when the owner wants to know who comes back", async () => {
    const calls = answers(() => page([], null));
    await shopify().orders({ ...ask, people: false });
    await shopify().orders(ask);
    expect(calls.map((c) => String(c.body.query).includes("email"))).toEqual([false, true]);
  });
  it("come without names as long as Shopify does not let us see them", async () => {
    const calls = answers(
      () => json({ data: null, errors: [{ message: "no", extensions: { code: "ACCESS_DENIED" } }] }),
      () => page(["#1"], null),
    );
    expect((await shopify().orders(ask)).orders).toHaveLength(1);
    expect(String(calls[1]?.body.query)).not.toContain("email");
  });
  it("wait when we ask too much at once", async () => {
    answers(
      () =>
        json({
          errors: [{ message: "Throttled", extensions: { code: "THROTTLED" } }],
          extensions: {
            cost: { requestedQueryCost: 800, throttleStatus: { currentlyAvailable: 300, restoreRate: 100 } },
          },
        }),
      () => page(["#1"], null),
    );
    expect((await shopify().orders(ask)).orders).toHaveLength(1);
    expect(pause).toHaveBeenCalledWith(5000);
  });
  it("go on from where a long reading stopped", async () => {
    let n = 0;
    answers(() => page([`#${++n}`], `c${n}`, `2027-04-15T13:${String(n % 60).padStart(2, "0")}:00Z`));
    const got = await shopify().orders(ask);
    expect([got.orders.length, got.more]).toEqual([80, true]);
    expect(got.until).toEqual(new Date("2027-04-15T13:20:00Z"));
  });
  it("say who is to blame: a store that has thrown us out, or one that is silent", async () => {
    for (const [status, name] of [
      [401, "SignedOut"],
      [403, "SignedOut"],
      [402, "HelperSilent"],
      [429, "HelperSilent"],
      [502, "HelperSilent"],
    ] as const) {
      answers(() => json({}, status));
      await expect(shopify().orders(ask), String(status)).rejects.toMatchObject({ name });
    }
    answers(() => json({ data: null, errors: [{ message: "x", extensions: { code: "BAD" } }] }));
    await expect(shopify().orders(ask)).rejects.toThrow("Shopify refused the orders: BAD");
  });
});

describe("what Shopify passes on about customers", () => {
  const body = JSON.stringify({ shop_domain: STORE, customer: { id: 1, email: "Dana@Example.com" } });
  const hand = (text: string) => createHmac("sha256", "shh").update(text).digest("base64");

  it("somebody asks, wants to be forgotten, or the whole store does", () => {
    const { readNews } = shopify();
    const about = { store: STORE, email: "dana@example.com" };
    expect(readNews(body, "customers/data_request", hand(body))).toEqual({ kind: "asks", ...about });
    expect(readNews(body, "customers/redact", hand(body))).toEqual({ kind: "forget", ...about });
    expect(readNews(body, "shop/redact", hand(body))).toEqual({ kind: "forget_store", store: STORE });
  });
  it("is nothing for us without an address, or about something else", () => {
    const nobody = JSON.stringify({ shop_domain: STORE, customer: { id: 1 } });
    expect(shopify().readNews(nobody, "customers/redact", hand(nobody))).toBeNull();
    expect(shopify().readNews(body, "orders/create", hand(body))).toBeNull();
  });
  it("does not listen to anybody else", () => {
    for (const signature of ["", "fake", hand(`${body} `)])
      expect(() => shopify().readNews(body, "customers/redact", signature)).toThrow(
        expect.objectContaining({ name: "NotSigned" }),
      );
  });
});

describe("without an app of ours", () => {
  it("nothing works, and the page says so before", () => {
    expect(makeShopify(null, new FakeClock(NOW)).works).toBe(false);
  });
});
