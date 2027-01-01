import {
  addCoffee,
  countDayAgain,
  excuseDay,
  follow,
  getCoffee,
  getNews,
  getOurQuality,
  getRoaster,
  getScorecard,
  home,
  listCoffees,
  listCustomers,
  sendNews,
  setEmailTopic,
  takeCustomers,
  takeNewsBack,
  testNews,
} from "@eightblocks/contracts";
import { sql } from "kysely";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { adminUrl, type Browser, type StageForTest, startStage } from "./harness";

// Who buys at a shop, a few words to its followers, and its scorecard (Web 13.1 to 13.3). Today is Thursday, April 15, 2027,
// 9:12 am. Ana owns Blue Door, Jamie works at its counter.

const shop = "blue-door";
const GUJI = "ethiopia-guji-hambela";
const RWANDA = "rwanda-nyamasheke";

describe.skipIf(!adminUrl)("a shop and its customers", () => {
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
  const templates = async (to: string) => (await stage.given.mails({ to })).map((m) => m.template).reverse();
  const mail = async (to: string, template: string) => {
    const found = (await stage.given.mails({ to })).find((m) => m.template === template);
    if (!found) throw new Error(`No ${template} to ${to}`);
    return found;
  };

  // ---- 13.1 --------------------------------------------------------------------------------------

  it("lists who bought, whoever came most often first, with an address only for its own people", async () => {
    const past = stage.given.pastOrders.bind(stage.given);
    for (const daysAgo of [60, 50, 40, 30, 20])
      await past({
        shop,
        coffee: GUJI,
        daysAgo,
        email: "hana@example.com",
        name: "Hana Lindqvist",
        cameFrom: "roastery_qr",
      });
    await past({ shop, coffee: RWANDA, daysAgo: 6, email: "hana@example.com", name: "Hana Lindqvist" });
    await past({
      shop,
      coffee: RWANDA,
      daysAgo: 5,
      count: 4,
      email: "tomas@example.com",
      name: "Tomás García",
    });
    await past({
      shop,
      coffee: GUJI,
      daysAgo: 48,
      email: "iris@example.com",
      name: "Iris Dahl",
      cameFrom: "roastery_list",
    });
    // Somebody who took their money back never bought here, and another shop is none of their business.
    await past({
      shop,
      coffee: GUJI,
      daysAgo: 3,
      cancelled: 1,
      email: "gone@example.com",
      name: "Gone Again",
    });
    await past({
      shop: "cedar-and-sons",
      coffee: "peru-san-ignacio",
      daysAgo: 3,
      email: "cedar@example.com",
    });

    const list = (
      query: Partial<{ show: "all" | "regulars" | "away" | "yours" | "ours"; from: number }> = {},
    ) => ana.call(listCustomers, { params: { shop }, query });
    const all = await list();
    expect(all.counts).toEqual({ all: 3, regulars: 1, away: 1, yours: 2, ours: 1 });
    expect(all.customers).toEqual([
      expect.objectContaining({
        name: "Hana Lindqvist",
        cameFrom: "qr",
        orders: 6,
        lastOn: "2027-04-09",
        usually: "Ethiopia Guji Hambela",
        email: "hana@example.com",
        everyWeeks: null,
      }),
      // Four bags on one day are no regular customer, and we do not say where to write.
      expect.objectContaining({ name: "Tomás García", cameFrom: "eightblocks", orders: 4, email: null }),
      expect.objectContaining({ name: "Iris Dahl", cameFrom: "list", orders: 1, email: "iris@example.com" }),
    ]);
    const names = async (show: "regulars" | "away" | "yours" | "ours") =>
      (await list({ show })).customers.map((c) => c.name.split(" ")[0]);
    expect(await names("regulars")).toEqual(["Hana"]);
    expect(await names("away")).toEqual(["Iris"]);
    expect(await names("yours")).toEqual(["Hana", "Iris"]);
    expect(await names("ours")).toEqual(["Tomás"]);

    const { customers } = await ana.call(takeCustomers, { params: { shop } });
    expect(customers.map((c) => c.email)).toEqual(["hana@example.com", "iris@example.com"]);
    // Not for the counter, and not for another shop.
    const jamie = await stage.team("jamie");
    expect((await jamie.ask(listCustomers, { params: { shop }, query: {} })).status).toBeGreaterThan(400);
    const theo = await stage.team("theo");
    expect((await theo.ask(takeCustomers, { params: { shop } })).status).toBeGreaterThan(400);
  });

  it("knows an account and a guest with the same address as one person, and shows fifty at a time", async () => {
    const dana = await stage.customer();
    await stage.given.order({ email: dana.email, lines: [{ coffee: `${shop}/${GUJI}` }] });
    await stage.given.pastOrders({ shop, coffee: GUJI, daysAgo: 9, email: dana.email.toUpperCase() });
    await stage.given.pastOrders({ shop, coffee: GUJI, daysAgo: 9, count: 60 });
    const first = await ana.call(listCustomers, { params: { shop }, query: {} });
    expect(first.counts.all).toBe(61);
    expect(first.customers[0]).toMatchObject({ orders: 2 });
    expect(first.customers).toHaveLength(50);
    expect(first.next).toBe(50);
    const second = await ana.call(listCustomers, { params: { shop }, query: { from: 50 } });
    expect(second.customers).toHaveLength(11);
    expect(second.next).toBeNull();
  });

  // ---- 13.2 --------------------------------------------------------------------------------------

  const guji = async () => {
    const { coffees } = await ana.call(getNews, { params: { shop } });
    return coffees.find((c) => c.name === "Ethiopia Guji Hambela")?.id ?? "";
  };

  it("sends a few words at eight the next morning, to followers who want them, and to nobody twice", async () => {
    const dana = await stage.customer();
    const lee = await stage.customer("Lee Park");
    const sam = await stage.customer("Sam Lee");
    for (const p of [dana, lee, sam]) await p.browser.call(follow, { params: { shop } });
    await sam.browser.call(setEmailTopic, { params: { topic: "new_coffee" }, body: { on: false } });
    const page = () => ana.call(getNews, { params: { shop } });
    expect(await page()).toMatchObject({ readers: 2, goesOutOn: "2027-04-16", mayWriteAt: null, news: [] });

    const wish = {
      about: "new_coffee" as const,
      coffeeId: await guji(),
      body: "Same farm as last year, washed this time. Cleaner, more lemon.",
    };
    // A test goes to nobody else.
    await ana.call(testNews, { params: { shop }, body: wish });
    await stage.settle();
    const test = await mail("ana@bluedoorroasters.example", "shop_words");
    expect(test.subject).toBe("Test: A new coffee at Blue Door");
    expect(test.text).toContain("Cleaner, more lemon.");
    expect(await templates(dana.email)).not.toContain("shop_words");

    await ana.call(sendNews, { params: { shop }, body: wish });
    const [waits] = (await page()).news;
    expect(waits).toMatchObject({ waits: true, people: 0, coffee: "Ethiopia Guji Hambela" });
    await stage.given.clock({ to: "2027-04-16T13:05:00Z" });
    const got = await mail(dana.email, "shop_words");
    expect(got.subject).toBe("A new coffee at Blue Door");
    expect(got.text).toContain("You follow Blue Door Roasters.");
    expect(got.stopUrl).toBeDefined();
    expect(await templates(lee.email)).toContain("shop_words");
    expect(await templates(sam.email)).not.toContain("shop_words");
    expect((await page()).news[0]).toMatchObject({ waits: false, people: 2 });
    const id = waits?.id ?? "";
    expect(await ana.ask(takeNewsBack, { params: { shop, id } })).toMatchObject({ code: "too_late" });

    // Whoever follows them from the next day on gets it as well, because it is still news.
    const late = await stage.customer("Rae Lind");
    await late.browser.call(follow, { params: { shop } });
    await stage.given.clock({ to: "2027-04-17T13:05:00Z" });
    expect(await templates(late.email)).toContain("shop_words");
    expect((await templates(dana.email)).filter((t) => t === "shop_words")).toHaveLength(1);
    expect((await page()).news[0]?.people).toBe(3);
  });

  it("lets a shop write twice in thirty days, never leads elsewhere, and can be taken back until it goes out", async () => {
    const body = "We are closed for a week and back on Tuesday.";
    const send = (text = body) =>
      ana.ask(sendNews, { params: { shop }, body: { about: "closed_days", coffeeId: null, body: text } });
    expect(await send("Buy it on bluedoor.com instead")).toMatchObject({
      code: "invalid_request",
      details: { why: "leads_elsewhere" },
    });
    expect(
      await ana.ask(sendNews, { params: { shop }, body: { about: "new_coffee", coffeeId: null, body } }),
    ).toMatchObject({ details: { why: "no_coffee" } });
    expect((await send()).status).toBe(200);
    const [first] = (await ana.call(getNews, { params: { shop } })).news;
    await ana.call(takeNewsBack, { params: { shop, id: first?.id ?? "" } });
    expect((await send()).status).toBe(200);
    expect((await send()).status).toBe(200);
    expect(await send()).toMatchObject({ code: "too_often" });
    const { mayWriteAt, news } = await ana.call(getNews, { params: { shop } });
    expect(mayWriteAt).toBe("2027-05-15T14:12:00.000Z");
    expect(news).toHaveLength(2);
    const jamie = await stage.team("jamie");
    expect(
      (await jamie.ask(sendNews, { params: { shop }, body: { about: "closed_days", coffeeId: null, body } }))
        .status,
    ).toBeGreaterThan(400);
  });

  it("does not say the same coffee again by itself, and gives way to a roast that closes today", async () => {
    const dana = await stage.customer();
    await dana.browser.call(follow, { params: { shop } });
    // Blue Door roasts on Tuesday and closes on Monday evening. On Monday morning that goes first.
    await stage.given.clock({ to: "2027-04-18T16:00:00Z" });
    await ana.call(sendNews, {
      params: { shop },
      body: { about: "just_roasted", coffeeId: await guji(), body: "Fresh from the roaster." },
    });
    await stage.given.clock({ to: "2027-04-19T13:05:00Z" });
    expect(await templates(dana.email)).toContain("roast_day");
    expect(await templates(dana.email)).not.toContain("shop_words");
    await stage.given.clock({ to: "2027-04-20T13:05:00Z" });
    expect(await templates(dana.email)).toContain("shop_words");
  });

  // ---- 13.3 --------------------------------------------------------------------------------------

  const card = (b = ana) => b.call(getScorecard, { params: { shop } });

  it("says nothing before there are twenty orders", async () => {
    await stage.given.pastOrders({ shop, coffee: GUJI, daysAgo: 5, count: 19, late: 9 });
    expect(await card()).toMatchObject({
      orders: 19,
      counts: false,
      standing: "too_new",
      stands: "with_others",
    });
    const jamie = await stage.team("jamie");
    expect((await jamie.ask(getScorecard, { params: { shop } })).status).toBeGreaterThan(400);
  });

  it("counts late ones, cancelled ones and mistakes, and warns at the first miss", async () => {
    await stage.given.pastOrders({ shop, coffee: GUJI, daysAgo: 5, count: 32, late: 1, wrong: 1 });
    expect(await card()).toMatchObject({
      from: "2027-03-16",
      until: "2027-04-14",
      orders: 32,
      standing: "good",
      isEarly: true,
      onTime: { goal: 9500, share: 9688, met: true, late: [expect.stringMatching(/^EB-/)] },
      cancelled: { goal: 250, share: 0, met: true, orders: [] },
      mistakes: { goal: 200, share: 313, met: true, what: [{ kind: "wrong_grind" }] },
      answers: { goal: 9000, share: null, met: true, asked: 0, withinHours: 24, minutes: null },
    });
    await stage.given.pastOrders({ shop, coffee: GUJI, daysAgo: 4, count: 10, cancelled: 3 });
    expect(await card()).toMatchObject({ standing: "warned", cancelled: { met: false } });
    // The night counts, and the owner hears it once.
    await stage.given.clock({ to: "2027-04-16T09:06:00Z" });
    await stage.given.clock({ to: "2027-04-16T13:06:00Z" });
    const to = "ana@bluedoorroasters.example";
    const got = await mail(to, "scorecard");
    expect(got.subject).toBe("One goal of your scorecard is missed");
    expect(got.text).toContain("Orders you cancelled: 7.1%. The goal is 2.5% or less.");
    await stage.given.clock({ to: "2027-04-17T13:06:00Z" });
    expect((await templates(to)).filter((t) => t === "scorecard")).toHaveLength(1);
  });

  it("does not count a day with a storm", async () => {
    await stage.given.pastOrders({ shop, coffee: GUJI, daysAgo: 5, count: 24, late: 4 });
    await stage.given.pastOrders({ shop, coffee: GUJI, daysAgo: 8, count: 24 });
    expect((await card()).standing).toBe("warned");
    const mike = await stage.us("mike");
    const city = "chicago";
    // They were placed on April 10 at 9:12 am and promised for the same day.
    const day = "2027-04-10";
    await mike.call(excuseDay, {
      params: { city, day },
      body: { why: "storm", because: "Two feet of snow, nobody could get to work" },
    });
    expect(await card()).toMatchObject({ orders: 24, standing: "good", onTime: { late: [] } });
    const q = await mike.call(getOurQuality, {});
    expect(q.excused).toEqual([{ city, day, why: "storm" }]);
    await mike.call(countDayAgain, { params: { city, day } });
    expect((await card()).standing).toBe("warned");
    const far = await mike.ask(excuseDay, {
      params: { city, day: "2026-12-24" },
      body: { why: "storm", because: "Long ago" },
    });
    expect(far).toMatchObject({ code: "invalid_request" });
  });

  it("calls the first shops of a city, and changes nothing by itself", async () => {
    for (const daysAgo of [5, 35])
      await stage.given.pastOrders({ shop, coffee: GUJI, daysAgo, count: 24, late: 4 });
    await stage.given.clock({ to: "2027-04-16T09:06:00Z" });
    expect(await card()).toMatchObject({ standing: "behind", stands: "with_others", isEarly: true });
    const rang = stage.outside.alarm.rang.map((a) => a.title);
    expect(rang).toContain("Call Blue Door Roasters");
    expect(await templates("ana@bluedoorroasters.example")).not.toContain("scorecard");
  });

  it("puts it behind the others after two months, and shows it only to its own customers after three", async () => {
    await stage.given.otherShops({ count: 10 });
    for (const daysAgo of [5, 35])
      await stage.given.pastOrders({ shop, coffee: GUJI, daysAgo, count: 24, late: 4 });
    const visitor = stage.browser();
    const shops = async (b = visitor) =>
      (await b.call(listCoffees, { query: { market: "chicago", count: 60 } })).coffees.map(
        (c) => c.shop.slug,
      );
    /** The first coffee of Blue Door stands after the last one of everybody else. */
    const isLast = (all: string[]) => all.indexOf(shop) > all.findLastIndex((s) => s !== shop);
    expect(isLast(await shops())).toBe(false);
    await stage.given.clock({ to: "2027-04-16T09:06:00Z" });
    await stage.given.clock({ to: "2027-04-16T13:06:00Z" });
    const to = "ana@bluedoorroasters.example";
    expect((await mail(to, "scorecard")).subject).toBe("Your coffees stand behind the others for now");
    expect(isLast(await shops())).toBe(true);

    await stage.given.pastOrders({ shop, coffee: GUJI, daysAgo: 66, count: 24, late: 4 });
    const dana = await stage.customer();
    await dana.browser.call(follow, { params: { shop } });
    await stage.given.clock({ to: "2027-04-17T09:06:00Z" });
    expect(await card()).toMatchObject({ standing: "hidden", stands: "hidden", isEarly: false });
    expect(await shops()).not.toContain(shop);
    expect((await visitor.call(home, { query: {} })).roasts.map((r) => r.shop.slug)).not.toContain(shop);
    expect(await shops(dana.browser)).toContain(shop);
    // Its own page works as always, and so does the page of each coffee.
    const page = await visitor.call(getRoaster, { params: { shop }, query: {} });
    expect(page.ready.length + page.fromRoasts.length).toBeGreaterThan(2);
    const coffee = await visitor.call(getCoffee, { params: { shop, coffee: GUJI }, query: {} });
    expect(coffee).toMatchObject({ state: { is: "for_sale" } });
    expect(coffee.more.length).toBeGreaterThan(0);

    // The last thirty days are good again.
    await sql`update orders set ready_at = placed_at + interval '1 hour' where placed_at > now() - interval '400 years'
              and ready_at is not null`.execute(stage.world.db);
    await stage.given.clock({ to: "2027-04-18T13:06:00Z" });
    expect(await card()).toMatchObject({ standing: "good", stands: "with_others" });
    expect((await mail(to, "scorecard")).subject).toBe("Your coffees stand with the others again");
    expect(isLast(await shops())).toBe(false);
  });

  it("keeps the calls of this page apart from what the shop adds to its menu", async () => {
    // A new coffee without a price is no coffee for the news.
    await ana.call(addCoffee, { params: { shop }, body: { name: "Kenya Nyeri, not yet" } });
    const { coffees } = await ana.call(getNews, { params: { shop } });
    expect(coffees.map((c) => c.name)).not.toContain("Kenya Nyeri, not yet");
  });
});
