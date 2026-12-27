import type { StoreKeys } from "@eightblocks/core";
import { FakeClock } from "@eightblocks/core/testing";
import { afterEach, describe, expect, it, vi } from "vitest";
import { makeShopify, pulledFrom, type ShopifyOrder } from "./shopify";

const NOW = "2027-04-15T14:12:00Z";
const CHICAGO = "America/Chicago";
const STORE = "blue-door.myshopify.com";
const pause = vi.fn(async () => {});
const shopify = () => makeShopify(new FakeClock(NOW), pause);

const money = (dollars: number) => ({ shopMoney: { amount: dollars.toFixed(2) } });
type Line = ShopifyOrder["lineItems"]["nodes"][number];
const line = (title: string, dollars: number, o: Partial<Line> = {}): Line => ({
  title,
  variantTitle: null,
  vendor: "Blue Door",
  quantity: 1,
  currentQuantity: o.quantity ?? 1,
  isGiftCard: false,
  requiresShipping: true,
  discountedUnitPriceAfterAllDiscountsSet: money(dollars),
  ...o,
});
const sum = (lines: readonly Line[], count: "quantity" | "currentQuantity") =>
  lines.reduce(
    (n, l) => n + Number(l.discountedUnitPriceAfterAllDiscountsSet.shopMoney.amount) * l[count],
    0,
  );
const order = (lines: readonly Line[], o: Partial<ShopifyOrder> = {}): ShopifyOrder => ({
  name: "#1001",
  createdAt: "2027-04-13T02:30:00Z",
  updatedAt: "2027-04-13T02:31:00Z",
  cancelledAt: null,
  test: false,
  displayFinancialStatus: "PAID",
  sourceName: "web",
  taxesIncluded: false,
  subtotalPriceSet: money(sum(lines, "quantity")),
  currentSubtotalPriceSet: money(sum(lines, "currentQuantity")),
  totalTaxSet: money(0),
  currentTotalTaxSet: money(0),
  currentShippingPriceSet: money(8.1),
  totalRefundedSet: money(0),
  totalRefundedShippingSet: money(0),
  shippingLine: { title: "USPS Ground Advantage" },
  email: "Dana@Example.com",
  customerAcceptsMarketing: true,
  billingAddress: { name: "Dana Reyes" },
  lineItems: { pageInfo: { hasNextPage: false }, nodes: lines },
  ...o,
});

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const page = (text: string, status: number) => new Response(`<html><body>${text}</body></html>`, { status });
const TOKEN = { access_token: "a1", scope: "read_orders", expires_in: 86_399 };
/** What was sent, and what comes back, in this order. The last answer stays. */
function answers(...list: readonly (() => Response)[]) {
  const calls: { url: string; body: Record<string, unknown>; headers: Headers }[] = [];
  vi.stubGlobal("fetch", async (url: string, o: RequestInit) => {
    const body =
      o.body instanceof URLSearchParams ? Object.fromEntries(o.body) : JSON.parse(String(o.body ?? "{}"));
    calls.push({ url, body, headers: new Headers(o.headers) });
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

describe("the key that a shop has made", () => {
  const key = { store: STORE, id: "app-1", secret: "shpss_1", people: false };
  const one = () => json({ data: { orders: { nodes: [{ name: "#1" }] } } });

  it("is changed for one that is good for a day, and tried at once", async () => {
    const calls = answers(() => json(TOKEN), one);
    expect(await shopify().withKey(key)).toEqual({
      access: "a1",
      accessUntil: new Date("2027-04-16T14:11:59Z"),
      refresh: "app-1 shpss_1",
      refreshUntil: null,
    });
    expect(calls[0]).toMatchObject({
      url: `https://${STORE}/admin/oauth/access_token`,
      body: { grant_type: "client_credentials", client_id: "app-1", client_secret: "shpss_1" },
    });
    expect(calls[1]?.url).toBe(`https://${STORE}/admin/api/2026-10/graphql.json`);
    expect(calls[1]?.headers.get("x-shopify-access-token")).toBe("a1");
    expect(String(calls[1]?.body.query)).not.toContain("email");
  });

  it.each([
    [
      "other_account",
      () => page("Oauth error shop_not_permitted: Client credentials cannot be performed on this shop.", 400),
    ],
    ["not_installed", () => json({ error: "app_not_installed" }, 400)],
    [
      "wrong_key",
      () => page("Oauth error application_cannot_be_found: Could not find Shopify API application", 400),
    ],
    ["wrong_key", () => json({ error: "invalid_client" }, 401)],
    ["no_store", () => page("Not Found", 404)],
    ["no_store", () => page("Sorry, this shop is currently unavailable.", 200)],
    ["may_not_read", () => json({ ...TOKEN, scope: "read_products" })],
  ] as const)("says what is missing: %s", async (why, answer) => {
    answers(answer, one);
    expect(await shopify().withKey(key)).toBe(why);
  });

  it("wants one more yes for orders, and another one for names", async () => {
    const no = (message: string, data: unknown) => () => json({ data, errors: [{ message }] });
    answers(() => json(TOKEN), no("This app is not approved to access the Order object.", null));
    expect(await shopify().withKey(key)).toBe("not_allowed");
    answers(() => json(TOKEN), no("This app is not approved to access the Order object.", { orders: null }));
    expect(await shopify().withKey(key)).toBe("not_allowed");
    const nameless = no("This app is not approved to use the email field.", {
      orders: { nodes: [{ name: "#1", email: null }] },
    });
    answers(() => json(TOKEN), nameless);
    expect(await shopify().withKey({ ...key, people: true })).toBe("no_names");
    answers(
      () => json(TOKEN),
      () => json({}, 403),
    );
    expect(await shopify().withKey(key)).toBe("may_not_read");
  });

  it("does not blame the owner when Shopify is silent, or says something we do not know", async () => {
    answers(() => json({}, 502));
    await expect(shopify().withKey(key)).rejects.toMatchObject({ name: "HelperSilent" });
    answers(
      () => json(TOKEN),
      () => json({ errors: [{ message: "Field 'x' does not exist" }] }),
    );
    await expect(shopify().withKey(key)).rejects.toThrow("Shopify refused the first order: Field 'x'");
  });
});

describe("a day later", () => {
  const keys = (until: string | null): StoreKeys => ({
    access: "a1",
    accessUntil: until ? new Date(until) : null,
    refresh: "app-1 shpss_1",
    refreshUntil: null,
  });

  it("the same key opens again, ten minutes before the day is over", async () => {
    const calls = answers(() => json({ ...TOKEN, access_token: "a2" }));
    expect(await shopify().renewed(STORE, keys("2027-04-15T15:00:00Z"))).toBeNull();
    expect(calls).toHaveLength(0);
    expect(await shopify().renewed(STORE, keys("2027-04-15T14:20:00Z"))).toMatchObject({
      access: "a2",
      refresh: "app-1 shpss_1",
    });
    expect(calls[0]?.body).toMatchObject({ client_id: "app-1", client_secret: "shpss_1" });
  });
  it("and before that when it did not open", async () => {
    answers(() => json({ ...TOKEN, access_token: "a2" }));
    expect(await shopify().renewed(STORE, keys("2027-04-16T14:00:00Z"), true)).toMatchObject({
      access: "a2",
    });
  });
  it("and when Shopify does not take it any more, we are out", async () => {
    answers(() => json({ error: "app_not_installed" }, 400));
    await expect(shopify().renewed(STORE, keys(null))).rejects.toMatchObject({ name: "SignedOut" });
  });
});

describe("one order in our words", () => {
  const left = (o: ShopifyOrder) => pulledFrom(o, CHICAGO).lines.map((l) => l.cents);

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
      totalTaxSet: money(3.5),
      currentTotalTaxSet: money(1.75),
      totalRefundedSet: money(21.75),
    });
    expect(pulledFrom(o, CHICAGO).lines).toMatchObject([{ quantity: 2, cents: 2000 }]);
  });
  it("money back without a bag is taken off, too, from all of them", () => {
    const o = order([line("Guji", 20), line("House", 15)], { totalRefundedSet: money(5) });
    expect(left(o)).toEqual([1714, 1286]);
  });
  it("a bag that came back and money for the other one are both taken off", () => {
    const o = order([line("Guji", 20, { quantity: 2, currentQuantity: 1 })], { totalRefundedSet: money(25) });
    expect(left(o)).toEqual([1500]);
  });
  it("postage that went back has nothing to do with the coffee", () => {
    const o = order([line("Guji", 20)], {
      currentShippingPriceSet: money(0),
      totalRefundedShippingSet: money(8.1),
      totalRefundedSet: money(8.1),
    });
    expect(left(o)).toEqual([2000]);
  });
  it("a bag that was taken off before anybody paid is no money back", () => {
    const o = order([line("Guji", 20, { quantity: 2, currentQuantity: 1 })]);
    expect(left(o)).toEqual([2000]);
  });
  it("a rounded price for each bag is no refund, and does not hide one", () => {
    const bags = [line("Guji", 5.67, { quantity: 3 })];
    const sold = { subtotalPriceSet: money(17), currentSubtotalPriceSet: money(17) };
    expect(left(order(bags, sold))).toEqual([1700]);
    expect(left(order(bags, { ...sold, totalRefundedSet: money(5) }))).toEqual([1200]);
  });
  it("tax inside of the price is not ours to count, and a gift card is no coffee", () => {
    const o = order([line("Guji", 21.63), line("Gift card", 25, { isGiftCard: true })], {
      taxesIncluded: true,
      totalTaxSet: money(1.63),
      currentTotalTaxSet: money(1.63),
    });
    expect(pulledFrom(o, CHICAGO).lines).toMatchObject([{ name: "Guji", cents: 2000 }]);
    expect(pulledFrom(order([line("Gift card", 25, { isGiftCard: true })]), CHICAGO).isGone).toBe(true);
  });
  it("a tip is not coffee, whether their sum holds it or not, and a thing of that name is one", () => {
    const tip = line("Tip", 3, { vendor: null, requiresShipping: false });
    const bags = [line("Cortado", 4.5, { requiresShipping: false }), tip];
    for (const whole of [4.5, 7.5]) {
      const o = order(bags, { subtotalPriceSet: money(whole), currentSubtotalPriceSet: money(whole) });
      expect(pulledFrom(o, CHICAGO).lines, String(whole)).toMatchObject([{ name: "Cortado", cents: 450 }]);
    }
    expect(left(order([line("Tip", 12)]))).toEqual([1200]);
    const back = order([bags[0] as Line, { ...tip, currentQuantity: 0 }], {
      subtotalPriceSet: money(4.5),
      currentSubtotalPriceSet: money(4.5),
      totalRefundedSet: money(3),
    });
    expect(left(back)).toEqual([450]);
  });
  it("more things than one answer holds: the sum of the order counts", () => {
    const o = order([line("Guji", 20), line("House", 20)], {
      subtotalPriceSet: money(100),
      currentSubtotalPriceSet: money(100),
    });
    expect(left({ ...o, lineItems: { ...o.lineItems, pageInfo: { hasNextPage: true } } })).toEqual([
      5000, 5000,
    ]);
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
    expect(pulledFrom(order(one, { currentShippingPriceSet: money(0) }), CHICAGO)).toMatchObject({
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
  const some = (names: readonly string[], next: string | null, updatedAt = "2027-04-15T13:00:00Z") =>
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
      () => some(["#1", "#2"], "c1"),
      () => some(["#3"], null),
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
    const calls = answers(() => some([], null));
    await shopify().orders({ ...ask, people: false });
    await shopify().orders(ask);
    expect(calls.map((c) => String(c.body.query).includes("email"))).toEqual([false, true]);
  });
  it("come without names when somebody has taken back the yes to them", async () => {
    const calls = answers(
      () => json({ data: null, errors: [{ message: "no", extensions: { code: "ACCESS_DENIED" } }] }),
      () => some(["#1"], null),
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
      () => some(["#1"], null),
    );
    expect((await shopify().orders(ask)).orders).toHaveLength(1);
    expect(pause).toHaveBeenCalledWith(5000);
  });
  it("go on from where a long reading stopped", async () => {
    let n = 0;
    answers(() => some([`#${++n}`], `c${n}`, `2027-04-15T13:${String(n % 60).padStart(2, "0")}:00Z`));
    const got = await shopify().orders(ask);
    expect([got.orders.length, got.more]).toEqual([80, true]);
    expect(got.until).toEqual(new Date("2027-04-15T13:20:00Z"));
  });
  it("say who is to blame: a store that has thrown us out, or one that is silent", async () => {
    for (const [status, name] of [
      [401, "SignedOut"],
      [403, "SignedOut"],
      [404, "SignedOut"],
      [402, "HelperSilent"],
      [423, "HelperSilent"],
      [429, "HelperSilent"],
      [502, "HelperSilent"],
    ] as const) {
      answers(() => json({}, status));
      await expect(shopify().orders(ask), String(status)).rejects.toMatchObject({ name });
    }
    answers(() => json({ data: null, errors: [{ message: "x", extensions: { code: "BAD" } }] }));
    await expect(shopify().orders(ask)).rejects.toThrow("Shopify refused the orders: BAD x");
  });
});
