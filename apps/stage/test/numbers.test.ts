import * as contracts from "@eightblocks/contracts";
import {
  type EndpointSpec,
  getAhead,
  getBags,
  getCash,
  getCosts,
  getEverything,
  getFirstAnswer,
  getGoal,
  getGreen,
  getGreenCount,
  getHow,
  getMonth,
  getRegularCosts,
  getRegulars,
  getRoastLog,
  getSales,
  getSharedWeek,
  getShopMenu,
  getWeek,
  getWeekSoFar,
  getYearFolder,
  listReaders,
  listShopCoffees,
  makeCalendar,
  readCalendar,
  setBalance,
} from "@eightblocks/contracts";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { adminUrl, type Browser, type StageForTest, startStage } from "./harness";

// A year and a quarter of Blue Door (Web 15.1 to 17.8, 18.6 to 18.9): every page says the same about the same week, and
// what somebody types changes only what it should. Today is Thursday, April 15, 2027.

const params = { shop: "blue-door" };
const LAST_WEEK = "2027-04-05";

describe.skipIf(!adminUrl)("a year of numbers, read", () => {
  let stage: StageForTest;
  let ana: Browser;
  beforeAll(async () => {
    stage = await startStage();
    await stage.given.business();
    ana = await stage.team("ana");
  });
  afterAll(async () => {
    expect(stage.problems).toEqual([]);
    await stage.close();
  });

  /** Every address of the numbers that only reads, with something for each part of it. */
  const reads = async (): Promise<[EndpointSpec, string][]> => {
    const { coffees } = await ana.call(contracts.getBeans, { params });
    const { payments } = await ana.call(getCosts, { params, query: {} });
    const { rows } = await ana.call(getRegularCosts, { params });
    const { lots } = await ana.call(getGreen, { params });
    const { quiet } = await ana.call(getRegulars, { params });
    const { batches } = await ana.call(getRoastLog, { params, query: {} });
    const id: Record<string, string> = {
      getBatch: batches[0]?.id ?? "",
      getCoffeeNumbers: coffees[0]?.id ?? "",
      getCost: payments[0]?.id ?? "",
      getRegularCost: rows[0]?.id ?? "",
      getLot: lots[0]?.id ?? "",
      getReceipt: payments.find((p) => p.receiptId)?.receiptId ?? "",
    };
    return Object.values(contracts as Record<string, unknown>)
      .filter((x): x is EndpointSpec => typeof x === "object" && x !== null && "door" in x && "path" in x)
      .filter((x) => x.method === "GET" && x.path.startsWith("/v1/roaster/:shop/numbers/"))
      .filter((x) => !["getBuyerPaper", "getNumbersFile"].includes(x.id))
      .map((x) => [
        x,
        x.path
          .replace(":shop", "blue-door")
          .replace(":person", encodeURIComponent(quiet[0]?.person ?? "nobody"))
          .replace(":year", "2026")
          .replace(":id", id[x.id] ?? "")
          .concat(x.id === "getGreenOrder" ? `?lot=${lots.find((l) => l.word === "Guji")?.id}` : ""),
      ]);
  };

  it("opens for whoever may read the books, and for nobody else", async () => {
    const all = await reads();
    expect(all.length).toBeGreaterThan(35);
    const [mia, jamie, theo] = [await stage.team("mia"), await stage.team("jamie"), await stage.team("theo")];
    const said = async (b: Browser, url: string) => (await b.raw({ method: "GET", url })).statusCode;
    const wrong: string[] = [];
    for (const [spec, url] of all) {
      const staff = ["staff", "member"].includes(spec.door) ? 200 : 403;
      const got = [
        await said(ana, url),
        await said(mia, url),
        await said(jamie, url),
        await said(theo, url),
        await said(stage.browser(), url),
      ];
      const want = [200, 200, staff, 404, 401];
      if (JSON.stringify(got) !== JSON.stringify(want)) wrong.push(`${spec.id}: ${got} instead of ${want}`);
    }
    expect(wrong).toEqual([]);
    // Staff find an empty page where a week would be, and names without pounds on the shelf.
    expect(await jamie.call(getSharedWeek, { params })).toMatchObject({ page: null });
    const { lots } = await jamie.call(getGreenCount, { params });
    expect(lots.map((l) => l.booksLb)).toEqual(lots.map(() => null));
  }, 60_000);

  it("says the same about a week on every page", async () => {
    const { page: w } = await ana.call(getWeek, { params, query: {} });
    const how = await ana.call(getHow, { params, query: {} });
    const { page: sales } = await ana.call(getSales, { params, query: {} });
    const { page: older } = await ana.call(getWeek, { params, query: { week: "2027-03-29" } });
    if (!w || !sales || !older) throw new Error("The sample has no week");
    expect(w).toMatchObject({ from: LAST_WEEK, complete: true, about: false, weeksSoFar: 67 });
    expect(how.places.reduce((n, p) => n + p.cents, 0)).toBe(w.sales);
    expect(sales.rows.at(-1)).toMatchObject({ from: LAST_WEEK, cents: w.sales });
    expect(
      w.sales - how.beans - how.packaging - how.fees - how.postage - how.notSold - how.shop - how.oneOffs,
    ).toBe(w.kept);
    expect(how.kept).toBe(w.kept);
    expect(w.bars.at(-1)).toMatchObject({ kept: w.kept, sales: w.sales });
    expect(w.bars.at(-2)).toMatchObject({ kept: older.kept, sales: older.sales });
    expect(w.changed?.dollars).toBe(Math.round(w.kept / 100) - Math.round(older.kept / 100));
    // What stands on the page adds up in whole dollars.
    expect(w.changed?.parts.reduce((n, p) => n + p.dollars, 0)).toBe(w.changed?.dollars);
    const went = Object.fromEntries(w.went.map((x) => [x.what, x.dollars]));
    expect(
      w.went.reduce(
        (n, x) =>
          n + (x.what === "sales" || x.what === "drinks" ? x.dollars : x.what === "kept" ? 0 : -x.dollars),
        0,
      ),
    ).toBe(went.kept);
    expect((await ana.call(getFirstAnswer, { params })).answer?.kept).toBe(w.kept);
    expect((await ana.call(getGoal, { params })).now).toBe(w.average);
  });

  it("says the same about a month on every page", async () => {
    const { page: m } = await ana.call(getMonth, { params, query: { month: "2027-03" } });
    const costs = await ana.call(getCosts, { params, query: { month: "2027-03" } });
    const year = await ana.call(getYearFolder, { params: { ...params, year: 2027 } });
    if (!m) throw new Error("The sample has no March");
    expect(m).toMatchObject({ complete: true, isBest: true, before: { bags: 402 } });
    expect(m.now.left - m.now.shop - m.now.oneOffs).toBe(m.now.kept);
    expect(costs.dollar?.now).toMatchObject({
      month: "2027-03",
      kept: Math.round((m.now.kept / m.now.sales) * 100),
    });
    const march = year.tables.find((t) => t.file === "profit-and-loss")?.rows.find((r) => r[0] === "2027-03");
    // The page says whole dollars, the folder every cent.
    const inDollars = march?.map((x) => (typeof x === "number" ? Math.round(x / 100) : x));
    expect(inDollars).toContain(m.now.sales);
    expect(inDollars).toContain(m.now.kept);
  });

  it("compares a month that goes on with the same days of the months before", async () => {
    const [now, march, february, january] = await Promise.all(
      ["2027-04", "2027-03", "2027-02", "2027-01"].map((month) =>
        ana.call(getCosts, { params, query: { month } }),
      ),
    );
    expect(march).toMatchObject({ isOver: true, usualSoFar: null });
    const whole = [march, february, january].reduce((n, m) => n + (m?.total ?? 0), 0) / 3;
    // Today is the 15th, and the rent leaves on the 1st.
    expect(now?.isOver).toBe(false);
    expect(now?.usualSoFar).toBeGreaterThan(240_000);
    expect(now?.usualSoFar).toBeLessThan(whole);
  });

  it("counts the week so far, until the same minute of the week before", async () => {
    const week = await ana.call(getWeekSoFar, { params });
    expect(week).toMatchObject({ since: "2027-04-12", isStarted: true });
    expect(week.days.map((d) => d.cents === null)).toEqual([false, false, false, false, true, true, true]);
    const known = week.places.flatMap((p) => (p.cents === null ? [] : [p.cents]));
    expect(week.cents).toBe(known.reduce((a, b) => a + b, 0));
    expect(week.lastWeek?.monday).toBe("2027-04-05");
    expect((await (await stage.team("jamie")).ask(getWeekSoFar, { params })).status).toBe(403);
  });

  it("says the same about a bag on the shelf, on its page, and in the menu", async () => {
    const { coffees } = await ana.call(getBags, { params });
    const shelf = await ana.call(listShopCoffees, { params });
    expect(coffees.length).toBe(6);
    for (const c of coffees) {
      const left = Object.fromEntries(c.ways.map((w) => [w.way, w.left]));
      expect(shelf.coffees.find((x) => x.id === c.id)?.sizes[0]?.keeps).toEqual({
        counter: left.counter,
        again: left.here_again,
        first: left.here_first,
      });
    }
    expect(shelf.coffees.filter((c) => c.greenEndsOn).map((c) => [c.name, c.greenEndsOn])).toEqual([
      ["Rwanda Nyamasheke", "2027-04-28"],
    ]);
    const { page: w } = await ana.call(getWeek, { params, query: {} });
    const menu = await ana.call(getShopMenu, { params });
    expect(menu).toMatchObject({
      coffees: 6,
      team: 3,
      numbers: { kept: w?.kept, ahead: "Order Guji by Monday", tax: { dueOn: "2027-04-20" } },
    });
    const staff = await (await stage.team("jamie")).call(getShopMenu, { params });
    expect(staff).toMatchObject({ numbers: null, payout: null, day: { toDo: 0 } });
  });

  it("gives the accountant every number and not one name", async () => {
    const { tables } = await ana.call(getEverything, { params });
    const text = JSON.stringify(tables);
    expect(tables.map((t) => t.file).sort()).toEqual([...new Set(tables.map((t) => t.file))].sort());
    expect(text).toContain("Roaster Parts Co.");
    expect(tables.find((t) => t.file === "customers")?.rows.length).toBeGreaterThan(100);
    // What docs/OWNERS.md promises to whoever sells the roastery or stops.
    expect(tables.map((t) => t.file)).toEqual(expect.arrayContaining(["orders-here", "coffees"]));
    const { person } = await stage.given.signedIn({ email: "books@kimandortiz.example", name: "Lee Ortiz" });
    const { db } = stage.world;
    const shop = await db
      .selectFrom("roastery")
      .select("id")
      .where("slug", "=", "blue-door")
      .executeTakeFirstOrThrow();
    await db
      .insertInto("roastery_member")
      .values({ roastery_id: shop.id, user_id: person.id, role: "accountant" })
      .execute();
    const books = await stage.browser().signIn(person);
    const people = await books.call(getRegulars, { params });
    expect(people.quiet.every((q) => q.name === null)).toBe(true);
    expect((await ana.call(getRegulars, { params })).quiet.some((q) => q.name !== null)).toBe(true);
    // Reading is all they do.
    expect((await books.ask(setBalance, { params, body: { cents: 100 } })).status).toBe(403);
    const theirs = await books.call(getEverything, { params });
    expect(theirs.tables.map((t) => t.file)).toEqual(
      tables.map((t) => t.file).filter((name) => name !== "customers"),
    );
  });

  it("gives a calendar program the days, and no amount", async () => {
    const { token } = await ana.call(makeCalendar, { params });
    const anybody = stage.browser();
    const cal = await anybody.call(readCalendar, { params: { token } });
    expect(cal).toMatchObject({ slug: "blue-door", shop: "Blue Door Roasters" });
    expect(cal.days.length).toBeGreaterThan(5);
    expect(JSON.stringify(cal)).not.toMatch(/\$|cents|"\d{4,}"/);
    const { token: next } = await ana.call(makeCalendar, { params });
    expect(next).not.toBe(token);
    expect((await anybody.ask(readCalendar, { params: { token } })).status).toBe(404);
    expect((await anybody.ask(readCalendar, { params: { token: next } })).status).toBe(200);
  });

  it("knows the days of the plan from one place", async () => {
    const ahead = await ana.call(getAhead, { params });
    const cash = await ana.call(getCash, { params });
    const green = await ana.call(getGreen, { params });
    expect(green.orders[0]).toMatchObject({ by: "2027-04-19", supplier: "Lakefront Coffee Traders" });
    const days = JSON.stringify(ahead);
    expect(days).toContain("2027-04-19");
    if (!cash.ready) throw new Error("The sample has no balance");
    expect(cash.now.items).toContainEqual(
      expect.objectContaining({ on: "2027-04-19", kind: "green", cents: -(green.orders[0]?.cents ?? 0) }),
    );
    expect((await ana.call(getBags, { params })).coffees.length).toBeGreaterThan(3);
    expect((await ana.call(listReaders, { params })).people.map((p) => p.name)).not.toContain("Ana Reyes");
  });
});
