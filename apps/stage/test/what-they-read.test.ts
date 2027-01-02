import {
  cannotMake,
  getOrder,
  getShopOrder,
  getToday,
  home,
  keepPhone,
  listOrders,
  listShopOrders,
  payPostage,
} from "@eightblocks/contracts";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { adminUrl, type StageForTest, startStage } from "./harness";

// The same order stands on many pages: its own, the list, the bar at home, the page of the shop, and in our letters. Whatever happens to it, all of them
// say what is true, and nobody is asked about a bag that cannot go anywhere. Today is Thursday, April 15, 2027.

const GUJI = "blue-door/ethiopia-guji-hambela";
const params = { shop: "blue-door" };
const PHONE = "the-address-of-the-iphone-of-dana";

describe.skipIf(!adminUrl)("what they read", () => {
  let stage: StageForTest;
  beforeEach(async () => {
    stage = await startStage();
  });
  afterEach(async () => {
    expect(stage.problems).toEqual([]);
    await stage.close();
  });

  const buys = async () => {
    const dana = await stage.customer();
    await dana.browser.call(keepPhone, { body: { platform: "ios", token: PHONE } });
    const { number } = await stage.given.order({
      email: dana.email,
      name: "Dana Kim",
      lines: [{ coffee: GUJI }],
    });
    const at = { params: { number } };
    return {
      ...dana,
      number,
      at,
      order: () => dana.browser.call(getOrder, at),
      inList: async () => {
        const { now, earlier } = await dana.browser.call(listOrders, { query: {} });
        return [...now, ...earlier].find((x) => x.number === number);
      },
      live: async () => (await dana.browser.call(home, { query: {} })).live,
      letters: async () => (await stage.given.mails({ to: dana.email })).map((m) => m.template),
    };
  };
  const to = (day: string, hour = "10:10") => stage.given.clock({ to: `2027-04-${day}T${hour}:00-05:00` });
  const lettersOfTheShop = async () =>
    (await stage.given.mails({})).filter((m) => m.to.endsWith("bluedoorroasters.example"));

  it("a roast that is stopped before “Ready” is not late: nobody can call it ready", async () => {
    const dana = await buys();
    await stage.given.until({ number: dana.number, status: "roasted" });
    await stage.given.stopBatch({
      shop: params.shop,
      coffee: "ethiopia-guji-hambela",
      roastedOn: (await dana.order()).roastedOn ?? "",
      kind: "quality",
      message: "It came out too dark. Sorry!",
    });
    for (const day of ["21", "22", "23"]) await to(day);
    for (const o of [await dana.order(), await dana.inList(), await dana.live()])
      expect(o?.state).toMatchObject({ is: "asks", about: "stop", meanwhile: { is: "stays_in_shop" } });
    expect(await dana.letters()).not.toContain("not_ready");
    expect((await lettersOfTheShop()).map((m) => m.template)).not.toContain("did_you_roast");

    const jamie = await stage.team("jamie");
    const page = await jamie.call(getShopOrder, { params: { ...params, number: dana.number } });
    expect(page.can).toEqual([]);
    expect((await jamie.call(getToday, { params })).late).toEqual([]);
  });

  it("a bag from the shelf that goes in the mail is not ready anymore", async () => {
    for (const from of ["ready", "expired"] as const) {
      const dana = await buys();
      await stage.given.until({ number: dana.number, status: from });
      await stage.settle();
      const { shipInstead } = await dana.order();
      const answer = await dana.browser.call(payPostage, {
        ...dana.at,
        body: {
          address: {
            recipient: "Dana Kim",
            street: "2718 W Palmer St",
            unit: "Apt 2",
            city: "Chicago",
            region: "IL",
            postalCode: "60647",
            overruled: true,
          },
          cardToken: "card_visa_4242",
          totalCents: shipInstead?.cents ?? 0,
        },
      });
      expect(answer.status).toBe("paid");
      await stage.settle();
      const roasted = { state: { is: "roasted" }, get: "shipping" };
      expect(await dana.order()).toMatchObject({ ...roasted, readyAt: null });
      expect(await dana.inList()).toMatchObject(roasted);
      expect(await dana.live()).toMatchObject({ ...roasted, number: dana.number });
      const jamie = await stage.team("jamie");
      const toShip = await jamie.call(listShopOrders, { params, query: { show: "to_ship" } });
      expect(toShip.orders.map((o) => o.number)).toContain(dana.number);
      await stage.given.until({ number: dana.number, status: "shipped" });
      expect(await dana.order()).toMatchObject({ state: { is: "on_its_way" } });
    }
  });

  it("nobody pressed “All roasted”: every page says the same about it", async () => {
    const dana = await buys();
    const reads = async () => [
      (await dana.order()).state,
      (await dana.inList())?.state,
      (await dana.live())?.state,
    ];
    const all = (state: object) => [state, state, state];
    const place = { is: "in_a_roast" };
    // Only the shop is asked in the evening of the roast day.
    await to("20", "18:16");
    expect((await lettersOfTheShop()).map((m) => m.template)).toContain("did_you_roast");
    expect(await reads()).toMatchObject(all(place));
    await to("21", "07:00");
    expect(await reads()).toMatchObject(all({ is: "not_ready", isEarly: true, place }));
    await to("21", "10:20");
    expect(await reads()).toMatchObject(all({ is: "not_ready", isEarly: false, place }));
  });

  it("two people of the shop press “We cannot make it”, and the customer is asked once", async () => {
    const dana = await buys();
    const [ana, jamie] = [await stage.team("ana"), await stage.team("jamie")];
    const at = { params: { ...params, number: dana.number } };
    for (const b of [ana, jamie]) await b.call(cannotMake, { ...at, body: { reason: "green_late" } });
    await stage.settle();
    expect((await dana.letters()).filter((t) => t === "cannot_make")).toHaveLength(1);
    expect((await jamie.call(getShopOrder, at)).can).not.toContain("cannot_make");
  });
});
