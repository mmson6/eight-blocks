import {
  askBank,
  askSquare,
  bringFile,
  connectShopify,
  disconnect,
  dropFile,
  explainPayment,
  finishBank,
  finishSquare,
  forgetCustomer,
  getBankPage,
  getCost,
  getCosts,
  getHow,
  getNumbersFile,
  getSources,
  getTypedWeek,
  listOwnCustomers,
  type NameMeans,
  removePerson,
  saveCost,
  whatIsKnown,
} from "@eightblocks/contracts";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { adminUrl, type Browser, type StageForTest, startStage } from "./harness";

// Shopify, Square and the bank hand in the numbers of a shop by themselves (Web 18.6, 17.9). Over HTTP, on a real database, with
// the other companies in memory. Today is Thursday, April 15, 2027.

const params = { shop: "blue-door" };
const ANA = "ana@bluedoorroasters.example";
const MIA = "mia@bluedoorroasters.example";
const LAST_WEEK = "2027-04-05";
const STORE = "blue-door.myshopify.com";
const HOUSE = "House Espresso - 12 oz";
const GUJI = "Ethiopia Guji Hambela - 12 oz";

describe.skipIf(!adminUrl)("numbers that come in by themselves", () => {
  let stage: StageForTest;
  let ana: Browser;
  beforeEach(async () => {
    stage = await startStage();
    ana = await stage.team("ana");
  });
  afterEach(async () => {
    expect(stage.problems).toEqual([]);
    await stage.close();
  });

  const at = async (time: string) => {
    stage.outside.clock.set(time);
    await stage.settle();
  };
  const sources = () => ana.call(getSources, { params });
  const only = async () => {
    const { connected } = await sources();
    const [one] = connected;
    if (!one || connected.length > 1) throw new Error(`There are ${connected.length} connections`);
    return one;
  };
  const place = async (name: string, week = LAST_WEEK) =>
    (await ana.call(getHow, { params, query: { week } })).places.find((p) => p.place === name);
  interface How {
    readonly places?: readonly ("counter" | "website")[];
    readonly people?: boolean;
    readonly by?: Browser;
  }
  /** The key of an app that the shop has made in its store. */
  const withKey = (
    o: How & { readonly store?: string; readonly id?: string; readonly secret?: string } = {},
  ) =>
    (o.by ?? ana).ask(connectShopify, {
      params,
      body: {
        store: o.store ?? "Blue-Door",
        id: o.id ?? "blue-app",
        secret: o.secret ?? "shpss_blue",
        places: [...(o.places ?? (["website"] as const))],
        people: o.people ?? false,
      },
    });
  /** "Connect", and the yes on the page of Square. `how`: what comes back in the address. */
  const throughSquare = async (
    o: How & {
      readonly how?: Readonly<Record<string, string>>;
      readonly backBy?: Browser;
      readonly wait?: string;
    } = {},
  ) => {
    const by = o.by ?? ana;
    const asked = await by.ask(askSquare, {
      params,
      body: { places: [...(o.places ?? (["counter"] as const))] },
    });
    if (asked.status !== 200) return asked;
    const there = new URL((asked.body as { url: string }).url);
    if (o.wait) stage.outside.clock.set(o.wait);
    const query = { ...(o.how ?? { code: "ok" }), state: there.searchParams.get("state") ?? "" };
    return (o.backBy ?? by).ask(finishSquare, { body: { query } });
  };
  const connect = (source: "shopify" | "square", o: How = {}) =>
    source === "shopify" ? withKey(o) : throughSquare(o);
  const lookOnce = async (names: Record<string, NameMeans> = {}) => {
    const fileId = (await only()).waits[0]?.fileId ?? "";
    return ana.call(bringFile, { params: { ...params, id: fileId }, body: { names, people: false } });
  };
  const order = (id: string, on: string, ...lines: readonly (readonly [string, number, number])[]) => ({
    id,
    on,
    lines,
  });

  describe("the store of a shop", () => {
    beforeEach(async () => {
      await stage.given.theirOrders({
        orders: [
          order("#1", "2027-04-06", [HOUSE, 2, 3600]),
          order("#2", "2027-04-08", [GUJI, 1, 2200], ["Logo mug", 1, 1400]),
          order("#3", "2027-04-14", [HOUSE, 1, 1800]),
        ],
      });
    });

    it("is looked at once, and then everything comes in by itself", async () => {
      expect(await sources()).toMatchObject({
        connected: [],
        canConnect: { square: true, bank: true },
      });
      expect((await connect("shopify")).status).toBe(200);
      expect(await only()).toMatchObject({
        source: "shopify",
        name: STORE,
        places: ["website"],
        // The first whole week that Shopify still shows.
        startsOn: "2027-02-15",
        lastAt: null,
        waits: [],
      });

      await stage.settle();
      const now = await only();
      expect(now).toMatchObject({
        lastAt: "2027-04-15T14:12:00.000Z",
        waits: [{ place: "website", count: 3 }],
      });
      // Nothing counts before the owner has seen how we read it.
      expect((await sources()).places.find((p) => p.place === "website")).toMatchObject({
        connected: "shopify",
        until: null,
        waits: { count: 3 },
      });
      const file = await ana.call(getNumbersFile, {
        params: { ...params, id: now.waits[0]?.fileId ?? "" },
      });
      expect(file).toMatchObject({ connected: { isFirst: true }, source: "shopify", place: "website" });
      expect(file.look).toMatchObject({ found: 3, fresh: 3, missing: [], hasPeople: false });
      // A mug is easy to tell from a coffee, and the owner sees what we take it for.
      expect(file.look?.open).toEqual([]);
      expect(file.look?.names.map((n) => [n.name, n.means.as])).toEqual([
        [HOUSE, "coffee"],
        [GUJI, "coffee"],
        ["Logo mug", "goods"],
      ]);

      expect(await lookOnce()).toEqual({ brought: 3, week: LAST_WEEK });
      expect(await place("website")).toMatchObject({ how: "file", cents: 5800 });
      expect((await only()).waits).toEqual([]);
      expect((await sources()).places.find((p) => p.place === "website")).toMatchObject({
        connected: "shopify",
        until: "2027-04-14",
        waits: null,
      });

      // The next order needs nobody.
      await stage.given.theirOrders({ orders: [order("#4", "2027-04-10", [GUJI, 3, 6600])] });
      await at("2027-04-15T15:12:00Z");
      expect(await place("website")).toMatchObject({ cents: 12_400 });
      expect(stage.outside.salesSystems.shopify.asked.map((a) => a.since.toISOString())).toEqual([
        "2027-02-15T06:00:00.000Z",
        "2027-04-15T13:57:00.000Z",
      ]);
    });

    it("waits with an order whose name nobody has explained, and says so where a week is typed", async () => {
      await connect("shopify");
      await stage.settle();
      await lookOnce();
      await stage.given.theirOrders({
        orders: [
          order("#5", "2027-04-09", ["Spring sampler", 1, 3900]),
          order("#6", "2027-04-11", [HOUSE, 1, 1800]),
        ],
      });
      await at("2027-04-15T15:12:00Z");
      const one = await only();
      expect(one.waits).toMatchObject([{ count: 1 }]);
      // It speaks until the day before. The week is not complete, and no number is made up.
      expect((await sources()).places.find((p) => p.place === "website")).toMatchObject({
        until: "2027-04-08",
      });
      const week = await ana.call(getTypedWeek, { params, query: { week: LAST_WEEK } });
      expect(week.places.find((p) => p.place === "website")).toMatchObject({
        connected: "shopify",
        waits: { count: 1, fileId: one.waits[0]?.fileId },
      });
      const file = await ana.call(getNumbersFile, { params: { ...params, id: one.waits[0]?.fileId ?? "" } });
      expect(file.connected).toEqual({ isFirst: false });
      // It would never come again.
      const drop = await ana.ask(dropFile, { params: { ...params, id: file.id } });
      expect([drop.status, drop.details]).toEqual([403, { why: "connected" }]);

      await lookOnce({ "spring sampler": { as: "coffee", coffeeId: null, grams: 340 } });
      expect(await place("website")).toMatchObject({ how: "file", cents: 5800 + 3900 + 1800 });
      expect((await sources()).places.find((p) => p.place === "website")).toMatchObject({
        until: "2027-04-14",
      });
    });

    it("the Monday email asks for one look, not for a number, and names nobody", async () => {
      await connect("shopify");
      await stage.settle();
      await lookOnce();
      await stage.given.theirOrders({ orders: [order("#5", "2027-04-16", ["Spring sampler", 1, 3900])] });
      await at("2027-04-17T15:12:00Z");
      await at("2027-04-19T12:05:00Z");
      const [mail] = (await stage.given.mails({ to: ANA })).filter((m) => m.template === "number_missing");
      expect(mail?.subject).toBe("One look, and your week is complete");
      expect(mail?.text).toContain(`/roaster/blue-door/review/files/${(await only()).waits[0]?.fileId}`);
      await lookOnce({ "spring sampler": { as: "goods" } });
      await at("2027-04-19T12:15:00Z");
      expect(await stage.mailsTo(ANA)).toContain("week_ready");
    });

    it("an order that changed is counted anew, and one that is gone goes", async () => {
      await connect("shopify");
      await stage.settle();
      await lookOnce();
      await stage.given.theirOrders({
        orders: [
          order("#1", "2027-04-06", [HOUSE, 2, 1800]),
          { ...order("#2", "2027-04-08", [GUJI, 1, 2200]), gone: true },
        ],
      });
      await at("2027-04-15T15:12:00Z");
      expect(await place("website")).toMatchObject({ cents: 1800 });
    });

    it("never counts an order twice that a file has brought", async () => {
      const { text } = await stage.given.file({ kind: "shopify", from: "2027-03-29", until: "2027-04-11" });
      const sent = await ana.send(
        "/v1/roaster/blue-door/numbers/files?kind=sales&name=a.csv&place=website",
        Buffer.from(text),
        "application/octet-stream",
      );
      const { id } = sent.json() as { id: string };
      const file = await ana.call(getNumbersFile, { params: { ...params, id } });
      await ana.call(bringFile, {
        params: { ...params, id },
        body: {
          names: Object.fromEntries((file.look?.open ?? []).map((n) => [n.key, { as: "goods" as const }])),
          people: false,
        },
      });
      const before = await place("website");
      await connect("shopify");
      await stage.settle();
      // It begins on the day after the file.
      expect(await only()).toMatchObject({ startsOn: "2027-04-12", waits: [] });
      expect(await place("website")).toMatchObject({ cents: before?.cents });
    });

    it("reads a long history in several goes, and speaks for no day before it is through", async () => {
      await stage.given.theirOrders({ most: 4 });
      for (let i = 0; i < 5; i++) {
        stage.outside.clock.set(`2027-04-15T14:1${3 + i}:00Z`);
        await stage.given.theirOrders({ orders: [order(`#1${i}`, "2027-04-07", [HOUSE, 1, 1800])] });
      }
      await connect("shopify");
      await stage.settle();
      expect(stage.outside.salesSystems.shopify.asked.map((a) => a.since.toISOString())).toEqual([
        "2027-02-15T06:00:00.000Z",
        "2027-04-15T14:13:00.000Z",
        "2027-04-15T14:16:00.000Z",
      ]);
      expect(await only()).toMatchObject({ waits: [{ count: 8 }], lastAt: "2027-04-15T14:17:00.000Z" });
      await lookOnce();
      expect(await place("website")).toMatchObject({ cents: 5800 + 5 * 1800 });
    });

    it("takes names only when the owner has ticked it", async () => {
      await stage.given.theirOrders({
        orders: [
          {
            ...order("#7", "2027-04-07", [HOUSE, 1, 1800]),
            email: "dana@example.com",
            person: "Dana Kim",
            mayWrite: true,
          },
        ],
      });
      await connect("shopify");
      await stage.settle();
      await lookOnce();
      expect((await ana.call(listOwnCustomers, { params })).people).toEqual([]);
      expect(stage.outside.salesSystems.shopify.asked.at(-1)?.people).toBe(false);

      await connect("shopify", { people: true });
      await stage.given.theirOrders({
        orders: [
          {
            ...order("#8", "2027-04-09", [HOUSE, 1, 1800]),
            email: "dana@example.com",
            person: "Dana Kim",
            mayWrite: true,
          },
        ],
      });
      await stage.settle();
      expect((await ana.call(listOwnCustomers, { params })).people).toMatchObject([
        { name: "Dana Kim", email: "dana@example.com", mayWrite: true, orders: 1 },
      ]);
    });
  });

  describe("a key that does not open the store", () => {
    it.each([["other_account"], ["not_installed"], ["may_not_read"], ["not_allowed"]] as const)(
      "says what is missing there: %s",
      async (lacks) => {
        await stage.given.theirOrders({ lacks });
        const no = await withKey();
        expect([no.status, no.code, no.details]).toEqual([
          400,
          "invalid_request",
          { field: "key", why: lacks },
        ]);
        expect((await sources()).connected).toEqual([]);
        await stage.given.theirOrders({ lacks: null });
        expect((await withKey()).status).toBe(200);
      },
    );
    it("names of customers need one more yes, and without them it opens", async () => {
      await stage.given.theirOrders({ lacks: "no_names" });
      expect((await withKey({ people: true })).details).toEqual({ field: "key", why: "no_names" });
      expect((await withKey()).status).toBe(200);
    });
    it("a wrong one, and an address that is no store of theirs", async () => {
      expect((await withKey({ secret: "shpss_red" })).details).toEqual({ field: "key", why: "wrong_key" });
      expect((await withKey({ store: "bluedoorroasters.com" })).details).toEqual({
        field: "store",
        why: "no_store",
      });
    });
    it("nobody is blamed when Shopify is silent, and nothing is kept", async () => {
      await stage.given.theirOrders({ now: "silent" });
      expect((await withKey()).code).toBe("helper_silent");
      expect((await sources()).connected).toEqual([]);
      stage.problems.splice(0);
    });
  });

  describe("a yes at Square that is none", () => {
    it("says no there, comes back too late, or is somebody else", async () => {
      const no = await throughSquare({ how: { error: "access_denied" } });
      expect([no.code, no.details]).toEqual(["invalid_request", { why: "said_no" }]);
      const late = await throughSquare({ wait: "2027-04-15T14:33:00Z" });
      expect(late.code).toBe("code_ended");
      const other = await throughSquare({ backBy: await stage.team("theo") });
      expect(other.status).toBe(404);
      expect((await sources()).connected).toEqual([]);
    });
    it("staff and an accountant cannot, and nobody can as long as we have no app there", async () => {
      const jamie = await stage.team("jamie");
      expect((await throughSquare({ by: jamie })).status).toBe(403);
      expect((await withKey({ by: jamie })).status).toBe(403);
      await stage.given.cannotConnect();
      expect((await sources()).canConnect).toEqual({ square: false, bank: false });
      expect((await throughSquare()).status).toBe(404);
      expect((await ana.ask(askBank, { params })).status).toBe(404);
      // For Shopify nobody has to approve us.
      expect((await withKey()).status).toBe(200);
    });
  });

  it("one place has one source, so no sale counts twice", async () => {
    await stage.given.theirOrders({
      source: "square",
      orders: [order("s1", "2027-04-06", ["Cortado", 2, 900])],
    });
    await connect("shopify", { places: ["website", "counter"] });
    const second = await connect("square");
    expect([second.code, second.details]).toEqual(["not_yours", { why: "place_is_taken", name: STORE }]);
    await stage.settle();
    expect(await only()).toMatchObject({ source: "shopify" });
  });

  it("the register brings drinks, and the page about drinks begins to matter", async () => {
    await stage.given.theirOrders({
      source: "square",
      orders: [order("s1", "2027-04-06", ["Cortado", 2, 900], ["House Espresso, 12 oz", 1, 1800])],
    });
    await connect("square");
    await stage.settle();
    await lookOnce({ cortado: { as: "drinks_and_food" } });
    expect(await place("counter")).toMatchObject({ how: "file", cents: 1800 });
    expect(await ana.call(getTypedWeek, { params, query: {} })).toMatchObject({
      sellsDrinks: true,
      drinksFromFile: 900,
    });
  });

  describe("when they do not let us in any more", () => {
    beforeEach(async () => {
      await stage.given.theirOrders({ orders: [order("#1", "2027-04-06", [HOUSE, 2, 3600])] });
      await connect("shopify");
      await stage.settle();
      await lookOnce();
    });
    const mailed = async () => (await stage.mailsTo(ANA)).filter((m) => m === "source_stopped").length;

    it("the owners hear of it once, and after another yes nothing is missing", async () => {
      await stage.given.theirOrders({
        now: "out",
        orders: [order("#2", "2027-04-08", [HOUSE, 1, 1800])],
      });
      await at("2027-04-15T15:12:00Z");
      expect((await only()).trouble).toEqual({ why: "signed_out", since: "2027-04-15T15:12:00.000Z" });
      await at("2027-04-15T17:12:00Z");
      await at("2027-04-16T15:12:00Z");
      expect(await mailed()).toBe(1);
      const [mail] = (await stage.given.mails({ to: ANA })).filter((m) => m.template === "source_stopped");
      expect(mail?.subject).toBe("Shopify does not let us in any more");
      expect(mail?.text).toContain("the sales of your website are missing in your Monday review");
      expect(mail?.text).toContain("/roaster/blue-door/review/sources");

      await stage.given.theirOrders({ now: "open" });
      await connect("shopify");
      // What is missing is still on its way, so nobody reads “Live” yet.
      expect(await only()).toMatchObject({
        trouble: null,
        isReading: true,
        lastAt: "2027-04-15T14:12:00.000Z",
      });
      await stage.settle();
      expect(await only()).toMatchObject({ trouble: null, isReading: false, waits: [] });
      expect(await place("website")).toMatchObject({ cents: 5400 });
    });

    it("a key that ends before its time is changed for a fresh one, and nobody hears of it", async () => {
      stage.outside.salesSystems.shopify.keyEndsEarly = true;
      await stage.given.theirOrders({ orders: [order("#2", "2027-04-08", [HOUSE, 1, 1800])] });
      await at("2027-04-15T15:12:00Z");
      expect((await only()).trouble).toBeNull();
      expect(await place("website")).toMatchObject({ cents: 5400 });
      expect(await mailed()).toBe(0);
    });

    it("silence is no reason for an email, only for a word on the page", async () => {
      await stage.given.theirOrders({ now: "silent" });
      await at("2027-04-15T15:12:00Z");
      await at("2027-04-15T16:22:00Z");
      expect((await only()).trouble).toEqual({ why: "silent", since: "2027-04-15T15:12:00.000Z" });
      expect(await mailed()).toBe(0);
      await stage.given.theirOrders({ now: "open" });
      await at("2027-04-15T17:32:00Z");
      expect((await only()).trouble).toBeNull();
    });

    it("whoever connected it has left the team: we stop reading, and say so", async () => {
      await ana.call(disconnect, { params: { ...params, id: (await only()).id } });
      const mia = await stage.team("mia");
      await connect("shopify", { by: mia });
      await stage.settle();
      expect(await only()).toMatchObject({ trouble: null });
      const { person } = await stage.given.signedIn({ email: MIA });
      expect((await ana.ask(removePerson, { params: { ...params, person: person.id } })).status).toBe(200);
      await at("2027-04-15T15:22:00Z");
      expect((await only()).trouble).toMatchObject({ why: "left" });
      const [mail] = (await stage.given.mails({ to: ANA })).filter((m) => m.template === "source_stopped");
      expect(mail?.subject).toBe("Whoever connected Shopify is not on the team any more");
      // Another manager takes it over, with a yes of their own.
      await connect("shopify");
      await at("2027-04-15T16:22:00Z");
      expect((await only()).trouble).toBeNull();
    });
  });

  it("“Disconnect” gives the key back, and what came in stays", async () => {
    await stage.given.theirOrders({ orders: [order("#1", "2027-04-06", [HOUSE, 2, 3600])] });
    await connect("shopify");
    await stage.settle();
    await lookOnce();
    await stage.given.theirOrders({ orders: [order("#9", "2027-04-09", ["Something new", 1, 500])] });
    await at("2027-04-15T15:12:00Z");
    expect((await only()).waits).toMatchObject([{ count: 1 }]);
    await ana.call(disconnect, { params: { ...params, id: (await only()).id } });
    expect((await sources()).connected).toEqual([]);
    expect(await ana.call(getTypedWeek, { params, query: {} })).toMatchObject({
      places: expect.arrayContaining([expect.objectContaining({ place: "website", waits: null })]),
    });
    expect(stage.outside.salesSystems.shopify.closed).toEqual([STORE]);
    expect(await place("website")).toMatchObject({ how: "file", cents: 3600 });
    const keys = await stage.world.db.selectFrom("connection_key").selectAll().execute();
    expect(keys).toEqual([]);
    await stage.given.theirOrders({ orders: [order("#2", "2027-04-07", [HOUSE, 1, 1800])] });
    await at("2027-04-15T16:12:00Z");
    expect(await place("website")).toMatchObject({ cents: 3600 });
  });

  it("the keys are closed in our own database, too", async () => {
    await connect("shopify");
    const [row] = await stage.world.db.selectFrom("connection_key").select("sealed").execute();
    expect(row?.sealed).toMatch(/^[\w-]{60,}$/);
    expect(row?.sealed).not.toContain("shpss_blue");
    expect(stage.app.secrets.unseal(row?.sealed ?? "")).toContain("shpss_blue");
    await stage.settle();
    expect(await stage.whoKnows("shpss_blue")).toEqual([]);
  });

  it("a shop that has left us gives everything back", async () => {
    await connect("shopify");
    await stage.settle();
    await stage.world.db
      .updateTable("roastery")
      .set({ status: "offboarded" })
      .where("slug", "=", "blue-door")
      .execute();
    await at("2027-04-15T15:22:00Z");
    expect(stage.outside.salesSystems.shopify.closed).toEqual([STORE]);
    const rows = await stage.world.db.selectFrom("connection").select("ended_at").execute();
    expect(rows.every((r) => r.ended_at !== null)).toBe(true);
  });

  describe("a customer of their own store", () => {
    const DANA = "dana@example.com";
    beforeEach(async () => {
      const dana = { email: "dana@example.com", person: "Dana Kim" };
      await stage.given.theirOrders({
        orders: [
          { ...order("#1", "2027-03-02", [HOUSE, 2, 3600]), ...dana },
          { ...order("#2", "2027-04-08", [GUJI, 1, 2200]), ...dana },
          { ...order("#3", "2027-04-09", [GUJI, 1, 2200]), email: "omar@example.com", person: "Omar" },
        ],
      });
      await connect("shopify", { people: true });
      await stage.settle();
      await lookOnce();
    });
    const people = async () => (await ana.call(listOwnCustomers, { params })).people.map((p) => p.email);

    it("asks what is known: the owner looks, and answers them", async () => {
      const { person } = await ana.call(whatIsKnown, { params, body: { email: " Dana@Example.com " } });
      expect(person).toEqual({
        name: "Dana Kim",
        email: DANA,
        firstOn: "2027-03-02",
        lastOn: "2027-04-08",
        orders: 2,
        cents: 5800,
        bought: [GUJI, HOUSE],
      });
      expect(
        (await ana.call(whatIsKnown, { params, body: { email: "nobody@example.com" } })).person,
      ).toBeNull();
      for (const [who, status] of [
        ["jamie", 403],
        ["theo", 404],
      ] as const) {
        const other = await stage.team(who);
        expect((await other.ask(whatIsKnown, { params, body: { email: DANA } })).status, who).toBe(status);
        expect((await other.ask(forgetCustomer, { params, body: { email: DANA } })).status, who).toBe(status);
      }
    });
    it("wants to be forgotten: the name goes, the sums stay", async () => {
      const before = await place("website");
      await ana.call(forgetCustomer, { params, body: { email: DANA } });
      expect(await people()).toEqual(["omar@example.com"]);
      expect(await place("website")).toEqual(before);
    });
    it("and so does the name in an order that still waits", async () => {
      await stage.given.theirOrders({
        orders: [
          { ...order("#4", "2027-04-10", ["Something new", 1, 900]), email: DANA, person: "Dana Kim" },
        ],
      });
      await at("2027-04-15T15:12:00Z");
      await ana.call(forgetCustomer, { params, body: { email: DANA } });
      const rows = await stage.world.db.selectFrom("business_file").select("sheet").execute();
      expect(JSON.stringify(rows)).toContain("Something new");
      expect(JSON.stringify(rows)).not.toMatch(/dana/i);
    });
  });

  describe("the bank", () => {
    const bank = () => ana.call(getBankPage, { params });
    const april = async () => (await ana.call(getCosts, { params, query: { month: "2027-04" } })).payments;
    const open = async (by = ana, signIn = true) => {
      const { pass, browserSecret } = await by.call(askBank, { params });
      if (signIn) stage.outside.bankFeed.signedIn(browserSecret);
      return by.ask(finishBank, { params, body: { pass } });
    };
    beforeEach(async () => {
      await stage.given.theirBank({
        balance: 1_842_050,
        lines: [
          ["t1", "2027-04-12", -45_120, "ROYAL COFFEE INC ACH DEBIT 041227 000931"],
          ["t2", "2027-04-13", -8_900, "ULINE *SHIP SUPPLIES 800-295-5510"],
          ["t3", "2027-04-13", 120_000, "EIGHT BLOCKS PAYOUT"],
          ["t4", "2027-03-30", -39_900, "ROYAL COFFEE INC ACH DEBIT 033027 000877"],
          ["t5", "2027-04-14", -31_000, "CHASE CREDIT CRD AUTOPAY 0414"],
        ],
      });
    });

    it("asks once what a payment was for, and knows it from then on", async () => {
      expect((await open()).body).toEqual({ accounts: 1 });
      await stage.settle();
      const page = await bank();
      expect(page).toMatchObject({
        accounts: [
          { name: "First Bank, Business Checking, ending 4412", lastAt: "2027-04-15T14:12:00.000Z" },
        ],
        balance: { on: "2027-04-15", cents: 1_842_050 },
      });
      // What came in is no cost, and the other pages know it already.
      expect(page.payments.map((p) => [p.name, p.cents, p.guess, p.also])).toEqual([
        ["Chase Crd", 31_000, "leave_out", 0],
        ["Uline Ship Supplies", 8_900, null, 0],
        ["Royal Coffee", 45_120, null, 1],
        ["Royal Coffee", 39_900, null, 1],
      ]);
      expect((await ana.call(getCosts, { params, query: {} })).bankWaits).toBe(4);

      const royal = page.payments[2]?.id ?? "";
      expect(
        await ana.call(explainPayment, { params: { ...params, id: royal }, body: { as: "green" } }),
      ).toEqual({
        also: 1,
        askYears: null,
      });
      expect(await april()).toMatchObject([
        { paidTo: "Royal Coffee", category: "green", cents: 45_120, on: "2027-04-12" },
      ]);
      const card = page.payments[0]?.id ?? "";
      await ana.call(explainPayment, { params: { ...params, id: card }, body: { as: "leave_out" } });
      expect((await bank()).payments.map((p) => p.name)).toEqual(["Uline Ship Supplies"]);
      // Said once, and nobody has to say it again.
      await stage.given.theirBank({
        lines: [
          ["t6", "2027-04-15", -50_000, "ROYAL COFFEE INC ACH DEBIT 041527 001044"],
          ["t7", "2027-04-15", -20_000, "CHASE CREDIT CRD AUTOPAY 0515"],
        ],
      });
      await at("2027-04-15T15:12:00Z");
      expect((await bank()).payments.map((p) => p.name)).toEqual(["Uline Ship Supplies"]);
      expect((await april()).map((p) => p.cents)).toEqual([50_000, 45_120]);
      const again = await ana.ask(explainPayment, {
        params: { ...params, id: royal },
        body: { as: "green" },
      });
      expect(again.code).toBe("changed_meanwhile");
    });

    it("a check says nothing about the next one, and a machine asks how long it lasts", async () => {
      await stage.given.theirBank({
        lines: [
          ["c1", "2027-04-09", -4_000, "CHECK 1042"],
          ["c2", "2027-04-10", -6_000, "CHECK 1043"],
          ["m1", "2027-04-07", -890_000, "MILL CITY ROASTERS WEB PMT"],
          ["m2", "2027-04-08", -12_000, "MILL CITY ROASTERS WEB PMT"],
        ],
      });
      await open();
      await stage.settle();
      const { payments } = await bank();
      const of = (cents: number) => payments.find((p) => p.cents === cents);
      expect([of(4_000)?.name, of(4_000)?.also]).toEqual(["CHECK 1042", 0]);
      await ana.call(explainPayment, {
        params: { ...params, id: of(4_000)?.id ?? "" },
        body: { as: "cleaning" },
      });
      expect((await bank()).payments.map((p) => p.name)).toContain("CHECK 1043");

      const machine = await ana.call(explainPayment, {
        params: { ...params, id: of(890_000)?.id ?? "" },
        body: { as: "equipment" },
      });
      expect(machine.also).toBe(0);
      expect(await ana.call(getCost, { params: { ...params, id: machine.askYears ?? "" } })).toMatchObject({
        paidTo: "Mill City Roasters",
        category: "equipment",
        lastsYears: null,
      });
      // The next payment to them can be for a repair.
      expect((await bank()).payments.map((p) => p.cents)).toContain(12_000);
    });

    it("finds a payment that stands among the costs already, and does not count it twice", async () => {
      await ana.call(saveCost, {
        params,
        body: {
          id: null,
          paidOn: "2027-04-12",
          paidTo: "Uline",
          category: "bags_labels",
          cents: 8_900,
          note: null,
          lastsYears: null,
          regularId: null,
          receiptId: null,
        },
      });
      const before = await april();
      await open();
      await stage.settle();
      expect((await bank()).payments.map((p) => p.name)).not.toContain("Uline Ship Supplies");
      expect(await april()).toEqual(before);
    });

    it("two accounts are one sum, and a closed window connects nothing", async () => {
      expect((await open(ana, false)).body).toEqual({ accounts: 0 });
      expect((await sources()).connected).toEqual([]);
      await stage.given.theirBank({ account: "bank_2", balance: 100_000, picks: ["bank_1", "bank_2"] });
      expect((await open()).body).toEqual({ accounts: 2 });
      await stage.settle();
      expect((await bank()).balance).toEqual({ on: "2027-04-15", cents: 1_942_050 });
    });

    it("after another sign-in the account has a new number, and its payments stay as they were", async () => {
      await open();
      await stage.settle();
      for (const p of (await bank()).payments)
        await ana.ask(explainPayment, { params: { ...params, id: p.id }, body: { as: "other" } });
      const before = await april();
      await stage.given.theirBank({ now: "out" });
      await at("2027-04-15T15:12:00Z");
      expect((await only()).trouble).toMatchObject({ why: "signed_out" });
      const [mail] = (await stage.given.mails({ to: ANA })).filter((m) => m.template === "source_stopped");
      expect(mail?.subject).toBe("Your bank wants you to sign in again");

      await stage.given.theirBank({
        account: "bank_9",
        name: "First Bank, Business Checking, ending 4412",
        picks: ["bank_9"],
        lines: [
          ["n1", "2027-04-12", -45_120, "ROYAL COFFEE INC ACH DEBIT 041227 000931"],
          ["n2", "2027-04-13", -8_900, "ULINE *SHIP SUPPLIES 800-295-5510"],
          ["n5", "2027-04-14", -31_000, "CHASE CREDIT CRD AUTOPAY 0414"],
          ["n8", "2027-04-15", -1_250, "ACE HARDWARE 0415"],
        ],
      });
      await open();
      await stage.settle();
      expect(await only()).toMatchObject({ trouble: null });
      expect((await bank()).payments.map((p) => p.name)).toEqual(["Ace Hardware"]);
      expect(await april()).toEqual(before);
    });

    it("a pass is for one person and one shop", async () => {
      const { pass, browserSecret } = await ana.call(askBank, { params });
      stage.outside.bankFeed.signedIn(browserSecret);
      const mia = await stage.team("mia");
      expect((await mia.ask(finishBank, { params, body: { pass } })).status).toBe(404);
      const theo = await stage.team("theo");
      expect(
        (await theo.ask(finishBank, { params: { shop: "cedar-and-sons" }, body: { pass } })).status,
      ).toBe(404);
    });
  });
});
