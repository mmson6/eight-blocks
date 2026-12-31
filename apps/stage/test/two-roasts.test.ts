import {
  addDaysOff,
  answerChoice,
  atCounter,
  cancelRoast,
  getOrder,
  getPulse,
  getRoast,
  getShopOrder,
  getStickers,
  getToday,
  handOver,
  markReady,
  markRoasted,
  moveRoast,
  pay,
  roastEarly,
  sayNewTime,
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
const RWANDA = { coffee: `${shop}/rwanda-nyamasheke` };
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
  const roasted = async (on: string, products: string[] | null = null) =>
    ana.call(markRoasted, { params: await params(on), body: { products } });
  /** The day on her Guji, and on her Brazil. */
  const daysOfBags = async () => {
    const { items } = await atShop();
    return ["Ethiopia", "Brazil"].map((c) => items.find((i) => i.name.startsWith(c))?.roastedOn);
  };

  it("waits for the later one, and nobody hears of a roast that is only half of it", async () => {
    expect(await hers()).toMatchObject({ status: "placed", roastOn: THU });
    const dana = await stage.given.order({ email: "dana@example.com", name: "Dana Kim", lines: [GUJI] });
    await stage.given.clock(morningOf(TUE));
    expect(await roasted(TUE)).toEqual({ orders: 1 });
    // Everything of Tuesday is done, although one of its orders waits for Thursday.
    expect(await planOf(TUE)).toMatchObject({ status: "roasted", toSetAside: [dana.number] });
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
    expect(await hers()).toMatchObject({ status: "placed", roastOn: THU });

    await stage.given.clock(morningOf(THU));
    expect(await hers()).toMatchObject({ status: "scheduled" });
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
    expect(await planOf(TUE)).toMatchObject({ status: "closed" });
    await roasted(TUE);

    await stage.given.clock(morningOf(THU));
    await roasted(THU);
    await ana.call(undoRoasted, { params: await params(THU) });
    expect(await daysOfBags()).toEqual([TUE, null]);
    expect(await hers()).toMatchObject({ status: "scheduled" });
    await roasted(THU);
    expect(await hers()).toMatchObject({ status: "roasted" });
  });

  it("only some of a roast: the wrong coffee can be taken back, also when no order is complete", async () => {
    const owen = await stage.given.order({
      email: "owen@example.com",
      name: "Owen Lund",
      lines: [GUJI, RWANDA],
    });
    const lee = await stage.given.order({ email: "lee@example.com", name: "Lee Park", lines: [RWANDA] });
    await stage.given.clock(morningOf(TUE));
    const [guji, rwanda] = ["Guji", "Rwanda"].map(
      async (part) => (await planOf(TUE)).coffees.find((c) => c.name.includes(part))?.id ?? "",
    );
    // Nobody waits for the Guji alone: Elena's order waits for Thursday, and Owen's for the Rwanda. The other devices see it all the same.
    const stamp = async () => (await ana.call(getPulse, { params: { shop }, body: {} })).stamp;
    const before = await stamp();
    expect(await roasted(TUE, [(await guji) ?? ""])).toEqual({ orders: 0 });
    expect(await stamp()).not.toBe(before);
    expect(await planOf(TUE)).toMatchObject({ status: "closed", roastedAt: null });
    expect((await planOf(TUE)).undoUntil).toBe(`${TUE}T13:30:00.000Z`);
    await ana.call(undoRoasted, { params: await params(TUE) });
    expect((await planOf(TUE)).coffees.filter((c) => c.roasted)).toEqual([]);

    expect(await roasted(TUE, [(await rwanda) ?? ""])).toEqual({ orders: 1 });
    await stage.given.clock({ minutes: 60 });
    expect(await roasted(TUE)).toEqual({ orders: 1 });
    await ana.call(undoRoasted, { params: await params(TUE) });
    // Lee has heard of the Rwanda an hour ago. That stays.
    const coffees = (await planOf(TUE)).coffees.map((c) => [c.name, c.roasted]);
    expect(coffees).toContainEqual(["Rwanda Nyamasheke", true]);
    expect(coffees).toContainEqual(["Ethiopia Guji Hambela", false]);
    expect((await ana.call(getShopOrder, { params: { shop, number: lee.number } })).status).toBe("roasted");
    expect((await ana.call(getShopOrder, { params: { shop, number: owen.number } })).status).toBe(
      "scheduled",
    );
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
    expect(await hers()).toMatchObject({ status: "roasted" });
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
    expect(await hers()).toMatchObject({ status: "roasted" });
    expect((await ana.call(getToday, { params: { shop } })).toSetAside.map((l) => l.number)).toContain(
      number,
    );
    expect(await ana.call(markReady, { params: { shop }, body: { numbers: [number] } })).toMatchObject({
      ready: [number],
    });
  });

  it("the first one is called off and she takes the money for that bag: the day of the other one stays", async () => {
    await stage.given.clock(morningOf(TUE));
    await ana.call(cancelRoast, { params: await params(TUE), body: { reason: "illness" } });
    await elena.browser.call(answerChoice, { params: { number }, body: { option: "refund" } });
    expect(await hers()).toMatchObject({ status: "placed", roastOn: THU, choice: null });
    await stage.given.clock(morningOf(THU));
    await roasted(THU);
    expect(await hers()).toMatchObject({ status: "roasted" });
    const { items, without } = await atShop();
    expect(items.map((i) => [i.name, i.roastedOn])).toEqual([["Brazil Cerrado", THU]]);
    expect(without.map((i) => i.name)).toEqual(["Ethiopia Guji Hambela"]);
  });

  it("the first roast is late: whoever waits for the second one gets no new time", async () => {
    await stage.given.clock({ to: `${TUE}T20:00:00Z` });
    const body = { roastOn: TUE, numbers: null, at: `${WED}T20:00:00Z` };
    expect(await ana.call(sayNewTime, { params: { shop }, body })).toEqual({ orders: 0 });
    expect(await stage.mailsTo(elena.email)).not.toContain("new_time");
  });

  it("one is called off and the other one moves: one question after the other", async () => {
    await stage.given.clock(morningOf(TUE));
    await ana.call(cancelRoast, { params: await params(TUE), body: { reason: "illness" } });
    await ana.call(moveRoast, { params: await params(THU), body: { on: FRI, reason: "illness" } });
    expect(await hers()).toMatchObject({ roastOn: FRI, choice: { kind: "moved", wasOn: THU } });
    await elena.browser.call(answerChoice, { params: { number }, body: { option: "new_day" } });
    // Nobody makes her Guji on Tuesday, and that is still to be said.
    const { choice } = await hers();
    expect(choice).toMatchObject({ kind: "cannot_make", shopSays: "Somebody in the shop is ill." });
    expect(choice?.options).toContain("refund");
    await elena.browser.call(answerChoice, { params: { number }, body: { option: "refund" } });
    expect(await hers()).toMatchObject({ status: "placed", roastOn: FRI, choice: null });
  });

  it("the shop hears what to roast for each of the two days, and a break does not swallow the first one", async () => {
    await stage.given.clock(morningOf(TUE));
    const before = (await stage.given.mails({ to: "ana@bluedoorroasters.example" })).filter(
      (m) => m.template === "before_roast",
    );
    expect(before.map((m) => m.text).join()).toContain("Guji Hambela");
    const off = { from: TUE, until: WED, reason: null };
    expect(await ana.ask(addDaysOff, { params: { shop }, body: off })).toMatchObject({
      code: "too_late",
      details: { why: "has_orders", roasts: [TUE] },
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
    expect(await hers()).toMatchObject({ roastOn: THU, late: "on_time" });
    // Thursday is done, and Tuesday is still open. On the morning of the pickup it stands there as late, with the day that is missing.
    await stage.given.clock(morningOf(THU));
    expect(await roasted(THU)).toEqual({ orders: 0 });
    expect(await late()).toEqual([[number, "roast", TUE]]);
    const id = (await params(TUE)).id;
    await ana.call(markRoasted, { params: { shop, id }, body: { products: null, on: TUE } });
    expect(await hers()).toMatchObject({ status: "roasted", roastedOn: THU });
    expect(await late()).toEqual([]);
  });

  it("the first one is roasted a day early: from then on nothing can be cancelled", async () => {
    expect((await hers()).allowed).toContain("cancel");
    await ana.call(roastEarly, { params: await params(TUE) });
    expect((await hers()).allowed).not.toContain("cancel");
    expect(await hers()).toMatchObject({ status: "placed", roastOn: THU });
  });

  it("one bag is nowhere to be found, and she takes the money for it: the other one can be handed over", async () => {
    for (const day of [TUE, THU]) {
      await stage.given.clock(morningOf(day));
      await roasted(day);
    }
    await ana.call(markReady, { params: { shop }, body: { numbers: [number] } });
    const at = { shop, number };
    const brazil = (await atShop()).items.find((i) => i.name.startsWith("Brazil"))?.id ?? null;
    const body = { what: "none_left" as const, item: brazil, because: "not_found" as const };
    await ana.call(atCounter, { params: at, body });
    await elena.browser.call(answerChoice, { params: { number }, body: { option: "refund" } });
    expect(await hers()).toMatchObject({ status: "roasted", choice: null });
    await ana.call(handOver, { params: at, body: { proof: "name" } });
    expect(await hers()).toMatchObject({ status: "fulfilled" });
  });

  it("the same coffee in two grinds is one coffee in every sentence", async () => {
    const lee = await stage.customer("Lee Park");
    const twice = await stage.given.order({ email: lee.email, lines: [GUJI, { ...GUJI, grind: "drip" }] });
    await stage.given.clock(morningOf(TUE));
    await ana.call(moveRoast, { params: await params(TUE), body: { on: WED, reason: "repair" } });
    await stage.settle();
    const letters = async () => await stage.given.mails({ to: lee.email });
    const moved = (await letters()).find((m) => m.template === "roast_moved");
    expect(moved?.text).toContain("Your Ethiopia Guji Hambela now roasts Wed, Apr 21");
    const seen = await lee.browser.call(getOrder, { params: { number: twice.number } });
    expect(seen).toMatchObject({ items: [{}, {}], choice: { coffees: ["Ethiopia Guji Hambela"] } });
    await stage.given.clock(morningOf(WED));
    await roasted(WED);
    // The tap can be taken back for a while.
    await stage.given.clock({ minutes: 30 });
    const done = (await letters()).find((m) => m.template === "just_roasted");
    expect(done?.subject).toBe("Your Ethiopia Guji Hambela was roasted today");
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
    expect(await page()).toMatchObject({ status: "placed", roastOn: TUE, roastedOn: null });
    await stage.given.clock(morningOf(TUE));
    await roasted(TUE);
    expect(await page()).toMatchObject({ status: "roasted", roastedOn: TUE });
  });
});
