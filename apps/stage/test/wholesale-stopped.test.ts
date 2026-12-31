import {
  beginBusinessRegular,
  cancelBusinessOrder,
  changeBusinessRegular,
  getBusinessBill,
  getBusinessOrder,
  getRoast,
  getShopStop,
  getToday,
  getWholesaleOrder,
  giveNotice,
  listBusinessBills,
  listBusinessRegulars,
  listOurBusinesses,
  lookAtBatch,
  markRoasted,
  payBusinessBill,
  placeBusinessOrder,
  priceSheet,
  reportProblem,
  sendTaps,
  setBusinessRegular,
  undoRoasted,
  wholesaleNotOut,
  wholesaleWentOut,
} from "@eightblocks/contracts";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { adminUrl, type Browser, type StageForTest, startStage } from "./harness";

// A roast is stopped, and a café has ordered from it. It would pour it all day. So nothing of it leaves the shop anymore, what has left comes off the
// invoice by itself, and every letter says what is true for these bags (docs/PROBLEMS.md, part 4; docs/WHOLESALE.md, part 5). And what a regular order
// says when its coffee does not come. Today is Thursday, April 15, 2027. Blue Door roasts its house coffee and Brazil on Thursdays.

const SAM = "sam@fullertonstudio.example";
const HOUSE = "House Espresso";
const BRAZIL = "Brazil Cerrado";
const GUJI = "Ethiopia Guji Hambela";
const shop = { shop: "blue-door" };
const studio = { company: "fullerton-studio" };
const THURSDAY = "2027-04-22";
/** A quarter past two on the day of the roast, and nine on the next morning. */
const [ROASTED, FRIDAY] = ["2027-04-22T19:15:00Z", "2027-04-23T14:00:00Z"];

describe.skipIf(!adminUrl)("cafés, and a coffee that does not come", () => {
  let stage: StageForTest;
  let sam: Browser;
  let ana: Browser;
  beforeEach(async () => {
    stage = await startStage();
    await stage.given.suppliers();
    await stage.given.company({ email: SAM, name: "Fullerton Studio", at: ["blue-door"] });
    sam = await stage.browser().signIn((await stage.given.signedIn({ email: SAM })).person);
    ana = await stage.team("ana");
  });
  afterEach(async () => {
    expect(stage.problems).toEqual([]);
    await stage.close();
  });

  const at = (to: string) => stage.given.clock({ to });
  const lines = async (wanted: Record<string, number>) =>
    Promise.all(
      Object.entries(wanted).map(async ([coffee, bags]) => ({
        rowId: await stage.given.row({ shop: "blue-door", coffee }),
        bags,
      })),
    );
  const order = async (wanted: Record<string, number>): Promise<readonly string[]> => {
    const all = await lines(wanted);
    const { totalCents } = await sam.call(priceSheet, { params: studio, body: { lines: all } });
    const { orders } = await sam.call(placeBusinessOrder, {
      params: studio,
      body: { lines: all, totalCents },
    });
    return orders.map((o) => o.number);
  };
  const one = async (wanted: Record<string, number>) => (await order(wanted))[0] ?? "";
  const theirs = (number: string) => sam.call(getBusinessOrder, { params: { ...studio, number } });
  const atShop = (number: string) => ana.call(getWholesaleOrder, { params: { ...shop, number } });
  const out = (number: string) =>
    ana.ask(wholesaleWentOut, { params: shop, body: { numbers: [number], tracking: null } });
  const plan = (on = THURSDAY) => ana.call(getRoast, { params: { ...shop, on } });
  const roasted = async (products: string[] | null = null, on?: string) =>
    ana.call(markRoasted, {
      params: { ...shop, id: (await plan()).id },
      body: { products, ...(on ? { on } : {}) },
    });
  const stop = (coffee = "house-espresso", more: object = {}) =>
    stage.given.stopBatch({
      shop: "blue-door",
      coffee,
      roastedOn: THURSDAY,
      kind: "safety",
      message: "A piece of metal may be in one of the bags.",
      ...more,
    });
  const letters = async (template: string) =>
    (await stage.given.mails({ to: SAM })).filter((m) => m.template === template);
  const bills = async () => (await sam.call(listBusinessBills, { params: studio })).bills;
  const idOf = async (name: string) => (await plan()).coffees.find((c) => c.name === name)?.id ?? "";

  it("before it left: it comes out of the order, the rest goes, and only that is on the invoice", async () => {
    const number = await one({ [HOUSE]: 2, [BRAZIL]: 1 });
    await at(ROASTED);
    await roasted();
    await stop();
    await stage.settle();
    const [letter, ...others] = await letters("business_stopped");
    expect(others).toEqual([]);
    expect(letter?.subject).toBe("The House Espresso from Blue Door does not come");
    expect(letter?.text).toContain("This coffee stays there.");
    expect(letter?.text).toContain("you pay only for that: 5 lb Brazil Cerrado.");
    expect(letter?.text).not.toContain("serving");

    const page = {
      status: "placed",
      lines: [{ name: BRAZIL, bags: 1 }],
      coffeeCents: 5800,
      stopped: [],
      takenOut: [{ coffee: HOUSE, bags: 2, roastedOn: THURSDAY, kind: "safety" }],
    };
    expect(await theirs(number)).toMatchObject(page);
    expect(await atShop(number)).toMatchObject({ ...page, mayGoOut: true });
    await at(FRIDAY);
    expect((await out(number)).status).toBe(200);
    await stage.given.clock({ minutes: 11 });
    expect((await letters("business_out"))[0]?.text).toContain("5 lb Brazil Cerrado");
    expect(await bills()).toMatchObject([{ coffeeCents: 5800 }]);
  });

  it("nothing else was in it: the order ends, nobody asks whether it went out, and a regular one goes on", async () => {
    const { roasters } = await sam.call(listBusinessRegulars, { params: studio });
    await sam.call(beginBusinessRegular, {
      params: studio,
      body: {
        shopId: roasters[0]?.shop.id ?? "",
        lines: await lines({ [HOUSE]: 1 }),
        everyWeeks: 1,
        firstOn: THURSDAY,
      },
    });
    const regular = async () => (await sam.call(listBusinessRegulars, { params: studio })).regular[0];
    const number = (await regular())?.next?.number ?? "";
    await at("2027-04-20T14:00:00Z");
    await at(ROASTED);
    await roasted();
    await stop("house-espresso", { kind: "quality", message: "It came out too dark. Sorry!" });
    await stage.settle();
    expect(await theirs(number)).toMatchObject({ status: "cancelled", ended: { because: "batch_stopped" } });
    const [letter] = await letters("business_stopped");
    expect(letter?.text).toContain("You owe nothing for it.");
    expect(letter?.text).toContain("Your regular order goes on with the next roast.");
    expect((await regular())?.next).toMatchObject({ roastOn: "2027-04-29", status: "placed" });
    // On Saturday nobody is asked "Did it go out?".
    await at("2027-04-24T16:00:00Z");
    expect(await stage.mailsTo("ana@bluedoorroasters.example")).not.toContain("wholesale_forgotten");
    expect(await bills()).toEqual([]);
  });

  it("our rule has stopped it, and nobody was told: all of it stays in the shop, and every list says so", async () => {
    const number = await one({ [HOUSE]: 2, [BRAZIL]: 1 });
    // Somebody with a bag of the same roast finds something in it.
    const dana = await stage.customer("Dana Kim");
    const hers = await stage.given.order({
      email: dana.email,
      lines: [{ coffee: "blue-door/house-espresso" }],
    });
    await at(ROASTED);
    await roasted();
    await stage.given.until({ number: hers.number, status: "handed_over" });
    expect((await plan()).businesses[0]).toMatchObject({ number, stopped: [], isOut: false });
    await dana.browser.call(reportProblem, {
      params: { number: hers.number },
      body: {
        kind: "foreign_object",
        note: "A small piece of metal.",
        phone: "(773) 555-0118",
        answers: { ill: "no" },
      },
    });
    const [bags] = (await plan()).businesses;
    expect(bags).toMatchObject({ number, stopped: [HOUSE] });
    // The day on which they would bring it.
    await at("2027-04-23T18:00:00Z");
    expect((await ana.call(getToday, { params: shop })).forBusinesses).toMatchObject([
      { number, stopped: [HOUSE] },
    ]);
    expect(await atShop(number)).toMatchObject({
      mayGoOut: false,
      stopped: [{ coffee: HOUSE, kind: "safety", message: null }],
    });
    const no = await out(number);
    expect([no.code, no.details.why]).toEqual(["too_late", "batch_stopped"]);
    // The café reads nothing before somebody has written to it.
    expect((await theirs(number)).stopped).toEqual([]);
    expect(await letters("business_stopped")).toEqual([]);
    // Nobody asks whether it went out.
    await at("2027-04-25T16:00:00Z");
    expect(await stage.mailsTo("ana@bluedoorroasters.example")).not.toContain("wholesale_forgotten");
  });

  it("after it left: “stop serving it”, and it comes off the invoice by itself, once", async () => {
    const number = await one({ [HOUSE]: 2, [BRAZIL]: 1 });
    await at(FRIDAY);
    await roasted(null, THURSDAY);
    await out(number);
    await stop("house-espresso", { kind: "quality", message: "It came out too dark. Sorry!" });
    await stage.settle();
    // $62.00 a bag and its sales tax.
    const page = await theirs(number);
    expect(page).toMatchObject({
      status: "out",
      coffeeCents: 18_200,
      credits: [{ coffeeCents: 12_400, because: "Its roast was stopped: House Espresso" }],
      stopped: [{ coffee: HOUSE, roastedOn: THURSDAY, kind: "quality", message: expect.any(String) }],
    });
    expect((await bills())[0]).toMatchObject({ coffeeCents: 5800 });
    expect(await (await stage.us()).call(listOurBusinesses, {})).toMatchObject({
      month: { coffeeCents: 5800, feeCents: 580, orders: 1 },
      businesses: [{ name: "Fullerton Studio", coffeeCents: 5800 }],
    });
    const [letter] = await letters("business_stopped");
    expect(letter?.text).toContain("Please put it aside.");
    expect(letter?.text).toContain("You do not pay for it. $125.86 are off your invoice already.");
    // Ten minutes after "It went out" its letter names only the other coffee.
    await stage.given.clock({ minutes: 11 });
    const [gone] = await letters("business_out");
    expect(gone?.text).toContain("5 lb Brazil Cerrado");
    expect(gone?.text).toContain("The House Espresso in it is from a roast that was stopped.");
    // The tap cannot be taken back anymore: money would come off a bill on which it never stood.
    expect((await ana.ask(wholesaleNotOut, { params: { ...shop, number } })).code).toBe("too_late");

    // Then somebody finds out that it is worse.
    await stop();
    await stage.settle();
    const all = await letters("business_stopped");
    expect(all).toHaveLength(2);
    expect(all[0]?.text).toContain("Please stop serving it now.");
    expect(all[0]?.text).toContain("It is off your invoice already.");
    expect((await theirs(number)).credits).toHaveLength(1);
    expect((await atShop(number)).stopped).toMatchObject([{ coffee: HOUSE, kind: "safety" }]);
  });

  it("all of it was stopped in the ten minutes after it left: no letter says that it is on its way", async () => {
    const number = await one({ [HOUSE]: 1 });
    await at(FRIDAY);
    await roasted(null, THURSDAY);
    await out(number);
    await stage.given.clock({ minutes: 3 });
    await stop();
    await stage.given.clock({ minutes: 30 });
    expect(await letters("business_out")).toEqual([]);
    expect(await letters("business_stopped")).toHaveLength(1);
    const [bill] = await bills();
    expect(bill?.coffeeCents ?? 0).toBe(0);
  });

  describe("a tablet had no signal when it left", () => {
    /** They bring it at nine. At ten the roast is stopped, and at half past ten the tablet says that it went out. */
    const broughtBefore = async (number: string) => {
      await stage.given.clock({ minutes: 60 });
      await stop();
      await stage.given.clock({ minutes: 30 });
      const jamie = await stage.team("jamie");
      const { taps } = await jamie.call(sendTaps, {
        params: shop,
        body: {
          taps: [
            {
              id: "0c9f7f0e-3f2a-4c56-9d0c-000000000061",
              ago: 90 * 60,
              what: "went_out",
              numbers: [number],
              tracking: null,
            },
          ],
        },
      });
      expect(taps.map((t) => t.state)).toEqual(["done"]);
      await stage.settle();
    };

    it("what the stop had taken out of the order is with them, and now they read what to do with it", async () => {
      const number = await one({ [HOUSE]: 2, [BRAZIL]: 1 });
      await at(FRIDAY);
      await roasted(null, THURSDAY);
      await broughtBefore(number);
      expect(await theirs(number)).toMatchObject({
        status: "out",
        takenOut: [],
        coffeeCents: 18_200,
        credits: [{ coffeeCents: 12_400 }],
        stopped: [{ coffee: HOUSE, kind: "safety" }],
      });
      const [now, before, ...more] = await letters("business_stopped");
      expect(more).toEqual([]);
      expect(before?.text).toContain("This coffee stays there.");
      expect(before?.text).toContain("If you have it already, please do not serve it, and tell Blue Door.");
      expect(now?.text).toContain("Please stop serving it now.");
      expect(await bills()).toMatchObject([{ coffeeCents: 5800 }]);
      await stage.given.clock({ minutes: 11 });
      expect((await letters("business_out"))[0]?.text).toContain("5 lb Brazil Cerrado");
    });

    it("the order had ended with the stop: it is there again, and costs nothing", async () => {
      const number = await one({ [HOUSE]: 1 });
      await at(FRIDAY);
      await roasted(null, THURSDAY);
      await broughtBefore(number);
      expect(await theirs(number)).toMatchObject({
        status: "out",
        ended: null,
        credits: [{ coffeeCents: 6200 }],
      });
      expect((await letters("business_stopped"))[0]?.text).toContain("Please stop serving it now.");
      await stage.given.clock({ minutes: 11 });
      expect(await letters("business_out")).toEqual([]);
      expect((await bills()).reduce((n, b) => n + b.totalCents, 0)).toBe(0);
    });
  });

  it("its invoice is paid: it comes off the next one, and the letter says so", async () => {
    const number = await one({ [HOUSE]: 1 });
    await at(FRIDAY);
    await roasted(null, THURSDAY);
    await out(number);
    await stage.given.clock({ minutes: 30 });
    const [bill] = await bills();
    await sam.call(payBusinessBill, {
      params: { ...studio, number: bill?.number ?? "" },
      body: { cardToken: "card_4242424242424242", totalCents: bill?.totalCents ?? 0 },
    });
    await stop();
    await stage.settle();
    expect((await letters("business_stopped"))[0]?.text).toContain(
      "Its invoice is closed, so $62.93 comes off the next one with coffee from Blue Door.",
    );
    expect(
      (await sam.call(getBusinessBill, { params: { ...studio, number: bill?.number ?? "" } })).totalCents,
    ).toBe(6293);
  });

  it("roasted on the evening before: the bags carry that day, may leave, and a stop of that day finds them", async () => {
    const number = await one({ [HOUSE]: 2 });
    // Wednesday, a quarter past seven, after orders have closed.
    await at("2027-04-22T00:15:00Z");
    expect((await out(number)).details.why).toBe("not_roasted");
    await roasted();
    expect(await atShop(number)).toMatchObject({ mayGoOut: true });
    expect((await out(number)).status).toBe(200);
    const look = await ana.call(lookAtBatch, { params: shop, query: {} });
    const house = look.roasts.filter((r) => r.coffee === HOUSE && r.roastedOn > "2027-04-15");
    expect(house).toMatchObject([{ roastedOn: "2027-04-21", bags: 2 }]);
    const chosen = await ana.call(lookAtBatch, {
      params: shop,
      query: { product: house[0]?.product ?? "", roasted: "2027-04-21" },
    });
    expect(chosen.chosen).toMatchObject({ businesses: ["Fullerton Studio"] });
    await stop("house-espresso", { roastedOn: "2027-04-21" });
    await stage.settle();
    expect(await letters("business_stopped")).toHaveLength(1);
    expect((await theirs(number)).credits).toMatchObject([{ coffeeCents: 12_400 }]);
  });

  it("“All roasted” comes after the stop: whoever has it hears it in that moment", async () => {
    const number = await one({ [HOUSE]: 1 });
    const dana = await stage.customer("Dana Kim");
    await stage.given.order({ email: dana.email, lines: [{ coffee: "blue-door/house-espresso" }] });
    await at("2027-04-22T00:15:00Z");
    // Somebody has stopped the roast of this evening, and the tablet had no signal when it was said that all is roasted.
    await stop("house-espresso", { roastedOn: "2027-04-21" });
    await stage.settle();
    expect(await letters("business_stopped")).toEqual([]);
    await roasted();
    await stage.settle();
    expect(await letters("business_stopped")).toHaveLength(1);
    expect(await theirs(number)).toMatchObject({ status: "cancelled" });
    // Dana hears it too, and nobody tells her that her coffee is fresh from the roaster.
    await stage.given.clock({ minutes: 15 });
    expect(await stage.mailsTo(dana.email)).toContain("do_not_drink");
    expect(await stage.mailsTo(dana.email)).not.toContain("just_roasted");
  });

  it("only some of it is roasted: a coffee that only a café gets still waits, and a tap can be taken back", async () => {
    await one({ [BRAZIL]: 1 });
    const dana = await stage.customer("Dana Kim");
    await stage.given.order({ email: dana.email, lines: [{ coffee: "blue-door/house-espresso" }] });
    await at(ROASTED);
    const [house, brazil] = [await idOf(HOUSE), await idOf(BRAZIL)];
    const states = async () => Object.fromEntries((await plan()).coffees.map((c) => [c.name, c.roasted]));
    await roasted([house]);
    expect((await plan()).status).not.toBe("roasted");
    expect(await states()).toMatchObject({ [HOUSE]: true, [BRAZIL]: false });
    await stage.given.clock({ minutes: 20 });
    await roasted([brazil]);
    expect((await plan()).status).toBe("roasted");
    expect(await states()).toMatchObject({ [HOUSE]: true, [BRAZIL]: true });
    await ana.call(undoRoasted, { params: { ...shop, id: (await plan()).id } });
    expect((await plan()).status).not.toBe("roasted");
    expect(await states()).toMatchObject({ [HOUSE]: true, [BRAZIL]: false });
  });

  it("before the stop a shop reads who has it and who waits for it, and after it whom to call", async () => {
    const number = await one({ [HOUSE]: 1 });
    await stage.given.change({
      table: "company",
      where: { slug: "fullerton-studio" },
      set: { phone: "+17735550142" },
    });
    // A bookshop has ordered some of it as well, and hers is still here.
    const june = { company: "lake-shore-books" };
    await stage.given.company({
      email: "june@lakeshorebooks.example",
      name: "Lake Shore Books",
      at: ["blue-door"],
    });
    const reads = await stage
      .browser()
      .signIn((await stage.given.signedIn({ email: "june@lakeshorebooks.example" })).person);
    const all = await lines({ [HOUSE]: 2 });
    const { totalCents } = await reads.call(priceSheet, { params: june, body: { lines: all } });
    await reads.call(placeBusinessOrder, { params: june, body: { lines: all, totalCents } });
    await at(FRIDAY);
    await roasted(null, THURSDAY);
    await out(number);

    const { product } =
      (await ana.call(lookAtBatch, { params: shop, query: {} })).roasts.find(
        (r) => r.coffee === HOUSE && r.roastedOn === THURSDAY,
      ) ?? {};
    const query = { product: product ?? "", roasted: THURSDAY };
    const { chosen } = await ana.call(lookAtBatch, { params: shop, query });
    expect(chosen).toMatchObject({
      businesses: ["Fullerton Studio", "Lake Shore Books"],
      cafesHave: ["Fullerton Studio"],
      cafesCents: 6200,
    });
    // Whoever packs does not see money.
    const jamie = await stage.team("jamie");
    expect((await jamie.call(lookAtBatch, { params: shop, query })).chosen?.cafesCents).toBeNull();

    const { stopId } = await stop();
    const page = await jamie.call(getShopStop, { params: { ...shop, id: stopId } });
    expect(page.cafes).toEqual([{ number, company: "Fullerton Studio", phone: "+17735550142" }]);
    expect(page.steps.map((s) => s.step)).toContain("cafes");
  });

  describe("a regular order", () => {
    const begin = async (wanted: Record<string, number>, everyWeeks: 1 | 2 | 4 = 1) => {
      const { roasters } = await sam.call(listBusinessRegulars, { params: studio });
      await sam.call(beginBusinessRegular, {
        params: studio,
        body: {
          shopId: roasters[0]?.shop.id ?? "",
          lines: await lines(wanted),
          everyWeeks,
          firstOn: THURSDAY,
        },
      });
    };
    const regular = async () => {
      const [first] = (await sam.call(listBusinessRegulars, { params: studio })).regular;
      if (!first) throw new Error("No regular order");
      return first;
    };
    const over = (slug: string) =>
      stage.given.change({ table: "product", where: { slug }, set: { sale_state: "season_over" } });
    const soldOut = (slug: string, state = "sold_out") =>
      stage.given.change({ table: "product", where: { slug }, set: { sale_state: state } });

    it("waits when its coffee is over for good, and goes on with another one", async () => {
      await begin({ [HOUSE]: 1 });
      await over("house-espresso");
      // The day before orders close.
      await at("2027-04-20T14:00:00Z");
      const [letter] = await letters("business_called_off");
      expect(letter?.text).toContain("The coffee is not for sale anymore.");
      expect(letter?.text).toContain(
        "Your regular order waits now. Pick another coffee for it, and it goes on.",
      );
      expect(await regular()).toMatchObject({
        paused: { until: null },
        next: null,
        lines: [{ name: HOUSE, state: "over" }],
      });
      // Two weeks later nobody has written again.
      const before = (await stage.mailsTo(SAM)).length;
      for (const day of ["2027-04-22", "2027-04-27", "2027-04-29", "2027-05-04"])
        await at(`${day}T14:00:00Z`);
      expect((await stage.mailsTo(SAM)).length).toBe(before);

      const { id } = await regular();
      await sam.call(changeBusinessRegular, {
        params: { ...studio, id },
        body: { lines: await lines({ [BRAZIL]: 1 }), everyWeeks: 1, firstOn: "2027-05-06" },
      });
      expect(await regular()).toMatchObject({
        paused: null,
        next: { roastOn: "2027-05-06" },
        lines: [{ name: BRAZIL, state: "here" }],
      });
    });

    it("the roaster stops selling here: the last one says so, and nothing is promised for after it", async () => {
      await begin({ [HOUSE]: 1 }, 2);
      const { lastOrderOn } = await ana.call(giveNotice, {
        params: shop,
        body: { removePage: false, sendFiles: false, feedback: null },
      });
      expect(lastOrderOn).toBe("2027-05-15");
      const soon = async () => (await letters("business_soon"))[0]?.text ?? "";
      await at("2027-04-20T14:00:00Z");
      expect(await soon()).toContain("Your regular order is next.");
      expect(await soon()).not.toContain("This is the last one");
      await at(FRIDAY);
      await out((await regular()).next?.number ?? "");
      expect(await regular()).toMatchObject({ next: { roastOn: "2027-05-06" }, sellsUntil: "2027-05-15" });
      await at("2027-05-04T14:00:00Z");
      expect(await soon()).toMatch(/This is the last one\s+Blue Door sells here until Sat, May 15\./);
      await at("2027-05-07T14:00:00Z");
      await out((await regular()).next?.number ?? "");
      expect(await regular()).toMatchObject({ next: null, paused: null, sellsUntil: "2027-05-15" });
      // The night after the last day the account closes, and nothing has to be called off.
      for (const day of ["2027-05-12", "2027-05-15", "2027-05-16"]) await at(`${day}T14:00:00Z`);
      expect((await sam.call(listBusinessRegulars, { params: studio })).regular).toEqual([]);
      expect(await letters("business_account")).toHaveLength(1);
      expect(await letters("business_called_off")).toEqual([]);
    });

    it("every four weeks: whoever skips one gets the next after four weeks, and not after three", async () => {
      await begin({ [HOUSE]: 1 }, 4);
      const first = (await regular()).next;
      expect(first).toMatchObject({ roastOn: THURSDAY });
      await sam.call(cancelBusinessOrder, { params: { ...studio, number: first?.number ?? "" } });
      // The roast of May 20 is not in the plan yet, and the one of May 13 is.
      expect((await regular()).next).toBeNull();
      for (const day of ["2027-04-20", "2027-04-22", "2027-04-24"]) await at(`${day}T14:00:00Z`);
      expect((await regular()).next).toMatchObject({ roastOn: "2027-05-20" });
    });

    it("somebody has paused it: a change does not let it go on", async () => {
      await begin({ [HOUSE]: 1 });
      const { id } = await regular();
      await sam.call(setBusinessRegular, { params: { ...studio, id }, body: { to: "pause", until: null } });
      await sam.call(changeBusinessRegular, {
        params: { ...studio, id },
        body: { lines: await lines({ [HOUSE]: 2 }), everyWeeks: 2, firstOn: THURSDAY },
      });
      expect(await regular()).toMatchObject({ paused: { until: null }, everyWeeks: 2 });
    });

    it("says that the roaster takes a break, and not that the coffee is sold out", async () => {
      await begin({ [HOUSE]: 1 });
      await stage.given.pause({ shop: "blue-door", until: "2027-05-03", why: "vacation" });
      await at("2027-04-20T14:00:00Z");
      const [letter] = await letters("business_called_off");
      expect(letter?.text).toContain("Blue Door takes a break.");
      expect(letter?.text).toContain("Your regular order goes on after it.");
      expect(letter?.text).not.toContain("sold out");
    });

    it("a break that is over before orders close takes nothing away", async () => {
      const away = (until: string) => stage.given.pause({ shop: "blue-door", until, why: "vacation" });
      await begin({ [HOUSE]: 1 });
      // They are back on Wednesday morning, and orders for Thursday close on that evening.
      await away("2027-04-21");
      await at("2027-04-20T14:00:00Z");
      expect(await letters("business_soon")).toHaveLength(1);
      expect(await letters("business_called_off")).toEqual([]);
      expect((await regular()).next).toMatchObject({ roastOn: THURSDAY, status: "placed" });
      await at(FRIDAY);
      expect((await out((await regular()).next?.number ?? "")).status).toBe(200);
      // The next one is planned while they are away again.
      await away("2027-04-28");
      await stage.given.clock({ minutes: 11 });
      expect((await regular()).next).toMatchObject({ roastOn: "2027-04-29" });
      // Now they stay away until Thursday, which is too late for it.
      await away("2027-04-29");
      await at("2027-04-27T14:00:00Z");
      expect((await letters("business_called_off"))[0]?.text).toContain("Blue Door takes a break.");
    });

    it("names what is missing this time, and keeps it when somebody changes the rest", async () => {
      await begin({ [HOUSE]: 1, [BRAZIL]: 1 });
      await soldOut("brazil-cerrado");
      await at("2027-04-20T14:00:00Z");
      const [letter] = await letters("business_soon");
      expect(letter?.text).toContain("Brazil Cerrado is sold out, and not in it this time.");
      const r = await regular();
      expect(r.lines).toEqual([
        expect.objectContaining({ name: expect.any(String) }),
        expect.objectContaining({ name: expect.any(String) }),
      ]);
      expect(Object.fromEntries(r.lines.map((l) => [l.name, l.state]))).toEqual({
        [HOUSE]: "here",
        [BRAZIL]: "sold_out",
      });
      // Two bags of the house coffee from now on. The Brazil stays in it, and comes again by itself.
      await sam.call(changeBusinessRegular, {
        params: { ...studio, id: r.id },
        body: {
          lines: r.lines.map((l) => ({ rowId: l.rowId, bags: l.name === HOUSE ? 2 : l.bags })),
          everyWeeks: 1,
          firstOn: "2027-04-29",
        },
      });
      await soldOut("brazil-cerrado", "on_sale");
      expect((await regular()).lines.map((l) => [l.name, l.bags, l.state]).sort()).toEqual([
        [BRAZIL, 1, "here"],
        [HOUSE, 2, "here"],
      ]);
    });
  });

  it("two roasts in one order: the letter says which bags come on which day", async () => {
    await order({ [HOUSE]: 2, [GUJI]: 1 });
    await stage.settle();
    const [letter] = await letters("business_ordered");
    expect(letter?.text).toMatch(
      /5 lb Ethiopia Guji Hambela: Blue Door delivers Wed, Apr 21\. Change it until Mon, Apr 19, 6:00 pm\./,
    );
    expect(letter?.text).toMatch(
      /10 lb House Espresso: Blue Door delivers Fri, Apr 23\. Change it until Wed, Apr 21, 6:00 pm\./,
    );
  });
});
