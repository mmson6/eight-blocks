import { getCoffee, getRoaster, home, listCoffees } from "@eightblocks/contracts";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { adminUrl, type StageForTest, startStage } from "./harness";

// The menu of a city is kept for ten seconds (docs/decisions/0028). Every other test runs without that.

const market = "chicago";
const guji = { shop: "blue-door", coffee: "ethiopia-guji-hambela" };

describe.skipIf(!adminUrl)("the menu of a city", () => {
  let stage: StageForTest;
  const queries: number[] = [];
  beforeEach(async () => {
    queries.length = 0;
    stage = await startStage({ KEEP_MENU_SECONDS: "10" }, (text) => {
      const line = JSON.parse(text) as { msg: string; queries: number };
      if (line.msg === "answered") queries.push(line.queries);
    });
  });
  afterEach(() => stage.close());

  const later = (seconds: number) =>
    stage.outside.clock.set(new Date(stage.outside.clock.now().getTime() + seconds * 1000));
  const priceInList = async () => {
    const { coffees } = await stage.browser().call(listCoffees, { query: { market } });
    return coffees.find((c) => c.slug === guji.coffee)?.priceCents;
  };
  const makeDearer = () =>
    stage.world.db
      .updateTable("product_variant")
      .set({ price_cents: 2500 })
      .where("price_cents", "=", 2200)
      .execute();

  it("is read once for everybody who comes in these seconds", async () => {
    await stage.browser().call(home, { query: { market } });
    await stage.browser().call(home, { query: { market } });
    await stage.browser().call(home, { query: { market } });
    const [first = 0, second = 0, third = 0] = queries;
    expect(second).toBeLessThan(first);
    expect(third).toBe(second);
  });

  it("is ten seconds old at most, and a coffee and its shop are never old on their own pages", async () => {
    expect(await priceInList()).toBe(2200);
    await makeDearer();
    expect(await priceInList()).toBe(2200);
    const coffee = await stage.browser().call(getCoffee, { params: guji, query: {} });
    expect(coffee.sizes.map((s) => s.priceCents)).toContain(2500);
    const roaster = await stage.browser().call(getRoaster, { params: { shop: guji.shop }, query: {} });
    expect([...roaster.ready, ...roaster.fromRoasts].find((c) => c.slug === guji.coffee)?.priceCents).toBe(
      2500,
    );
    later(10);
    expect(await priceInList()).toBe(2500);
  });

  it("a roast that closes in these seconds is not offered after its minute", async () => {
    const { coffees } = await stage.browser().call(listCoffees, { query: { market } });
    const [soonest] = coffees
      .flatMap((c) => c.roast ?? [])
      .sort((a, b) => a.orderBy.localeCompare(b.orderBy));
    if (!soonest) throw new Error("No roast takes orders");
    const closes = new Date(soonest.orderBy).getTime();
    stage.outside.clock.set(new Date(closes - 3000));
    const offered = async () =>
      (await stage.browser().call(listCoffees, { query: { market } })).coffees.some(
        (c) => c.roast?.orderBy === soonest.orderBy,
      );
    expect(await offered()).toBe(true);
    stage.outside.clock.set(new Date(closes));
    expect(await offered()).toBe(false);
  });

  it("a call whose line to the database broke leaves nothing behind", async () => {
    const { db } = stage.world;
    await db.schema.alterTable("product_photo").renameTo("product_photo_away").execute();
    await expect(priceInList()).rejects.toThrow();
    await db.schema.alterTable("product_photo_away").renameTo("product_photo").execute();
    expect(await priceInList()).toBe(2200);
    stage.problems.length = 0;
  });
});
