import {
  answerChoice,
  atCounter,
  cancelOrder,
  changeOrder,
  getOrder,
  getPulse,
  getRoast,
  getShopOrder,
  getToday,
  type InputOf,
  keepTeamPhone,
  listShopNotes,
  markReady,
  markRoasted,
  sayGotIt,
  sayHere,
  takeOffShelf,
  tickPacked,
} from "@eightblocks/contracts";
import { sql } from "kysely";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { adminUrl, type Browser, type StageForTest, startStage } from "./harness";

// A bag that is ready was sold. It stands with those that anybody at the counter can buy, so somebody has to take it away now, whatever else is in
// the order and however it leaves. Today is Thursday, April 15, 2027, 9:12 in the morning.

const shop = "blue-door";
const [HOUSE, GUJI] = [`${shop}/house-espresso`, `${shop}/ethiopia-guji-hambela`];
const [THU, TUE] = ["2027-04-15", "2027-04-20"];

describe.skipIf(!adminUrl)("a ready bag was sold", () => {
  let stage: StageForTest;
  let ana: Browser;
  let elena: { readonly email: string; readonly browser: Browser };
  beforeEach(async () => {
    stage = await startStage();
    const { person } = await stage.given.signedIn({ email: "ana@bluedoorroasters.example" });
    ana = await stage.browser().signIn(person);
    elena = await stage.customer();
    await stage.rows(sql`update product_variant v set ready_quantity = 2, ready_roasted_on = '2027-04-13'
      from product p where p.id = v.product_id and p.slug = 'house-espresso' and v.size_label = '12 oz'`);
  });
  afterEach(async () => {
    expect(stage.problems).toEqual([]);
    await stage.close();
  });
  const today = () => ana.call(getToday, { params: { shop } });
  const pulse = () => ana.call(getPulse, { params: { shop }, body: {} });
  const mixed = async () =>
    (
      await stage.given.order({
        email: elena.email,
        name: "Elena Ruiz",
        lines: [{ coffee: HOUSE, from: "shelf" }, { coffee: GUJI }],
      })
    ).number;
  const tick = (bags: { item: string; bag: number }[], packed = true) =>
    ana.call(tickPacked, { params: { shop }, body: { bags, packed } });
  const told = async () => {
    await stage.settle();
    const { notes } = await ana.call(listShopNotes, { params: { shop } });
    return notes.filter((n) => n.title.startsWith("Set aside")).map((n) => [n.title, n.body]);
  };

  it("the rest of the order is roasted on Tuesday: somebody keeps this bag until then, and Elena hears nothing", async () => {
    const number = await mixed();
    expect(await told()).toEqual([
      ["Set aside 1 House Espresso for Elena R.", "Keep it. The rest is roasted on Tuesday, April 20."],
    ]);
    const { toKeep, toSetAside } = await today();
    expect(toSetAside).toEqual([]);
    expect(toKeep).toEqual([expect.objectContaining({ number, coffees: "House Espresso, 12 oz", bags: 1 })]);
    const keep = toKeep[0]?.keep ?? { until: null, bags: [] };
    expect(keep).toMatchObject({ until: TUE, bags: [{ bag: 1 }] });
    expect((await pulse()).toSetAside).toEqual([expect.objectContaining({ number, keep })]);

    const { stamp } = await pulse();
    await tick(keep.bags);
    expect(await today()).toMatchObject({ toKeep: [], toSetAside: [] });
    const after = await pulse();
    expect(after.toSetAside).toEqual([]);
    expect(after.stamp).not.toBe(stamp);
    expect(await elena.browser.call(getOrder, { params: { number } })).toMatchObject({ status: "placed" });
    // It was the wrong bag.
    await tick(keep.bags, false);
    expect((await today()).toKeep).toHaveLength(1);
    await tick(keep.bags);

    // On Tuesday the list says that this one goes with it.
    await stage.given.clock({ to: `${TUE}T13:20:00Z` });
    const plan = await ana.call(getRoast, { params: { shop, on: TUE } });
    expect(plan.bagsToPack).toEqual([expect.objectContaining({ alsoFrom: "2027-04-13", waitsFor: null })]);
    await ana.call(markRoasted, { params: { shop, id: plan.id }, body: { products: null } });
    expect((await today()).toSetAside).toEqual([expect.objectContaining({ number, bags: 2 })]);
    expect(await ana.call(markReady, { params: { shop }, body: { numbers: [number] } })).toMatchObject({
      ready: [number],
    });
  });

  it("whoever stands in the shop already rings for it, and the shop reads where it stands", async () => {
    const { number } = await stage.given.order({
      email: elena.email,
      name: "Elena Ruiz",
      lines: [{ coffee: HOUSE, from: "shelf" }],
    });
    const body = { platform: "ios", token: "phone-of-ana", timeZone: "America/Chicago" } as const;
    await ana.call(keepTeamPhone, { body });
    await pulse();
    const params = { number };
    expect(await elena.browser.call(sayHere, { params, body: { what: "counter" } })).toMatchObject({
      state: "told",
    });
    const here = async () => (await pulse()).here;
    expect(await here()).toMatchObject([{ name: "Elena R.", orders: [{ number, fromShelf: true }] }]);
    // Somebody has set it aside: from now on it stands under her name.
    await ana.call(markReady, { params: { shop }, body: { numbers: [number] } });
    expect(await here()).toMatchObject([{ name: "Elena R.", orders: [{ number, fromShelf: false }] }]);
  });

  it("she takes a ready bag along before anybody has set it aside", async () => {
    const { number } = await stage.given.order({
      email: elena.email,
      name: "Elena Ruiz",
      lines: [{ coffee: HOUSE, from: "shelf" }],
    });
    await elena.browser.call(sayGotIt, { params: { number } });
    expect(await elena.browser.call(getOrder, { params: { number } })).toMatchObject({ status: "fulfilled" });
    expect((await today()).toSetAside).toEqual([]);
  });

  it("somebody buys it late in the evening: no phone makes a sound, and it stands on the first page in the morning", async () => {
    const body = { platform: "android", token: "phone-of-ana", timeZone: "America/Chicago" } as const;
    await ana.call(keepTeamPhone, { body });
    const heard = () =>
      stage.outside.notices
        .on("phone-of-ana")
        .filter((n) => n.title.startsWith("Set aside"))
        .map((n) => ({ urgent: n.urgent, sound: n.sound }));
    await mixed();
    await stage.settle();
    // The shop is open, and somebody could sell this bag in the next minute.
    expect(heard()).toEqual([{ urgent: true, sound: "once" }]);
    await stage.given.clock({ to: `${THU}T23:10:00-05:00` });
    const number = await mixed();
    await stage.settle();
    expect(heard()).toEqual([
      { urgent: true, sound: "once" },
      { urgent: false, sound: "none" },
    ]);
    await stage.given.clock({ to: "2027-04-16T08:05:00-05:00" });
    expect((await today()).toKeep.map((l) => l.number)).toContain(number);
  });

  it("once it is set aside, its grind and the name on it stay, and the other bag can still change", async () => {
    const number = await mixed();
    const page = () => elena.browser.call(getOrder, { params: { number } });
    const change = (body: InputOf<typeof changeOrder>["body"]) =>
      elena.browser.ask(changeOrder, { params: { number }, body });
    const of = async (name: string) => (await page()).items.find((i) => i.name === name)?.id ?? "";
    const [house, guji] = [await of("House Espresso"), await of("Ethiopia Guji Hambela")];
    expect((await page()).items.map((i) => i.isSetAside)).toEqual([false, false]);
    expect((await change({ grinds: { [house]: "espresso" } })).status).toBe(200);
    await tick((await today()).toKeep[0]?.keep.bags ?? []);
    expect((await page()).items.map((i) => [i.name, i.isSetAside])).toEqual([
      ["Ethiopia Guji Hambela", false],
      ["House Espresso", true],
    ]);
    const why = { code: "too_late", details: { why: "set_aside" } };
    expect(await change({ grinds: { [house]: "drip" } })).toMatchObject(why);
    expect(await change({ name: "Marco Ruiz" })).toMatchObject(why);
    expect((await change({ grinds: { [guji]: "drip" } })).status).toBe(200);
    expect((await page()).items.map((i) => i.grind)).toEqual(["drip", "espresso"]);
  });

  it("she cancels: it can be bought again at once, or as soon as somebody has put it back", async () => {
    const left = async () =>
      (
        await stage.rows(sql`select v.ready_quantity from product_variant v join product p on p.id = v.product_id
          where p.slug = 'house-espresso' and v.size_label = '12 oz'`)
      ).map((r) => r.ready_quantity)[0];
    const cancel = (number: string) => elena.browser.call(cancelOrder, { params: { number } });
    const first = await mixed();
    expect(await left()).toBe(1);
    await cancel(first);
    // Nobody had touched it.
    expect(await left()).toBe(2);
    expect(await today()).toMatchObject({ toKeep: [], offShelf: [] });

    const second = await mixed();
    await tick((await today()).toKeep[0]?.keep.bags ?? []);
    await cancel(second);
    // It stands apart, with a name on it. So nobody finds it among the ready bags, and nobody can buy it.
    expect(await left()).toBe(1);
    expect((await today()).offShelf).toEqual([
      expect.objectContaining({
        number: second,
        coffees: "House Espresso, 12 oz",
        bags: 1,
        because: "money_back",
        sellable: 1,
      }),
    ]);
    const params = { shop, number: second };
    expect(await ana.call(takeOffShelf, { params, body: { sellAgain: true } })).toEqual({ bags: 1 });
    expect(await left()).toBe(2);
    expect((await today()).offShelf).toEqual([]);

    // The tablet had no signal, and she was faster than the tap.
    const third = await mixed();
    const { bags } = (await today()).toKeep[0]?.keep ?? { bags: [] };
    await cancel(third);
    expect(await left()).toBe(2);
    await tick(bags);
    expect(await left()).toBe(1);
    expect((await today()).offShelf).toEqual([expect.objectContaining({ number: third, sellable: 1 })]);
    await tick(bags, false);
    expect(await left()).toBe(2);
    expect((await today()).offShelf).toEqual([]);
  });

  it("it goes in a box: nobody else buys it meanwhile", async () => {
    const { number } = await stage.given.order({
      email: elena.email,
      name: "Elena Ruiz",
      ship: [shop],
      lines: [{ coffee: HOUSE, from: "shelf", quantity: 2 }],
    });
    expect(await told()).toEqual([["Set aside 2 House Espresso for Elena R.", "It goes in a box."]]);
    const { toKeep, toShip } = await today();
    expect(toShip.map((l) => l.number)).toEqual([number]);
    expect(toKeep[0]?.keep).toMatchObject({ until: null, bags: [{ bag: 1 }, { bag: 2 }] });
    // One of the two is there. The other one still has to be found.
    await tick(toKeep[0]?.keep.bags.slice(0, 1) ?? []);
    expect((await today()).toKeep).toHaveLength(1);
    await tick(toKeep[0]?.keep.bags ?? []);
    expect(await today()).toMatchObject({ toKeep: [], toShip: [{ number }] });
  });

  it("there is none: she is asked about this bag only, and nobody can buy one any more", async () => {
    const number = await mixed();
    const at = { shop, number };
    const { items } = await ana.call(getShopOrder, { params: at });
    const house = items.find((i) => i.name === "House Espresso")?.id ?? null;
    const body = { what: "none_left" as const, item: house, because: "not_found" as const };
    await ana.call(atCounter, { params: at, body });
    const page = () => elena.browser.call(getOrder, { params: { number } });
    expect(await page()).toMatchObject({
      status: "placed",
      roastOn: TUE,
      choice: { kind: "cannot_make", isPart: true, coffees: ["House Espresso"] },
    });
    expect((await today()).toKeep).toEqual([]);
    expect(
      await stage.rows(sql`select v.ready_quantity from product_variant v join product p on p.id = v.product_id
        where p.slug = 'house-espresso' and v.size_label = '12 oz'`),
    ).toEqual([{ ready_quantity: 0 }]);
    await elena.browser.call(answerChoice, { params: { number }, body: { option: "refund" } });
    expect(await page()).toMatchObject({
      status: "placed",
      choice: null,
      roastOn: TUE,
      items: [{ name: "Ethiopia Guji Hambela" }],
      without: [{ name: "House Espresso" }],
    });
  });
});
