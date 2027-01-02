import {
  type AnswerOf,
  bringFile,
  dropFile,
  getBeans,
  getFirstAnswer,
  getHow,
  getNumbersFile,
  getRoastLog,
  getSales,
  getSalesTax,
  getScale,
  getShopCosts,
  getSources,
  getStart,
  getTypedWeek,
  getWeek,
  listShopCoffees,
  saveBeans,
  saveBlend,
  saveNumbersSetting,
  saveRates,
  saveShopCosts,
  saveTypedWeek,
  setFileColumns,
  soldNothing,
  taxFiled,
  wouldLike,
} from "@eightblocks/contracts";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { adminUrl, type Browser, type StageForTest, startStage } from "./harness";

// From nothing to the first answer: what a shop types, and the files it sends (Web 18.1 to 18.12). Over HTTP and on a
// real database. Today is Thursday, April 15, 2027, so last week is April 5 to 11.

const params = { shop: "blue-door" };
const LAST_WEEK = "2027-04-05";
type Week = NonNullable<AnswerOf<typeof getWeek>["page"]>;

describe.skipIf(!adminUrl)("the numbers of a shop that begins", () => {
  let stage: StageForTest;
  let ana: Browser;
  beforeEach(async () => {
    stage = await startStage();
    const { person } = await stage.given.signedIn({ email: "ana@bluedoorroasters.example" });
    ana = await stage.browser().signIn(person);
  });
  afterEach(async () => {
    expect(stage.problems).toEqual([]);
    await stage.close();
  });

  const week = async (of?: string): Promise<Week> => {
    const { page } = await ana.call(getWeek, { params, query: of ? { week: of } : {} });
    if (!page) throw new Error("There is no week yet");
    return page;
  };
  /** Where the sales of a week came from, and what they cost. */
  const how = async (of?: string) => ana.call(getHow, { params, query: of ? { week: of } : {} });
  const place = async (name: string, of?: string) => (await how(of)).places.find((p) => p.place === name);
  const type = (places: Record<string, number>, more: Record<string, unknown> = {}, of = LAST_WEEK) =>
    ana.ask(saveTypedWeek, { params: { ...params, week: of }, body: { places, ...more } });
  /** Every coffee costs the same green and loses the same, so that the sums can be done on paper. */
  const beans = async () => {
    const { coffees } = await ana.call(getBeans, { params });
    await ana.call(saveBeans, {
      params,
      body: {
        coffees: coffees.map((c) => ({ id: c.id, lossBps: 1500, centsPerLb: 540 })),
        lots: [],
        packaging: [{ grams: 340, cents: 70 }],
      },
    });
  };
  const rent = () =>
    ana.call(saveShopCosts, {
      params,
      body: {
        rows: [
          { category: "rent", cents: 240_000, every: "month" },
          { category: "wages", cents: 36_000, every: "week" },
        ],
      },
    });
  const send = async (
    kind: "shopify" | "square" | "roasts",
    from: string,
    until: string,
    o: { also?: [string, number][]; place?: "website" | "counter" | "wholesale"; by?: Browser } = {},
  ) => {
    const { text } = await stage.given.file({ kind, from, until, ...(o.also ? { also: o.also } : {}) });
    return sendText(
      text,
      kind === "roasts" ? null : (o.place ?? (kind === "square" ? "counter" : "website")),
    );
  };
  const sendText = async (
    text: string | Buffer,
    at: "website" | "counter" | "wholesale" | null,
    name = "a.csv",
  ) => {
    const answer = await ana.send(
      `/v1/roaster/blue-door/numbers/files?kind=${at ? "sales" : "roast_log"}&name=${name}${at ? `&place=${at}` : ""}`,
      typeof text === "string" ? Buffer.from(text) : text,
      "application/octet-stream",
    );
    return {
      status: answer.statusCode,
      body: answer.json() as { id: string; error?: { code: string; details: { why?: string } } },
    };
  };
  const look = async (id: string) => {
    const f = await ana.call(getNumbersFile, { params: { ...params, id } });
    if (!f.look) throw new Error("The file is in already");
    return { ...f, look: f.look };
  };

  it("gives a first answer after three short steps, and it can be done on paper", async () => {
    expect(await ana.call(getStart, { params })).toMatchObject({ started: false, done: false, coffees: 6 });
    expect((await ana.call(getWeek, { params, query: {} })).page).toBeNull();
    expect((await ana.call(getFirstAnswer, { params })).answer).toBeNull();

    // Nobody typed a price yet: we say so and do not guess one.
    const before = await ana.call(getBeans, { params });
    expect(before.coffees.map((c) => [c.name, c.beans, c.lossBps, c.lossFrom])).toContainEqual([
      "House Espresso",
      null,
      2000,
      "usual",
    ]);
    expect(before.sizes).toEqual([
      { grams: 340, label: "12 oz", cents: 70, isUsual: true },
      { grams: 907, label: "2 lb", cents: 100, isUsual: true },
    ]);
    await beans();
    const after = await ana.call(getBeans, { params });
    // 340 g are 0.7496 lb. With a loss of 15% that is 0.8818 lb of green, at $5.40.
    expect(after.coffees.map((c) => Math.round(c.beans ?? 0))).toEqual([476, 476, 476, 476, 476, 476]);
    expect(after.lots).toHaveLength(6);
    expect(after.sizes[0]).toMatchObject({ cents: 70, isUsual: false });
    expect(await ana.call(getStart, { params })).toMatchObject({ beans: true, shop: false, sales: false });

    await rent();
    expect((await ana.call(getShopCosts, { params })).rows.slice(0, 3)).toMatchObject([
      { category: "rent", cents: 240_000 },
      { category: "wages", cents: 36_000 },
      { category: "power_gas", cents: null },
    ]);
    expect((await type({ counter: 180_000 })).status).toBe(200);
    expect(await ana.call(getStart, { params })).toMatchObject({ done: true, sales: true });

    const { coffees } = await ana.call(listShopCoffees, { params });
    const listed = coffees.reduce((n, c) => n + (c.sizes[0]?.cents ?? 0), 0);
    // One bag of each coffee brings `listed`. So many bags are in $1,800:
    const bags = (180_000 * 6) / listed;
    const cards = 180_000 * 0.026 + (bags / 1.3) * 15;
    const shop = ((240_000 * 12) / 365) * 7 + 36_000;
    const kept = 180_000 - bags * (476.2 + 70) - cards - shop;
    const w = await week();
    expect(w.sales).toBe(180_000);
    expect(Math.abs(w.kept - kept)).toBeLessThan(60);
    expect(w).toMatchObject({ about: true, complete: true, missing: [], from: LAST_WEEK, isLast: true });
    expect(await place("counter")).toMatchObject({ how: "typed", cents: 180_000 });
    const { answer } = await ana.call(getFirstAnswer, { params });
    expect(answer).toMatchObject({ kept: w.kept, went: w.went });
    expect([w.title, answer?.title]).toEqual([
      `You kept $${Math.round(w.kept / 100)} last week`,
      `You kept about $${Math.round(w.kept / 100)} last week`,
    ]);
  });

  it("shows whole dollars that add up, whatever was typed", async () => {
    await beans();
    await rent();
    await type({ counter: 181_357, website: 70_111, wholesale: 53_003 });
    const w = await week();
    // What stands on the page: sales, less the costs, are what was kept.
    const went = Object.fromEntries(w.went.map((x) => [x.what, x.dollars]));
    const costs = w.went.filter((x) => x.what !== "sales" && x.what !== "kept");
    expect(went.sales).toBe(Math.round(w.sales / 100));
    expect((went.sales ?? 0) - costs.reduce((n, x) => n + x.dollars, 0)).toBe(went.kept);
    expect((await how()).places.reduce((n, p) => n + p.cents, 0)).toBe(w.sales);
  });

  it("asks once when a number looks like a slip, and never saves half of it", async () => {
    await beans();
    for (const [from, cents] of [
      ["2027-03-08", 175_000],
      ["2027-03-15", 182_000],
      ["2027-03-22", 178_000],
      ["2027-03-29", 181_000],
    ] as const)
      expect((await type({ counter: cents, website: 40_000 }, {}, from)).status).toBe(200);
    const typed = await type({ counter: 18_000, website: 41_000 });
    expect([typed.status, typed.code]).toEqual([409, "are_you_sure"]);
    expect(typed.details).toEqual({ odd: [{ place: "counter", typed: 18_000, usual: 179_000 }] });
    const empty = await ana.call(getTypedWeek, { params, query: {} });
    expect(empty.places.map((p) => p.cents)).toEqual([null, null, null]);

    expect((await type({ counter: 18_000, website: 41_000 }, { sure: true })).status).toBe(200);
    expect((await week()).sales).toBe(59_000);
    // The same number again is no news.
    expect((await type({ counter: 18_000 })).status).toBe(200);
  });

  it("takes only weeks that are over, and only whole ones", async () => {
    await beans();
    expect((await type({ counter: 1000 }, {}, "2027-04-12")).status).toBe(400);
    expect((await type({ counter: 1000 }, {}, "2027-04-07")).status).toBe(400);
    expect((await type({ counter: -5 })).status).toBe(400);
    const zero = await ana.ask(soldNothing, { params, body: { place: "counter", days: ["2027-04-15"] } });
    expect(zero.status).toBe(400);
  });

  it("keeps drinks on a line of their own", async () => {
    await beans();
    await rent();
    await type({ counter: 180_000 });
    const without = await week();
    await type({ counter: 180_000 }, { sellsDrinks: true, drinks: 512_000, drinksCostBps: 3000 });
    const w = await week();
    // The coffee sold as much as before. 70 cents of each dollar of drinks help to pay the rent.
    expect(w.sales).toBe(180_000);
    expect(w.kept - without.kept).toBe(358_400);
    expect(await ana.call(getTypedWeek, { params, query: {} })).toMatchObject({
      sellsDrinks: true,
      drinks: 512_000,
      drinksCostBps: 3000,
    });
  });

  it("makes a blend of green coffees, and its beans cost what they cost", async () => {
    await beans();
    const { coffees, lots } = await ana.call(getBeans, { params });
    const house = coffees.find((c) => c.name === "House Espresso");
    const brazil = lots.find((l) => l.name === "Brazil Cerrado");
    if (!house || !brazil) throw new Error("The sample has changed");
    const made = (parts: { lotId: string | null; name: string; percent: number }[]) =>
      ana.ask(saveBlend, { params: { ...params, id: house.id }, body: { parts } });
    expect((await made([{ lotId: brazil.id, name: "", percent: 90 }])).status).toBe(400);
    expect(
      (
        await made([
          { lotId: brazil.id, name: "", percent: 60 },
          { lotId: null, name: "Sumatra Mandheling", percent: 40 },
        ])
      ).status,
    ).toBe(200);
    const now = await ana.call(getBeans, { params });
    expect(now.coffees.find((c) => c.id === house.id)).toMatchObject({
      // One of the two has no price, so nobody knows what the beans cost.
      beans: null,
      parts: [
        { name: "Brazil Cerrado", percent: 60 },
        { name: "Sumatra Mandheling", percent: 40 },
      ],
    });
    const sumatra = now.lots.find((l) => l.name === "Sumatra Mandheling");
    await ana.call(saveBeans, {
      params,
      body: { coffees: [], lots: [{ id: sumatra?.id ?? "", centsPerLb: 640 }], packaging: [] },
    });
    // 0.8818 lb at 60% of $5.40 and 40% of $6.40.
    const priced = await ana.call(getBeans, { params });
    expect(Math.round(priced.coffees.find((c) => c.id === house.id)?.beans ?? 0)).toBe(511);
  });

  it("reads the file of a store once, asks what it does not know, and remembers it", async () => {
    await beans();
    await type({ website: 9_900 }, {}, "2027-03-29");
    const { body } = await send("shopify", "2027-03-29", "2027-04-04", { also: [["Staff Pick 12oz", 20]] });
    const f = await look(body.id);
    expect(f).toMatchObject({ kind: "sales", source: "shopify", place: "website" });
    expect(f.look).toMatchObject({ missing: [], skipped: 0, replacesTyped: true, hasPeople: true });
    expect(f.look.fresh).toBe(f.look.found);
    expect(f.look.open.map((n) => n.name)).toEqual(["Staff Pick 12oz"]);
    // Nothing counts before somebody says yes.
    expect((await week("2027-03-29")).sales).toBe(9_900);

    const early = await ana.ask(bringFile, {
      params: { ...params, id: body.id },
      body: { names: {}, people: true },
    });
    expect([early.status, early.details]).toEqual([400, { field: "names", open: ["staff pick 12oz"] }]);
    const key = f.look.open[0]?.key ?? "";
    const bring = (id: string, names = {}) =>
      ana.ask(bringFile, { params: { ...params, id }, body: { names, people: true } });
    const done = await bring(body.id, { [key]: { as: "leave_out" } });
    expect([done.status, done.body]).toEqual([200, { brought: f.look.found, week: "2027-03-29" }]);
    const w = await week("2027-03-29");
    const typed = await ana.call(getTypedWeek, { params, query: { week: "2027-03-29" } });
    // The mugs are no coffee. They are on the tax sheet, and in no sum of the week.
    expect(typed.goodsFromFile).toBeGreaterThan(0);
    expect(await place("website", "2027-03-29")).toMatchObject({
      how: "file",
      cents: f.look.cents - (f.look.open[0]?.cents ?? 0) - (typed.goodsFromFile ?? 0),
    });

    // The same file again: nothing is new, and nobody is asked again.
    const again = await send("shopify", "2027-03-29", "2027-04-11", { also: [["Staff Pick 12oz", 20]] });
    const next = await look(again.body.id);
    expect(next.look.open).toEqual([]);
    expect(next.look.found - next.look.fresh).toBe(f.look.found);
    expect((await bring(again.body.id)).status).toBe(200);
    expect((await week("2027-03-29")).sales).toBe(w.sales);
    expect((await week()).sales).toBeGreaterThan(0);
    // It is in, and does not come in a second time.
    expect((await bring(again.body.id)).status).toBe(409);
    expect((await ana.call(getNumbersFile, { params: { ...params, id: again.body.id } })).look).toBeNull();
    // A week that a file covers cannot be typed over.
    await type({ website: 1 }, { sure: true });
    expect((await week()).sales).toBeGreaterThan(1);
    const { page } = await ana.call(getSales, { params, query: {} });
    expect(page?.rows.at(-1)).toMatchObject({ from: LAST_WEEK, cents: (await week()).sales });
  });

  it("reads the file of a register: beans, drinks, and what it cannot use", async () => {
    await beans();
    const { body } = await send("square", "2027-04-05", "2027-04-11");
    const { look: l } = await look(body.id);
    expect(l).toMatchObject({ missing: [], open: [], hasPeople: false });
    expect(l.names.find((n) => n.key.startsWith("oat latte"))?.means).toEqual({ as: "drinks_and_food" });
    await ana.call(bringFile, { params: { ...params, id: body.id }, body: { names: {}, people: false } });
    const w = await week();
    const typed = await ana.call(getTypedWeek, { params, query: {} });
    expect(await place("counter")).toMatchObject({ how: "file", cents: w.sales });
    expect(typed.places[0]).toMatchObject({ place: "counter", fromFile: true });
    // Every cent of the file is either coffee or a drink, and nobody has to tell us that they pour.
    expect((typed.drinksFromFile ?? 0) + w.sales).toBe(l.cents);
    expect(typed).toMatchObject({ sellsDrinks: true, drinks: null });
    expect(w.drinksSales).toBe(typed.drinksFromFile);
    // Typing them, too, would count them twice.
    await type({}, { drinks: 99_900 });
    expect((await week()).drinksSales).toBe(typed.drinksFromFile);

    const wrong = await sendText(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]), "counter");
    expect([wrong.status, wrong.body.error]).toMatchObject([400, { details: { why: "a_picture" } }]);
    expect((await sendText("just one line", "counter")).status).toBe(400);
  });

  it("asks for the columns of a file that nobody has seen before", async () => {
    await beans();
    const { body } = await sendText(
      "Tag,Sorte,Stück,Preis\n2027-04-06,House Espresso 12 oz,2,18.00\n2027-04-07,House Espresso 12 oz,1,18.00\n",
      "wholesale",
      "mine.csv",
    );
    const set = (columns: Record<string, string>) =>
      ana.ask(setFileColumns, { params: { ...params, id: body.id }, body: { columns } });
    const first = await look(body.id);
    expect(first).toMatchObject({ source: "csv", look: { missing: ["date", "item", "amount"], found: 0 } });
    expect((await set({ date: "Datum" })).status).toBe(400);
    await set({ date: "Tag", item: "Sorte" });
    // Orders without any amount would be zeros. We ask for it.
    expect((await look(body.id)).look.missing).toEqual(["amount"]);
    await set({ item_price: "Preis", quantity: "Stück" });
    const second = await look(body.id);
    expect(second.look).toMatchObject({ missing: [], open: [], found: 2, cents: 5400, from: "2027-04-05" });
    await ana.call(dropFile, { params: { ...params, id: body.id } });
    expect((await ana.ask(getNumbersFile, { params: { ...params, id: body.id } })).status).toBe(404);
    expect((await ana.call(getSources, { params })).places.find((p) => p.place === "wholesale")?.how).toBe(
      "none",
    );
  });

  it("reads a list of roasts and measures what the roaster takes", async () => {
    const { body } = await send("roasts", "2027-03-01", "2027-04-13");
    const { look: l } = await look(body.id);
    expect(l).toMatchObject({ missing: [], open: [] });
    await ana.call(bringFile, { params: { ...params, id: body.id }, body: { names: {}, people: false } });
    const { batches } = await ana.call(getRoastLog, { params, query: {} });
    expect(batches.length).toBeGreaterThan(0);
    const { coffees } = await ana.call(getBeans, { params });
    const house = coffees.find((c) => c.name === "House Espresso");
    expect(house?.weighedBps).toBeGreaterThan(1800);
    expect(house?.weighedBps).toBeLessThan(2100);
    // What nobody typed is taken from the scale.
    expect(house).toMatchObject({ lossFrom: "weighed", lossBps: house?.weighedBps });
    expect((await ana.call(getScale, { params })).coffees.length).toBeGreaterThan(0);
  });

  it("knows where each number comes from, and what a sale costs there", async () => {
    await beans();
    await type({ counter: 180_000, website: 40_000 });
    const before = await how();
    await ana.call(saveRates, {
      params,
      body: {
        counter: { rateBps: 0, fixed: 0 },
        website: { rateBps: 290, fixed: 30 },
        box: 62,
        freePostage: 810,
      },
    });
    // Only the website costs a fee now: 2.9% of $400, and 30 cents for each order. Each of them is mailed in a box.
    const after = await how();
    const orders = after.places.find((p) => p.place === "website")?.orders ?? 0;
    expect(orders).toBeGreaterThan(10);
    expect(Math.abs(after.fees - (1160 + orders * 30))).toBeLessThan(20);
    expect(before.postage).toBe(0);
    expect(Math.abs(after.postage - orders * 62)).toBeLessThan(40);
    await ana.call(wouldLike, { params, body: { feature: "square" } });
    const s = await ana.call(getSources, { params });
    expect(s.places.map((p) => [p.place, p.how])).toEqual([
      ["counter", "typed"],
      ["website", "typed"],
      ["wholesale", "none"],
    ]);
    expect(s).toMatchObject({ wants: ["square"], rates: { counter: { rateBps: 0 }, box: 62 } });
  });

  it("knows a zero from a number that is missing", async () => {
    await beans();
    await type({ counter: 180_000, website: 40_000 }, {}, "2027-03-29");
    await type({ counter: 181_000 });
    const w = await week();
    expect(w).toMatchObject({ complete: false, missing: [{ place: "website", lastDay: "2027-04-04" }] });
    await ana.call(soldNothing, { params, body: { place: "website", week: LAST_WEEK } });
    expect(await week()).toMatchObject({ complete: true, missing: [], sales: 181_000 });
  });

  it("fills in the state's form for a shop that only sells here, with the postage that was taxed", async () => {
    await stage.given.onlySends();
    const numbers: string[] = [];
    for (const email of ["rae@example.com", "lee@example.com"]) {
      const lines = [{ coffee: "blue-door/ethiopia-guji-hambela" }];
      numbers.push((await stage.given.order({ email, ship: ["blue-door"], lines })).number);
    }
    const sheet = async () => {
      const page = await ana.call(getSalesTax, { params, query: {} });
      if (!page.ready) throw new Error("There is no sheet");
      return page;
    };
    // Two bags for $22.00, and $5.50 of postage for each box.
    expect(await sheet()).toMatchObject({ from: "2027-04-01", isOver: false, sheet: { taxed: 5_500 } });

    // One box never came, and that was the shop's mistake. It carries the label, in its payout and in its numbers.
    const [number = ""] = numbers;
    await stage.given.until({ number, status: "delivered" });
    await stage.given.report({ number, kind: "missing_bag", wants: "refund" });
    await stage.given.clock({ to: "2027-07-21T10:00:00-05:00" });
    ana = await stage.team("ana");
    expect(await how("2027-04-19")).toMatchObject({ postage: 550, kept: -550 });

    // After the last day nothing comes off for filing on time. And as soon as they type one week of their website, all others are missing.
    await type({ website: 1_000_000 }, {}, "2027-06-14");
    const over = await sheet();
    expect(over).toMatchObject({ from: "2027-04-01", isOver: true, sheet: { discount: 0 } });
    expect(over.gaps.map((g) => [g.place, g.days.length, g.days[0]])).toEqual([
      ["website", 84, "2027-04-01"],
    ]);
    // Filed on the last day and written down a day later is on time.
    const filed = { from: "2027-04-01", filedOn: "2027-07-20", paidCents: null, confirmation: null };
    await ana.call(taxFiled, { params, body: filed });
    expect((await sheet()).sheet.toPay).toBe(over.toPay.onTime);
    // Whoever files once a year from now on is asked for what comes after that one, and can type as far back.
    await ana.call(saveNumbersSetting, { params, body: { salesTaxEvery: "year" } });
    await stage.given.clock({ to: "2028-01-10T10:00:00-05:00" });
    ana = await stage.team("ana");
    expect(await sheet()).toMatchObject({ from: "2027-07-01", until: "2027-12-31" });
    expect((await type({ website: 50_000 }, { sure: true }, "2027-06-28")).status).toBe(200);
  });
});
