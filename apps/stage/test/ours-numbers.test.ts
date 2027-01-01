import { getHowItGoes } from "@eightblocks/contracts";
import { sql } from "kysely";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { adminUrl, type StageForTest, startStage } from "./harness";

// Whether Eight Blocks works, in a few numbers (Web 10.29). It is Thursday, April 15, 2027. Where good begins and where a warning
// does is tested in packages/core/src/quality/how-it-goes.test.ts, so here it is about what is counted.

const GUJI = "blue-door/ethiopia-guji-hambela";
const PINK = "cedar-and-sons/colombia-pink-bourbon";

describe.skipIf(!adminUrl)("the numbers of our own", () => {
  let stage: StageForTest;
  beforeEach(async () => {
    stage = await startStage();
  });
  afterEach(async () => {
    expect(stage.problems).toEqual([]);
    await stage.close();
  });
  /** Somebody bought a bag on this day. */
  const bought = async (
    who: string,
    on: string,
    more: Partial<Parameters<typeof stage.given.order>[0]> = {},
  ) => {
    const { number } = await stage.given.order({
      email: `${who}@example.com`,
      name: who,
      lines: [{ coffee: GUJI }],
      ...more,
    });
    await stage.world.run(sql`
      update checkout set paid_at = ${`${on}T17:00:00Z`}::timestamptz
      where id = (select checkout_id from orders where number = ${number})`);
    return number;
  };
  const look = async (city?: string) =>
    (await stage.us()).call(getHowItGoes, { query: city ? { city } : {} });

  it("is empty before the first order, and says so", async () => {
    const page = await look();
    expect(page.weeks).toHaveLength(8);
    expect(page.weeks.at(-1)).toEqual({
      from: "2027-04-05",
      until: "2027-04-11",
      orders: 0,
      coffeeCents: 0,
      newCustomers: 0,
    });
    expect(page.orders).toBe("too_few");
    expect(page.largestShop).toBeNull();
    for (const share of Object.values(page.shares)) expect(share).toMatchObject({ of: 0, bps: null });
  });

  it("counts whole weeks, new people once, and nothing that is no order", async () => {
    await bought("ada", "2027-03-31");
    await bought("ada", "2027-04-06");
    // Two roasters in one payment are two orders of one new person.
    await stage.given.order({
      email: "ben@example.com",
      name: "Ben",
      lines: [{ coffee: GUJI }, { coffee: PINK }],
    });
    await stage.world.run(sql`
      update checkout set paid_at = '2027-04-11T23:00:00-05:00' 
        where customer_id = (select id from customer where email = 'ben@example.com')`);
    // This week is not over, and an order that was called off is none.
    await bought("cleo", "2027-04-13");
    const off = await bought("dan", "2027-04-07");
    await stage.given.change({ table: "orders", where: { number: off }, set: { status: "cancelled" } });
    const { weeks } = await look();
    expect(weeks.slice(-2).map((x) => [x.from, x.orders, x.newCustomers])).toEqual([
      ["2027-03-29", 1, 1],
      ["2027-04-05", 3, 1],
    ]);
    expect(weeks.at(-1)?.coffeeCents).toBeGreaterThan(6000);
  });

  it("counts who comes back within sixty days of the first order", async () => {
    await bought("ada", "2027-01-10");
    await bought("ada", "2027-03-01");
    await bought("ben", "2027-01-10");
    // On the 61st day.
    await bought("ben", "2027-03-13");
    await bought("cleo", "2027-02-01");
    // Too long ago, and too fresh to say.
    await bought("dan", "2026-11-20");
    await bought("dan", "2026-12-01");
    await bought("eve", "2027-03-01");
    expect((await look()).shares.again).toMatchObject({ part: 1, of: 3, bps: 3333, verdict: "too_few" });
  });

  it("counts boxes to people nearby, promises, regular orders and the largest shop, and each city by itself", async () => {
    const first = await bought("ada", "2027-04-02");
    // Cedar & Sons is in Pilsen. One box goes around the corner, one to Milwaukee.
    await bought("ben", "2027-04-02", {
      lines: [{ coffee: PINK }],
      ship: ["cedar-and-sons"],
      address: { street: "1800 S Racine Ave", postalCode: "60608" },
    });
    await bought("cleo", "2027-04-02", {
      lines: [{ coffee: PINK }],
      ship: ["cedar-and-sons"],
      address: { street: "200 E Wells St", city: "Milwaukee", postalCode: "53202" },
    });
    await stage.given.signedIn({ email: "dana@example.com", name: "Dana Kim" });
    await bought("dana", "2027-04-02", { everyWeeks: 2 });
    await stage.world.run(sql`update subscription set agreed_at = '2027-02-01T17:00:00Z'`);

    const page = await look();
    expect(page.shares.nearby_pickup).toMatchObject({ part: 2, of: 3 });
    expect(page.shares.stops).toMatchObject({ part: 0, of: 1, bps: 0 });
    expect(page.shares.largest_shop).toMatchObject({ part: 2, of: 4, bps: 5000 });
    expect(page.largestShop).toBe("Blue Door Roasters");
    expect(page.cities).toContainEqual({ slug: "chicago", name: "Chicagoland" });
    expect((await look("chicago")).shares.largest_shop.of).toBe(4);
    expect((await look("milwaukee")).shares.largest_shop.of).toBe(0);

    await stage.world.run(
      sql`update subscription set status = 'stopped', stopped_at = '2027-04-10T17:00:00Z', stopped_because = 'customer'`,
    );
    expect((await look()).shares.stops).toMatchObject({ part: 1, of: 1, bps: 10_000 });

    // Nobody made it ready until its time was over.
    await stage.given.clock({ to: "2027-04-28T15:00:00Z" });
    const late = (await look()).shares.on_time;
    expect(late.of).toBeGreaterThanOrEqual(1);
    expect(late.part).toBe(0);
    expect(first).toMatch(/^EB-/);
  }, 60_000);
});
