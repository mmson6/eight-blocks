import {
  addCity,
  addMailHolidays,
  announceCity,
  announceTerms,
  changeCity,
  getCities,
  getOrder,
  getOurFees,
  getOurLog,
  joinWaitlist,
  listAreas,
  listCities,
  listCoffees,
  lookedUpTown,
  openCity,
  removeMailHoliday,
  reportProblem,
  setCityRule,
  shopStatus,
  takeTermsBack,
} from "@eightblocks/contracts";
import { sql } from "kysely";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { adminUrl, type StageForTest, startStage } from "./harness";

// The cities with their rules, the sales tax by town, the days without mail (Web 10.16), and the letters about our terms
// (Web 10.13). Today is Thursday, April 15, 2027.

const GUJI = "blue-door/ethiopia-guji-hambela";
const CHICAGO = { slug: "chicago" };

describe.skipIf(!adminUrl)("our own pages, the cities", () => {
  let stage: StageForTest;
  beforeEach(async () => {
    stage = await startStage();
  });
  afterEach(async () => {
    expect(stage.problems).toEqual([]);
    await stage.close();
  });
  const rule = (name: string, value: number) => ({
    params: { ...CHICAGO, rule: name as "reportDays" },
    body: { value },
  });
  const mails = async (to: string) =>
    (await stage.given.mails({ to })).map((m) => [m.template, m.subject] as const);

  describe("rules", () => {
    it("count at once for what comes, and an order keeps the ones of its day", async () => {
      const mike = await stage.us();
      const { browser: dana, email } = await stage.customer();
      const before = await stage.given.order({ email, lines: [{ coffee: GUJI }] });
      await mike.call(setCityRule, rule("reportDays", 21));
      await mike.call(setCityRule, rule("holdDays", 9));
      const status = await stage.browser().call(shopStatus, {});
      expect(status.markets[0]?.promises).toMatchObject({ reportDays: 21, holdDays: 9, lateDays: 3 });
      const after = await stage.given.order({ email, lines: [{ coffee: GUJI }] });
      const promised = async (number: string) => (await dana.call(getOrder, { params: { number } })).promises;
      expect(await promised(before.number)).toMatchObject({ reportDays: 14, holdDays: 7 });
      expect(await promised(after.number)).toMatchObject({ reportDays: 21, holdDays: 9 });
      // A mistake in typing is not a decision.
      const wrong = await mike.ask(setCityRule, rule("reportDays", 900));
      expect(wrong.details).toMatchObject({ least: 1, most: 90 });
      const helper = await stage.us("jamie");
      expect((await helper.ask(setCityRule, rule("reportDays", 30))).status).toBe(403);
      const { lines } = await helper.call(getOurLog, { query: {} });
      expect(lines.map((l) => [l.what, l.about.name, l.before, l.after])).toEqual([
        ["city_changed", "Chicagoland", { rule: "holdDays", value: 7 }, { rule: "holdDays", value: 9 }],
        ["city_changed", "Chicagoland", { rule: "reportDays", value: 14 }, { rule: "reportDays", value: 21 }],
      ]);
    });

    it("give more days to report a problem, and what the page says is what counts", async () => {
      const { browser: dana, email } = await stage.customer();
      const before = await stage.given.order({ email, lines: [{ coffee: GUJI }] });
      await (await stage.us()).call(setCityRule, rule("reportDays", 21));
      const after = await stage.given.order({ email, lines: [{ coffee: GUJI }] });
      for (const { number } of [before, after]) await stage.given.until({ number, status: "handed_over" });
      await stage.given.clock({ days: 18 });
      const report = (number: string) =>
        dana.ask(reportProblem, { params: { number }, body: { kind: "missing_bag", wants: "refund" } });
      expect(await report(before.number)).toMatchObject({
        code: "too_late",
        details: { why: "report_days", days: 14 },
      });
      expect((await report(after.number)).status).toBe(200);
    });

    it("give customers less only after a letter to everybody", async () => {
      const mike = await stage.us();
      const less = rule("reportDays", 10);
      expect((await mike.ask(setCityRule, less)).details.why).toBe("terms");
      // More hours until we answer is less for them, too.
      expect((await mike.ask(setCityRule, rule("answerHours", 8))).details.why).toBe("terms");
      const body = { startsOn: "2027-05-15", changes: ["You can report a problem for 10 days, not 14."] };
      expect((await mike.ask(announceTerms, { body: { ...body, startsOn: "2027-05-01" } })).details).toEqual({
        field: "startsOn",
        why: "notice",
        firstDay: "2027-05-15",
      });
      const { email } = await stage.customer();
      const { told } = await mike.call(announceTerms, { body });
      expect(told).toBeGreaterThan(3);
      await stage.settle();
      expect(await mails(email)).toContainEqual(["terms_change", "Our terms change on May 15"]);
      expect((await stage.browser().call(shopStatus, {})).terms).toEqual({
        since: null,
        coming: { on: "2027-05-15", changes: body.changes },
      });
      expect((await mike.call(getOurFees, {})).terms.coming?.on).toBe("2027-05-15");
      expect((await mike.ask(announceTerms, { body })).details.why).toBe("one_is_coming");
      expect((await mike.ask(setCityRule, less)).details.why).toBe("terms");
      await stage.given.clock({ to: "2027-05-15T15:00:00Z" });
      await (await stage.us()).call(setCityRule, less);
      expect(await stage.browser().call(shopStatus, {})).toMatchObject({
        terms: { since: "2027-05-15", coming: null },
        markets: [{ promises: { reportDays: 10 } }],
      });
    });

    it("take a letter about our terms back, for whoever had it", async () => {
      const mike = await stage.us();
      const { email } = await stage.customer();
      await mike.call(announceTerms, { body: { startsOn: "2027-05-20", changes: ["Something new."] } });
      await stage.settle();
      await mike.call(takeTermsBack, { body: { because: "Not needed after all" } });
      await stage.settle();
      expect((await mails(email)).map(([t]) => t)).toEqual(
        expect.arrayContaining(["terms_change", "terms_stay"]),
      );
      expect((await stage.browser().call(shopStatus, {})).terms.coming).toBeNull();
      expect((await mike.ask(takeTermsBack, { body: { because: "Once more" } })).code).toBe(
        "changed_meanwhile",
      );
    });

    it("let notices wait for the morning of the city", async () => {
      const mike = await stage.us();
      await mike.call(setCityRule, rule("noticeFrom", 10));
      // 9:12 am: too early now.
      const { email } = await stage.customer();
      await mike.call(announceTerms, { body: { startsOn: "2027-05-20", changes: ["Something new."] } });
      await stage.settle();
      expect((await mails(email)).map(([t]) => t)).not.toContain("terms_change");
      await stage.given.clock({ minutes: 60 });
      await stage.settle();
      expect((await mails(email)).map(([t]) => t)).toContain("terms_change");
    });
  });

  describe("a new city", () => {
    const milwaukee = {
      name: "Milwaukee",
      timeZone: "America/Chicago",
      center: { city: "Milwaukee", region: "WI", postalCode: "53202" },
    };

    it("is planned until nothing is missing, then opens for whoever waited", async () => {
      const mike = await stage.us();
      const far = { ...milwaukee, center: { ...milwaukee.center, postalCode: "00000" } };
      expect((await mike.ask(addCity, { body: far })).details.field).toBe("postalCode");
      expect(await mike.call(addCity, { body: milwaukee })).toEqual({ slug: "milwaukee" });
      expect((await mike.ask(addCity, { body: milwaukee })).details.why).toBe("name");
      await stage.browser().call(joinWaitlist, {
        body: { about: "area_opens", words: "Milwaukee, WI", market: "chicago", email: "wim@example.com" },
      });
      const params = { slug: "milwaukee" };
      const cityNow = async () => (await mike.call(getCities, {})).cities.find((c) => c.slug === "milwaukee");
      expect(await cityNow()).toMatchObject({
        state: { is: "planned", isAnnounced: false },
        shipsTo: ["WI"],
        lineCents: null,
        lacks: ["tax_rules", "listings"],
      });
      expect((await mike.ask(openCity, { params })).details.lacks).toEqual(["tax_rules", "listings"]);
      // Nobody else sees it.
      expect((await stage.browser().call(shopStatus, {})).markets.map((m) => m.slug)).toEqual(["chicago"]);

      await stage.world.run(sql`
        insert into sales_tax_rule (region, valid_from, due_day, monthly_above_cents, quarterly_above_cents,
                                    marketplace_from_cents, source_url, checked_on)
        values ('WI', '2027-01-01', 20, 20000, 5000, 10000000, 'https://www.revenue.wi.gov', '2027-04-01')`);
      await stage.world.run(sql`
        insert into listing (market_id, slug, name, city, region, status)
        select id, 'lakeside-roasters', 'Lakeside Roasters', 'Milwaukee', 'WI', 'public_info'
        from market where slug = 'milwaukee'`);
      expect((await cityNow())?.lacks).toEqual([]);
      expect(await mike.call(openCity, { params })).toEqual({ told: 1 });
      await stage.settle();
      expect(await mails("wim@example.com")).toEqual([["city_opens", "We are in Milwaukee now"]]);
      expect((await stage.browser().call(shopStatus, {})).markets.map((m) => m.slug)).toEqual([
        "chicago",
        "milwaukee",
      ]);
      expect((await mike.ask(openCity, { params })).code).toBe("changed_meanwhile");
    });

    it("is announced before it opens, and people find the city that is near them", async () => {
      const mike = await stage.us();
      const somebody = stage.browser();
      const cities = (q?: string) => somebody.call(listCities, { query: q ? { q } : {} });
      expect(await cities()).toMatchObject({
        cities: [
          { slug: "chicago", name: "Chicagoland", isOpen: true, middle: "Chicago, IL", takeOrders: 3 },
        ],
        found: null,
      });
      await mike.call(addCity, { body: milwaukee });
      const params = { slug: "milwaukee" };
      // Ours alone, until we say it.
      expect((await cities()).cities).toHaveLength(1);
      expect((await somebody.call(shopStatus, {})).moreCities).toBe(false);
      expect((await (await stage.us("jamie")).ask(announceCity, { params, body: { on: true } })).status).toBe(
        403,
      );
      await mike.call(announceCity, { params, body: { on: true } });
      expect((await cities()).cities.map((c) => [c.slug, c.isOpen])).toEqual([
        ["chicago", true],
        ["milwaukee", false],
      ]);
      expect(await somebody.call(shopStatus, {})).toMatchObject({
        moreCities: true,
        markets: [{ slug: "chicago" }],
      });
      expect((await somebody.call(listAreas, { query: { market: "chicago" } })).moreCities).toBe(true);
      // Nothing of it opens before its day.
      expect((await somebody.ask(listCoffees, { query: { market: "milwaukee" } })).status).toBe(404);

      expect((await cities("60647")).found).toMatchObject({ name: "Chicago, IL", city: "chicago" });
      expect((await cities("logan sq")).found).toMatchObject({
        city: "chicago",
        area: { slug: "logan-square", name: "Logan Square" },
      });
      expect((await cities("53202")).found).toMatchObject({
        name: "Milwaukee, WI",
        city: "milwaukee",
        area: null,
      });
      expect((await cities("nowhere at all")).found).toBeNull();

      await mike.call(announceCity, { params, body: { on: false } });
      expect((await somebody.call(shopStatus, {})).moreCities).toBe(false);
      const { lines } = await mike.call(getOurLog, { query: {} });
      expect(lines.map((l) => l.what).slice(0, 3)).toEqual([
        "city_announced",
        "city_announced",
        "city_added",
      ]);
      expect((await mike.ask(announceCity, { params: CHICAGO, body: { on: true } })).code).toBe(
        "changed_meanwhile",
      );
    });

    it("moves its middle, and the shops ask again what a box costs", async () => {
      const mike = await stage.us();
      const body = {
        name: "Chicagoland",
        center: { city: "Chicago", region: "IL", postalCode: "60647" },
        shipsTo: ["il", "WI", "IL"],
        taxFiledBy: "roastery" as const,
      };
      await mike.call(changeCity, { params: CHICAGO, body });
      const [city] = (await mike.call(getCities, {})).cities;
      expect(city).toMatchObject({ center: body.center, shipsTo: ["IL", "WI"], listed: 9, open: 3 });
      const { rows } = await sql<{ n: number }>`
        select count(*)::int as n from outbox where kind = 'postage'`.execute(stage.world.db);
      expect(rows[0]?.n).toBeGreaterThan(0);
      const wrong = await mike.ask(changeCity, { params: CHICAGO, body: { ...body, shipsTo: ["1L"] } });
      expect(wrong.details.field).toBe("shipsTo");
    });
  });

  describe("sales tax and mail", () => {
    const evanston = {
      region: "IL",
      town: "Evanston",
      groceries: 250,
      general: 1050,
      from: "2026-08-01",
      source: "https://tax.illinois.gov/rates",
    };

    it("a town is new, still the same, or has another rate from a day on", async () => {
      const jamie = await stage.us("jamie");
      const town = async () => (await jamie.call(getCities, {})).towns.find((t) => t.town === "Evanston");
      expect(await jamie.call(lookedUpTown, { body: evanston })).toEqual({ isNew: true });
      expect(await town()).toMatchObject({
        now: { groceries: 250, general: 1050, from: "2026-08-01" },
        coming: null,
        checkedOn: "2027-04-15",
      });
      const again = { ...evanston, town: "evanston", from: "2027-04-15" };
      expect(await jamie.call(lookedUpTown, { body: again })).toEqual({ isNew: false });
      const higher = { ...evanston, general: 1075, from: "2027-07-01" };
      expect(await jamie.call(lookedUpTown, { body: higher })).toEqual({ isNew: true });
      expect(await town()).toMatchObject({
        now: { general: 1050 },
        coming: { groceries: 250, general: 1075, from: "2027-07-01" },
      });
      // Another rate cannot begin before the last one.
      const early = await jamie.ask(lookedUpTown, {
        body: { ...evanston, general: 1100, from: "2027-06-01" },
      });
      expect(early.details.after).toBe("2027-07-01");
      expect((await jamie.ask(lookedUpTown, { body: { ...evanston, general: 9000 } })).status).toBe(400);
      const both = await jamie.ask(lookedUpTown, {
        body: { ...evanston, general: 1060, from: "2027-08-01" },
      });
      expect(both.details).toEqual({ field: "from", after: "2027-07-01", hasBegun: false });
      // One that has not begun can be put right: its day, and its rates.
      for (const right of [
        { ...higher, from: "2027-08-01" },
        { ...evanston, general: 1060, from: "2027-08-01" },
      ]) {
        expect(await jamie.call(lookedUpTown, { body: right })).toEqual({ isNew: true });
        expect((await town())?.coming).toEqual({
          groceries: 250,
          general: right.general,
          from: "2027-08-01",
        });
      }
    });

    it("comes back on our list on June 1", async () => {
      await stage.given.clock({ to: "2027-06-01T15:00:00Z" });
      const mike = await stage.us();
      const towns = async () =>
        (await mike.call(getCities, {})).towns.filter((t) => t.isToDo).map((t) => t.town);
      expect(await towns()).toEqual(["Chicago"]);
      const chicago = { ...evanston, town: "Chicago", groceries: 150, from: "2027-06-01" };
      expect(await mike.call(lookedUpTown, { body: chicago })).toEqual({ isNew: false });
      expect(await towns()).toEqual([]);
    });

    it("days without mail are typed in, and taken out", async () => {
      const mike = await stage.us();
      const days = [
        { on: "2028-01-01", name: "New Year’s Day" },
        { on: "2028-01-17", name: "Martin Luther King Jr. Day" },
      ];
      await mike.call(addMailHolidays, { body: { days } });
      await mike.call(removeMailHoliday, { params: { on: "2028-01-01" } });
      expect((await mike.ask(removeMailHoliday, { params: { on: "2028-01-01" } })).status).toBe(404);
      const { holidays } = await mike.call(getCities, {});
      expect(holidays).toHaveLength(12);
      expect(holidays.at(-1)).toEqual(days[1]);
    });
  });
});
