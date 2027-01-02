import {
  answerChoice,
  cancelRoast,
  getOrder,
  getRoast,
  getShopOrder,
  getStickers,
  getToday,
  markReady,
  markRoasted,
  moveRoast,
  pay,
  startCheckout,
  undoRoasted,
} from "@eightblocks/contracts";
import { sql } from "kysely";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { adminUrl, type Browser, type StageForTest, startStage } from "./harness";

// "One trip" (Web 2.8): one order with a bag from Tuesday's roast and one from Thursday's. It is picked up after the later one, and what happens to
// one roast is nothing about the bag of the other one. Today is Thursday, April 15, 2027.

const [TUE, WED, THU, FRI] = ["2027-04-20", "2027-04-21", "2027-04-22", "2027-04-23"] as const;
const shop = "blue-door";
const GUJI = { coffee: `${shop}/ethiopia-guji-hambela` };
const BRAZIL = { coffee: `${shop}/brazil-cerrado` };
/** 8:20 in Chicago. */
const morningOf = (day: string) => ({ to: `${day}T13:20:00Z` });

describe.skipIf(!adminUrl)("an order with bags from two roasts", () => {
  let stage: StageForTest;
  let ana: Browser;
  let elena: { readonly email: string; readonly browser: Browser };
  let number = "";
  beforeEach(async () => {
    stage = await startStage();
    const { person } = await stage.given.signedIn({ email: "ana@bluedoorroasters.example" });
    ana = await stage.browser().signIn(person);
    elena = await stage.customer();
    number = (await stage.given.order({ email: elena.email, lines: [GUJI, BRAZIL] })).number;
  });
  afterEach(async () => {
    expect(stage.problems).toEqual([]);
    await stage.close();
  });
  const hers = () => elena.browser.call(getOrder, { params: { number } });
  const atShop = () => ana.call(getShopOrder, { params: { shop, number } });
  const planOf = (on: string) => ana.call(getRoast, { params: { shop, on } });
  const params = async (on: string) => ({ shop, id: (await planOf(on)).id });
  const roasted = async (on: string) =>
    ana.call(markRoasted, { params: await params(on), body: { products: null } });
  /** The day on her Guji, and on her Brazil. */
  const daysOfBags = async () => {
    const { items } = await atShop();
    return ["Ethiopia", "Brazil"].map((c) => items.find((i) => i.name.startsWith(c))?.roastedOn);
  };

  it("waits for the later one, and nobody hears of a roast that is only half of it", async () => {
    expect(await hers()).toMatchObject({ state: { is: "in_a_roast", isOpen: true }, roastOn: THU });
    const dana = await stage.given.order({ email: "dana@example.com", name: "Dana Kim", lines: [GUJI] });
    await stage.given.clock(morningOf(TUE));
    expect(await roasted(TUE)).toEqual({ orders: 1 });
    // Everything of Tuesday is done, although one of its orders waits for Thursday.
    expect(await planOf(TUE)).toMatchObject({ state: { is: "roasted" }, toSetAside: [dana.number] });
    expect(await daysOfBags()).toEqual([TUE, null]);
    expect((await planOf(TUE)).bagsToPack.map((b) => [b.name, b.waitsFor])).toContainEqual([
      expect.stringMatching(/^Dana K/),
      null,
    ]);
    expect((await planOf(TUE)).bagsToPack.map((b) => b.waitsFor)).toContain(THU);
    // Whoever packs on Thursday reads that another bag of it is here already.
    expect((await planOf(THU)).bagsToPack.map((b) => [b.waitsFor, b.alsoFrom])).toEqual([[null, TUE]]);
    await stage.given.clock({ minutes: 11 });
    expect(await stage.mailsTo(elena.email)).not.toContain("just_roasted");
    expect(await hers()).toMatchObject({ state: { is: "in_a_roast", isOpen: true }, roastOn: THU });

    await stage.given.clock(morningOf(THU));
    expect(await hers()).toMatchObject({ state: { is: "in_a_roast", isOpen: false } });
    expect(await roasted(THU)).toEqual({ orders: 1 });
    expect(await daysOfBags()).toEqual([TUE, THU]);
    await stage.given.clock({ minutes: 11 });
    const mail = (await stage.given.mails({ to: elena.email })).find((m) => m.template === "just_roasted");
    expect(mail?.subject).toBe("Your Brazil Cerrado was roasted today");
    expect(mail?.text).toContain("The Guji Hambela is from Tue, Apr 20.");
    expect((await ana.call(getToday, { params: { shop } })).toSetAside.map((l) => l.number)).toContain(
      number,
    );
  });

  it("each bag has the day of its own roast on its sticker and on her page, also before anybody has roasted", async () => {
    const stickers = async (query: { roast?: string; order?: string }) =>
      (await ana.call(getStickers, { params: { shop }, query })).stickers.map((s) => [
        s.coffee.split(" ")[0],
        s.roastedOn,
        s.best?.from,
      ]);
    expect(await stickers({ roast: TUE })).toEqual([["Ethiopia", TUE, "2027-04-27"]]);
    expect(await stickers({ roast: THU })).toEqual([["Brazil", THU, "2027-04-29"]]);
    expect(new Set((await stickers({ order: number })).map(([, on]) => on))).toEqual(new Set([TUE, THU]));
    const best = async () => (await hers()).items.map((i) => i.best?.from).sort();
    expect(await best()).toEqual(["2027-04-27", "2027-04-29"]);
    await stage.given.clock(morningOf(TUE));
    await roasted(TUE);
    expect(await best()).toEqual(["2027-04-27", "2027-04-29"]);
    expect(await stickers({ roast: TUE })).toEqual([["Ethiopia", TUE, "2027-04-27"]]);
  });

  it("an undo takes back what this tap has said, and nothing of the roast before", async () => {
    await stage.given.clock(morningOf(TUE));
    await roasted(TUE);
    await ana.call(undoRoasted, { params: await params(TUE) });
    expect(await daysOfBags()).toEqual([null, null]);
    expect(await planOf(TUE)).toMatchObject({ state: { is: "closed" } });
    await roasted(TUE);

    await stage.given.clock(morningOf(THU));
    await roasted(THU);
    await ana.call(undoRoasted, { params: await params(THU) });
    expect(await daysOfBags()).toEqual([TUE, null]);
    expect(await hers()).toMatchObject({ state: { is: "in_a_roast", isOpen: false } });
    await roasted(THU);
    expect(await hers()).toMatchObject({ state: { is: "roasted" } });
  });

  it("the first roast moves by a day: her day stays, and nobody asks her", async () => {
    await stage.given.clock(morningOf(TUE));
    const body = { on: WED, reason: "repair" as const };
    expect(await ana.call(moveRoast, { params: await params(TUE), body })).toEqual({ orders: 0 });
    expect(await hers()).toMatchObject({ roastOn: THU, choice: null });
    expect((await planOf(WED)).pack.map((p) => p.coffee)).toEqual(["Ethiopia Guji Hambela"]);
    expect((await planOf(THU)).pack.map((p) => p.coffee)).toEqual(["Brazil Cerrado"]);
    expect(await stage.mailsTo(elena.email)).not.toContain("roast_moved");

    // Now the later one. That is her day, and she can take the money instead.
    await stage.given.clock(morningOf(WED));
    await roasted(WED);
    const later = { on: FRI, reason: "repair" as const };
    expect(await ana.call(moveRoast, { params: await params(THU), body: later })).toEqual({ orders: 1 });
    expect(await hers()).toMatchObject({ roastOn: FRI, choice: { kind: "moved", wasOn: THU } });
    expect(await daysOfBags()).toEqual([WED, null]);
  });

  it("the first roast moves behind the second one: then she waits for that day", async () => {
    await stage.given.clock(morningOf(TUE));
    const body = { on: FRI, reason: "repair" as const };
    expect(await ana.call(moveRoast, { params: await params(TUE), body })).toEqual({ orders: 1 });
    expect(await hers()).toMatchObject({ roastOn: FRI, choice: { kind: "moved", wasOn: THU } });
    await stage.given.clock(morningOf(THU));
    await roasted(THU);
    expect(await daysOfBags()).toEqual([null, THU]);
    await stage.given.clock(morningOf(FRI));
    await roasted(FRI);
    expect(await daysOfBags()).toEqual([FRI, THU]);
    expect(await hers()).toMatchObject({ state: { is: "roasted" } });
  });

  it("one roast is called off: she is asked about its bag only, and the other one still comes", async () => {
    await stage.given.clock(morningOf(TUE));
    await roasted(TUE);
    await stage.given.clock(morningOf(THU));
    const body = { reason: "illness" as const };
    expect(await ana.call(cancelRoast, { params: await params(THU), body })).toEqual({ orders: 1 });
    const { choice, money } = await hers();
    expect(choice).toMatchObject({ kind: "cannot_make" });
    // Only the money for this bag.
    expect(choice?.refundCents).toBeLessThan(money.totalCents);
    await elena.browser.call(answerChoice, { params: { number }, body: { option: "refund" } });
    // What is left of it is roasted since Tuesday: it can go on the shelf at once.
    expect(await hers()).toMatchObject({ state: { is: "roasted" } });
    expect((await ana.call(getToday, { params: { shop } })).toSetAside.map((l) => l.number)).toContain(
      number,
    );
    expect(await ana.call(markReady, { params: { shop }, body: { numbers: [number] } })).toMatchObject({
      ready: [number],
    });
  });

  it("somebody forgets to say it on Tuesday: the shop is asked about that day, and not about hers", async () => {
    await stage.given.clock({ to: `${TUE}T23:01:00Z` });
    const late = async () =>
      (await ana.call(getToday, { params: { shop } })).late.map((l) => [l.number, l.what, l.roastOn]);
    expect(await late()).toEqual([[number, "roast", TUE]]);
    const asked = (await stage.given.mails({ to: "ana@bluedoorroasters.example" })).find(
      (m) => m.template === "did_you_roast",
    );
    expect(asked?.text).toContain(`/roasts/${TUE}`);
    // Her page says Thursday, and that is still true on Wednesday.
    await stage.given.clock({ to: `${WED}T15:00:00Z` });
    expect(await hers()).toMatchObject({ roastOn: THU, state: { is: "in_a_roast", isOpen: true } });
    // Thursday is done, and Tuesday is still open. On the morning of the pickup it stands there as late, with the day that is missing.
    await stage.given.clock(morningOf(THU));
    expect(await roasted(THU)).toEqual({ orders: 0 });
    expect(await late()).toEqual([[number, "roast", TUE]]);
    const id = (await params(TUE)).id;
    await ana.call(markRoasted, { params: { shop, id }, body: { products: null, on: TUE } });
    expect(await hers()).toMatchObject({ state: { is: "roasted" }, roastedOn: THU });
    expect(await late()).toEqual([]);
  });

  it("the last place in the first of two roasts: two people press in the same moment, and one of them gets it", async () => {
    await stage.rows(sql`update roast r set max_bags = 1 + (select sum(i.quantity) from order_item i join orders o on o.id = i.order_id
      where i.roast_id = r.id and o.status = 'placed') where roast_on = ${TUE}
      and roastery_id = (select id from roastery where slug = ${shop})`);
    const sizes = await stage.world.db
      .selectFrom("product_variant as v")
      .innerJoin("product as p", "p.id", "v.product_id")
      .innerJoin("roastery as r", "r.id", "p.roastery_id")
      .select(["v.id", "p.roastery_id as shop"])
      .orderBy("p.slug", "desc")
      .where("r.slug", "=", shop)
      .where("p.slug", "in", ["ethiopia-guji-hambela", "brazil-cerrado"])
      .where("v.size_label", "=", "12 oz")
      .execute();
    const people = await Promise.all([0, 1].map(() => stage.customer()));
    const bags = [];
    // The one also wants a Brazil from Thursday, and the other one only this Guji. Their orders have nothing else in common.
    for (const [i, { email, browser }] of people.entries()) {
      const started = await browser.call(startCheckout, {
        body: {
          lines: sizes.slice(0, 2 - i).map((s) => ({
            variantId: s.id,
            grind: "whole_bean" as const,
            quantity: 1,
            from: "roast" as const,
            saw: null,
          })),
          shops: [{ roasteryId: sizes[0]?.shop ?? "", get: "pickup" as const }],
          email,
          name: "Somebody",
          address: null,
        },
      });
      expect(started.bag.shops[0]?.orders).toHaveLength(1);
      bags.push({ browser, params: { id: started.checkoutId }, totalCents: started.bag.totalCents });
    }
    await Promise.allSettled(
      bags.map(({ browser, params, totalCents }, i) =>
        browser.call(pay, { params, body: { cardToken: `card_424242424242424${i}`, totalCents } }),
      ),
    );
    await stage.settle();
    const [guji] = await stage.rows(sql<{ bags: number; room: number }>`
      select sum(i.quantity)::int as bags, r.max_bags as room from roast r join order_item i on i.roast_id = r.id join orders o on o.id = i.order_id
      where r.roast_on = ${TUE} and r.roastery_id = (select id from roastery where slug = ${shop}) and o.status in ('placed', 'scheduled')
      group by r.id`);
    expect(guji?.bags).toBe(guji?.room);
  });

  it("one bag from the shelf and one that is roasted: it is not roasted before the second one is", async () => {
    await stage.rows(sql`update product_variant v set ready_quantity = 2, ready_roasted_on = '2027-04-13'
      from product p where p.id = v.product_id and p.slug = 'house-espresso' and v.size_label = '12 oz'`);
    const { number: mixed } = await stage.given.order({
      email: elena.email,
      lines: [{ coffee: `${shop}/house-espresso`, from: "shelf" }, GUJI],
    });
    const page = () => elena.browser.call(getOrder, { params: { number: mixed } });
    expect(await page()).toMatchObject({
      state: { is: "in_a_roast", isOpen: true },
      roastOn: TUE,
      roastedOn: null,
    });
    await stage.given.clock(morningOf(TUE));
    await roasted(TUE);
    expect(await page()).toMatchObject({ state: { is: "roasted" }, roastedOn: TUE });
  });
});
