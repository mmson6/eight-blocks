import {
  type AnswerOf,
  askBank,
  askToConnect,
  bringFile,
  disconnect,
  dropFile,
  explainPayment,
  finishBank,
  finishConnecting,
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
  type StoreSource,
  saveCost,
} from "@hereabouts/contracts";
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
  /** "Connect", and the yes on the page of the other company. `how`: what comes back in the address. */
  const connect = async (
    source: StoreSource,
    o: {
      readonly places?: readonly ("counter" | "website")[];
      readonly people?: boolean;
      readonly how?: Readonly<Record<string, string>>;
      readonly by?: Browser;
      readonly backBy?: Browser;
      readonly wait?: string;
    } = {},
  ) => {
    const by = o.by ?? ana;
    const asked = await by.ask(askToConnect, {
      params,
      body: {
        source,
        store: source === "shopify" ? "Blue-Door" : null,
        places: [...(o.places ?? [source === "shopify" ? "website" : "counter"])],
        people: o.people ?? false,
      },
    });
    if (asked.status !== 200) return asked;
    const there = new URL((asked.body as AnswerOf<typeof askToConnect>).url);
    if (o.wait) stage.outside.clock.set(o.wait);
    const query = {
      ...(o.how ?? { code: "ok" }),
      shop: there.searchParams.get("store") ?? "",
      state: there.searchParams.get("state") ?? "",
      hmac: "fake",
    };
    return (o.backBy ?? by).ask(finishConnecting, { params: { source }, body: { query } });
  };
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
        canConnect: { shopify: true, square: true, bank: true },
      });
      const { status, body } = await connect("shopify");
      expect([status, body]).toEqual([200, { shop: "blue-door" }]);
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

  describe("a yes that is none", () => {
    it("says no there, comes back too late, or is somebody else", async () => {
      const no = await connect("shopify", { how: { error: "access_denied" } });
      expect([no.code, no.details]).toEqual(["invalid_request", { why: "said_no" }]);
      const late = await connect("shopify", { wait: "2027-04-15T14:33:00Z" });
      expect(late.code).toBe("code_ended");
      const other = await connect("shopify", { backBy: await stage.team("theo") });
      expect(other.status).toBe(404);
      expect((await sources()).connected).toEqual([]);
    });
    it("an address that is no store of theirs", async () => {
      const wrong = await ana.ask(askToConnect, {
        params,
        body: { source: "shopify", store: "bluedoorroasters.com", places: ["website"], people: false },
      });
      expect([wrong.code, wrong.details]).toEqual(["invalid_request", { field: "store" }]);
    });
    it("staff and an accountant cannot, and nobody can as long as we have no app there", async () => {
      expect((await connect("shopify", { by: await stage.team("jamie") })).status).toBe(403);
      await stage.given.cannotConnect();
      expect((await sources()).canConnect).toEqual({ shopify: false, square: false, bank: false });
      expect((await connect("shopify")).status).toBe(404);
      expect((await ana.ask(askBank, { params })).status).toBe(404);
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
      await stage.settle();
      expect(await only()).toMatchObject({ trouble: null, waits: [] });
      expect(await place("website")).toMatchObject({ cents: 5400 });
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
    expect(row?.sealed).not.toContain("key_1");
    expect(stage.app.secrets.unseal(row?.sealed ?? "")).toContain("key_1");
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

  describe("what Shopify passes on about customers", () => {
    const tell = (topic: string, news: object, signature = "fake") =>
      stage.browser().raw({
        method: "POST",
        url: "/v1/shop/webhooks/shopify",
        body: { store: STORE, ...news },
        headers: { "x-shopify-topic": topic, "x-shopify-hmac-sha256": signature },
      });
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

    it("one asks what is known: the owner gets it, to answer them", async () => {
      expect((await tell("customers/data_request", { email: "dana@example.com" })).statusCode).toBe(200);
      await stage.settle();
      const [mail] = (await stage.given.mails({ to: ANA })).filter((m) => m.template === "customer_asks");
      expect(mail?.subject).toBe("A customer of your store asks what you know about them");
      expect(mail?.text).toContain("2, from Tue, Mar 2, 2027 to Thu, Apr 8, 2027");
      expect(mail?.text).toContain("$58.00");
      expect(mail?.text).toContain(`${GUJI}, ${HOUSE}`);
      expect(await stage.mailsTo(MIA)).not.toContain("customer_asks");
      // Their address does not stay in our list of things to do.
      const rows = await stage.world.db.selectFrom("outbox").select("payload").execute();
      expect(JSON.stringify(rows)).not.toContain("dana@example.com");
    });
    it("one wants to be forgotten: the name goes, the sums stay", async () => {
      const before = await place("website");
      expect((await tell("customers/redact", { email: "dana@example.com" })).statusCode).toBe(200);
      expect(await people()).toEqual(["omar@example.com"]);
      expect(await place("website")).toEqual(before);
    });
    it("a name in an order that still waits goes, too", async () => {
      await stage.given.theirOrders({
        orders: [
          {
            ...order("#4", "2027-04-10", ["Something new", 1, 900]),
            email: "dana@example.com",
            person: "Dana Kim",
          },
        ],
      });
      await at("2027-04-15T15:12:00Z");
      await tell("customers/redact", { email: "dana@example.com" });
      const rows = await stage.world.db.selectFrom("business_file").select("sheet").execute();
      expect(JSON.stringify(rows)).toContain("Something new");
      expect(JSON.stringify(rows)).not.toMatch(/dana/i);
    });
    it("the store has thrown our app out: everybody from there goes, and the connection ends", async () => {
      expect((await tell("shop/redact", {})).statusCode).toBe(200);
      expect(await people()).toEqual([]);
      expect((await sources()).connected).toEqual([]);
      expect(await place("website")).toMatchObject({ cents: 4400 });
    });
    it("nobody else can say that", async () => {
      expect((await tell("customers/redact", { email: "dana@example.com" }, "wrong")).statusCode).toBe(401);
      expect(await people()).toHaveLength(2);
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
          ["t3", "2027-04-13", 120_000, "HEREABOUTS PAYOUT"],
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
