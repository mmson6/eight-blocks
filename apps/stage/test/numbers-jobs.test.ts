import {
  changePerson,
  getBags,
  getCoffeeNumbers,
  getSharedWeek,
  getTeam,
  getWeek,
  saveTypedWeek,
  setAlerts,
  taxFiled,
} from "@eightblocks/contracts";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { adminUrl, type Browser, type StageForTest, startStage } from "./harness";

// What the numbers do by themselves: Monday morning, and the days in between (docs/JOBS_AND_MESSAGES.md). It is
// Thursday, April 15, 2027, 9:12 in Chicago, when a test begins.

const params = { shop: "blue-door" };
const ANA = "ana@bluedoorroasters.example";
const MIA = "mia@bluedoorroasters.example";

describe.skipIf(!adminUrl)("numbers that come by themselves", () => {
  let stage: StageForTest;
  let ana: Browser;
  beforeEach(async () => {
    stage = await startStage();
    await stage.given.business();
    ana = await stage.team("ana");
  }, 30_000);
  afterEach(async () => {
    expect(stage.problems).toEqual([]);
    await stage.close();
  });
  const mails = async (to = ANA) => stage.mailsTo(to);
  const at = (to: string) => stage.given.clock({ to });
  const type = (counter: number, week = "2027-04-12") =>
    ana.call(saveTypedWeek, {
      params: { ...params, week },
      body: { places: { counter, website: 90_000, wholesale: 80_000 }, sure: true },
    });
  /** Monday at six, before anybody at the shop or here has done anything. */
  const typedEarly = async () => {
    stage.outside.clock.set(new Date("2027-04-19T11:00:00Z"));
    await type(150_000);
  };
  const week = async (of: string) => {
    const { page } = await ana.call(getWeek, { params, query: { week: of } });
    if (!page) throw new Error("There is no such week");
    return page;
  };

  it("tells what cannot wait: green to order, a tax date, a tight day. Once", async () => {
    await stage.settle();
    expect((await mails()).sort()).toEqual(["cash_low", "order_green", "tax_date"]);
    await at("2027-04-16T14:12:00Z");
    await at("2027-04-17T14:12:00Z");
    expect(await mails()).toHaveLength(3);
    // The last day for the sales tax, and nobody has filed.
    await at("2027-04-20T14:12:00Z");
    expect((await mails()).filter((m) => m === "tax_date")).toHaveLength(2);
  });

  it("is quiet about a tax that is filed", async () => {
    await stage.settle();
    await ana.call(taxFiled, {
      params,
      body: { from: "2027-01-01", filedOn: "2027-04-15", paidCents: 45_700, confirmation: null },
    });
    await at("2027-04-20T14:12:00Z");
    expect((await mails()).filter((m) => m === "tax_date")).toHaveLength(1);
  });

  it("tells the accountant about a tax date, and only if they ask for it", async () => {
    const mia = (await ana.call(getTeam, { params })).people.find((p) => p.email === MIA)?.id ?? "";
    await ana.call(changePerson, { params: { ...params, person: mia }, body: { role: "accountant" } });
    await stage.settle();
    expect(await mails(MIA)).not.toContain("tax_date");
    const accountant = await stage.team("mia");
    expect((await accountant.call(getTeam, { params })).alerts).toEqual({ tax_date: false });
    const want = (topic: "tax_date" | "monday_review") =>
      accountant.ask(setAlerts, { params, body: { alerts: { [topic]: true } } });
    // A switch for something that never comes to them is refused.
    expect((await want("monday_review")).code).toBe("invalid_request");
    expect((await want("tax_date")).status).toBe(200);
    await at("2027-04-20T14:12:00Z");
    expect((await mails(MIA)).filter((m) => m === "tax_date")).toHaveLength(1);
  });

  it("says what is missing on the page of a coffee when a place is one typed number", async () => {
    const guji = (await ana.call(getBags, { params })).coffees.find((c) => c.name.includes("Guji"))?.id ?? "";
    const look = () => ana.call(getCoffeeNumbers, { params: { ...params, id: guji } });
    const before = await look();
    expect(before.missingFrom).toEqual([]);
    expect(before.title).toMatch(/^Guji leaves you \$\d+ a week$/);
    await typedEarly();
    const after = await look();
    expect(after.missingFrom).toEqual(["website", "counter", "wholesale"]);
    expect(after.title).toMatch(/^Guji leaves you at least \$\d+ a week$/);
  });

  it("asks for a missing number on Monday at seven, and writes the review when it is there", async () => {
    await stage.settle();
    const before = (await mails()).length;
    await at("2027-04-19T11:50:00Z");
    expect(await mails()).toHaveLength(before);
    await at("2027-04-19T12:05:00Z");
    expect((await mails()).slice(before)).toEqual(["number_missing"]);
    await at("2027-04-19T12:15:00Z");
    expect(await mails()).toHaveLength(before + 1);

    await type(150_000);
    await at("2027-04-19T12:30:00Z");
    expect((await mails()).slice(before)).toEqual(["number_missing", "week_ready"]);
    const [mail] = await stage.given.mails({ to: ANA });
    const w = await week("2027-04-12");
    expect(mail?.subject).toBe(`You kept $${Math.round(w.kept / 100).toLocaleString("en-US")} last week`);
    expect(await mails(MIA)).toEqual(await mails());
    expect(await mails("jamie@bluedoorroasters.example")).toEqual([]);

    // A corrected number makes no second email. The page has the new one at once.
    await type(170_000);
    await at("2027-04-19T12:45:00Z");
    expect(await mails()).toHaveLength(before + 2);
    expect((await week("2027-04-12")).kept).toBeGreaterThan(w.kept);
  });

  it("catches up on Tuesday when nobody was awake on Monday", async () => {
    await typedEarly();
    await at("2027-04-20T15:00:00Z");
    expect(await mails()).toContain("week_ready");
  });

  it("never changes a week that is over", async () => {
    const { page: then } = await ana.call(getWeek, { params, query: {} });
    for (const day of ["16", "17", "18"]) await at(`2027-04-${day}T12:20:00Z`);
    await typedEarly();
    for (const day of ["19", "20"]) await at(`2027-04-${day}T12:20:00Z`);
    const now = await week("2027-04-12");
    const old = new Map(then?.bars.map((b) => [b.from, b.kept]));
    expect(now.bars.slice(0, -1).map((b) => b.kept)).toEqual(
      now.bars.slice(0, -1).map((b) => old.get(b.from)),
    );
  });

  it("writes only to whoever wants it", async () => {
    await stage.settle();
    const { alerts } = await ana.call(getTeam, { params });
    expect(alerts.monday_review).toBe(true);
    await ana.call(setAlerts, { params, body: { alerts: { monday_review: false } } });
    await typedEarly();
    await at("2027-04-19T12:05:00Z");
    expect(await mails()).not.toContain("week_ready");
    expect(await mails(MIA)).toContain("week_ready");
  });

  it("shows staff the review, and only the review, when the owner lets them", async () => {
    await typedEarly();
    await at("2027-04-19T12:05:00Z");
    const jamie = await stage.team("jamie");
    expect((await jamie.call(getSharedWeek, { params })).page).toBeNull();
    const { people } = await ana.call(getTeam, { params });
    const id = people.find((p) => p.name === "Jamie Ruiz")?.id ?? "";
    await ana.call(changePerson, { params: { ...params, person: id }, body: { seesReview: true } });
    const { page } = await jamie.call(getSharedWeek, { params });
    expect(page?.kept).toBe((await week("2027-04-12")).kept);
    expect((await jamie.ask(getWeek, { params, query: {} })).status).toBe(403);
  });

  it("puts no amount where our own code could read it", async () => {
    await stage.settle();
    await typedEarly();
    await at("2027-04-19T12:05:00Z");
    const rows = await stage.world.db.selectFrom("outbox").select(["kind", "payload"]).execute();
    const numbers = rows.filter((r) =>
      ["week_ready", "number_missing", "order_green", "tax_date", "cash_low"].includes(r.kind),
    );
    expect(numbers.length).toBeGreaterThan(0);
    for (const r of numbers) {
      const values = Object.values(r.payload as Record<string, unknown>);
      expect(values.every((v) => typeof v === "string" && !/\$|^\d+$/.test(v))).toBe(true);
    }
  });
});
