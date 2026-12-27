import {
  getSetup,
  getTeam,
  listingSeen,
  pathOf,
  saveBusiness,
  setAlerts,
  startClaim,
} from "@eightblocks/contracts";
import { sql } from "kysely";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { adminUrl, type Browser, type StageForTest, startStage } from "./harness";

// What shops hear by itself besides their orders (docs/JOBS_AND_MESSAGES.md, part 2). Today is Thursday, April 15, 2027,
// 9:12 in the morning in Chicago.

const GUJI = "blue-door/ethiopia-guji-hambela";
const listing = "halsted-street-coffee";
const SHOP_MAIL = "hello@halsted-street.example";
const BEN = "ben@halsted-street.example";
const ANA = "ana@bluedoorroasters.example";
const MIA = "mia@bluedoorroasters.example";
const params = { shop: "blue-door" };
const at10 = (day: string) => `${day}T15:05:00Z`;

describe.skipIf(!adminUrl)("news for shops", () => {
  let stage: StageForTest;
  beforeEach(async () => {
    stage = await startStage();
  });
  afterEach(async () => {
    expect(stage.problems).toEqual([]);
    await stage.close();
  });
  const as = async (email: string, name?: string): Promise<Browser> => {
    const { person } = await stage.given.signedIn({ email, ...(name ? { name } : {}) });
    return stage.browser().signIn(person);
  };
  const mails = async (to: string, template: string) =>
    (await stage.given.mails({ to })).filter((m) => m.template === template);
  const buy = (email: string, name: string, more: Record<string, unknown> = {}) =>
    stage.given.order({ email, name, lines: [{ coffee: GUJI }], ...more });

  it("one email a day at 6:15 pm instead of one for each order", async () => {
    const [ana, mia, jamie] = [await as(ANA), await as(MIA), await as("jamie@bluedoorroasters.example")];
    // Only an owner gets one for each order without asking for it, and staff is not asked at all.
    expect((await ana.call(getTeam, { params })).alerts).toMatchObject({ new_order_each: true });
    expect((await mia.call(getTeam, { params })).alerts).toMatchObject({ new_order_each: false });
    expect((await jamie.call(getTeam, { params })).alerts).not.toHaveProperty("new_order_each");
    expect((await jamie.ask(setAlerts, { params, body: { alerts: { new_order_each: true } } })).status).toBe(
      400,
    );
    await mia.call(setAlerts, { params, body: { alerts: { new_orders_daily: true } } });

    await buy("dana@example.com", "Dana Kim");
    await buy("lee@example.com", "Lee Park", { ship: ["blue-door"] });
    expect(await mails(ANA, "shop_new_order")).toHaveLength(2);
    expect(await mails(MIA, "shop_new_order")).toEqual([]);
    await stage.given.clock({ to: "2027-04-15T23:10:00Z" });
    expect(await mails(MIA, "orders_of_the_day")).toEqual([]);
    await stage.given.clock({ to: "2027-04-15T23:20:00Z" });
    const [mail] = await mails(MIA, "orders_of_the_day");
    expect(mail?.subject).toBe("Two new orders today");
    expect(mail?.text).toContain("Dana K.: 1 bag for Tuesday’s roast, pickup");
    expect(mail?.text).toContain("Lee P.: 1 bag for Tuesday’s roast, by mail");
    expect(mail?.text).toMatch(/You receive: \$\d/);
    expect(await mails(ANA, "orders_of_the_day")).toEqual([]);

    // What comes later stands in tomorrow's, and a day without an order brings none.
    await buy("sam@example.com", "Sam Ode");
    await stage.given.clock({ to: "2027-04-16T23:20:00Z" });
    expect((await mails(MIA, "orders_of_the_day"))[0]?.subject).toBe("One new order today");
    await stage.given.clock({ to: "2027-04-17T23:20:00Z" });
    expect(await mails(MIA, "orders_of_the_day")).toHaveLength(2);
  });

  it("writes to an owner whose set-up stopped halfway, twice at most", async () => {
    const ben = await as(BEN, "Ben Cole");
    const { id } = await ben.call(startClaim, { body: { listing, name: "Ben Cole", says: "owner" } });
    await stage.given.claim({ listing });
    expect(id).toBeTruthy();
    const shop = { params: { shop: listing } };
    // Owning the page is not selling. Nobody is reminded of something they did not begin.
    for (const day of ["2027-04-16", "2027-04-20"]) await stage.given.clock({ to: at10(day) });
    expect(await mails(BEN, "steps_left")).toEqual([]);

    await ben.call(saveBusiness, { ...shop, body: { legalName: "Halsted Street Coffee LLC" } });
    const { left } = await ben.call(getSetup, shop);
    expect(left).toHaveLength(7);
    await stage.given.clock({ to: at10("2027-04-21") });
    await stage.given.clock({ to: at10("2027-04-23") });
    expect(await mails(BEN, "steps_left")).toEqual([]);
    await ben.call(saveBusiness, { ...shop, body: { address: "2200 N Halsted St, Chicago, IL 60614" } });
    await stage.given.clock({ to: at10("2027-04-24") });
    await stage.given.clock({ to: at10("2027-04-26") });
    expect(await mails(BEN, "steps_left")).toEqual([]);
    await stage.given.clock({ to: at10("2027-04-27") });
    const [first] = await mails(BEN, "steps_left");
    expect(first?.subject).toBe("Seven steps left");
    expect(first?.text).toContain("Bank account: 10 minutes");
    for (const day of ["2027-04-30", "2027-05-06"]) await stage.given.clock({ to: at10(day) });
    expect(await mails(BEN, "steps_left")).toHaveLength(1);
    for (const day of ["2027-05-07", "2027-05-20", "2027-06-20"]) await stage.given.clock({ to: at10(day) });
    expect(await mails(BEN, "steps_left")).toHaveLength(2);
  });

  it("does not hurry a shop that waits for us", async () => {
    await stage.given.almostOpen({ listing, email: BEN, name: "Ben Cole", on: "2027-05-10" });
    for (const day of ["2027-04-16", "2027-04-20", "2027-04-26"]) {
      await stage.given.clock({ to: at10(day) });
    }
    expect(await mails(BEN, "steps_left")).toEqual([]);
  });

  it("says thirty days before that the time as an early partner ends", async () => {
    await stage.world.run(sql`
      update roastery_fee_assignment set told_at = '2027-01-01', ends_at = '2027-05-20T05:00:00Z'
      where roastery_id = (select id from roastery where slug = 'blue-door')`);
    await stage.given.clock({ to: at10("2027-04-18") });
    expect(await mails(ANA, "fee_changes")).toEqual([]);
    await stage.given.clock({ to: at10("2027-04-19") });
    const [mail] = await mails(ANA, "fee_changes");
    expect(mail?.subject).toBe("Your time as an early partner ends on May 19");
    expect(mail?.text).toContain(
      "From May 20: 25% on a customer’s first order that we bring, 10% on repeat orders, and nothing on your own customers.",
    );
    expect(mail?.text).toContain("before May 20, and today’s rate stays until your last order.");
    await stage.given.clock({ to: at10("2027-04-20") });
    expect(await mails(ANA, "fee_changes")).toHaveLength(1);
    expect(await mails(MIA, "fee_changes")).toEqual([]);
  });

  it("tells who gets the yearly form, by the rule of the state", async () => {
    for (const who of ["a", "b", "c", "d"]) {
      await stage.given.order({
        email: `${who}@example.com`,
        lines: [{ coffee: GUJI, size: "2 lb", quantity: 5 }],
      });
    }
    await buy("dana@example.com", "Dana Kim", {
      lines: [{ coffee: "cedar-and-sons/colombia-pink-bourbon" }],
    });
    await stage.given.clock({ to: "2028-01-31T16:05:00Z" });
    expect(await mails(ANA, "tax_form_ready")).toEqual([]);
    await stage.given.clock({ to: "2028-02-01T16:05:00Z" });
    const [mail] = await mails(ANA, "tax_form_ready");
    expect(mail?.subject).toBe("Your 1099-K for 2027 is ready");
    expect(mail?.text).toContain("/roaster/blue-door/payouts/year/2027");
    expect(await mails("theo@cedarandsons.example", "tax_form_ready")).toEqual([]);
  });

  it("tells a listed roastery how many looked, until it says stop", async () => {
    const seen = (kind: "view" | "outbound_click") =>
      stage.browser().raw({
        method: "POST",
        url: pathOf(listingSeen, { params: { listing } }),
        body: { kind },
        headers: { "user-agent": `Browser ${Math.random()}` },
      });
    for (const kind of ["view", "view", "outbound_click"] as const) {
      expect((await seen(kind)).statusCode).toBeLessThan(300);
    }
    await stage.given.clock({ to: "2027-04-30T13:05:00Z" });
    expect(await mails(SHOP_MAIL, "how_many_looked")).toEqual([]);
    await stage.given.clock({ to: "2027-05-01T13:05:00Z" });
    const [mail] = await mails(SHOP_MAIL, "how_many_looked");
    expect(mail?.subject).toBe("2 people looked at your page in April");
    expect(mail?.text).toContain("Went to your website: 1");
    expect(mail?.text).toContain(`/claim/${listing}`);
    // A month in which nobody looked is no news.
    await stage.given.clock({ to: "2027-06-01T13:05:00Z" });
    expect(await mails(SHOP_MAIL, "how_many_looked")).toHaveLength(1);
    await seen("view");
    await stage.browser().raw({ method: "POST", url: new URL(mail?.stopUrl ?? "").pathname });
    await stage.given.clock({ to: "2027-07-01T13:05:00Z" });
    expect(await mails(SHOP_MAIL, "how_many_looked")).toHaveLength(1);
  });
});
