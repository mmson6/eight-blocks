import {
  beginBusinessRegular,
  changeBusinessRegular,
  getBusinessBill,
  getBusinessOrder,
  getRoast,
  getShopStop,
  getToday,
  getWholesaleOrder,
  listBusinessBills,
  listBusinessRegulars,
  listOurBusinesses,
  lookAtBatch,
  markRoasted,
  payBusinessBill,
  placeBusinessOrder,
  priceSheet,
  reportProblem,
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
  const one = async (wanted: Record<string, number>): Promise<string> => {
    const all = await lines(wanted);
    const { totalCents } = await sam.call(priceSheet, { params: studio, body: { lines: all } });
    const { orders } = await sam.call(placeBusinessOrder, {
      params: studio,
      body: { lines: all, totalCents },
    });
    return orders[0]?.number ?? "";
  };
  const theirs = (number: string) => sam.call(getBusinessOrder, { params: { ...studio, number } });
  const atShop = (number: string) => ana.call(getWholesaleOrder, { params: { ...shop, number } });
  const out = (number: string) =>
    ana.ask(wholesaleWentOut, { params: shop, body: { numbers: [number], tracking: null } });
  const plan = () => ana.call(getRoast, { params: { ...shop, on: THURSDAY } });
  const roasted = async () =>
    ana.call(markRoasted, {
      params: { ...shop, id: (await plan()).id },
      body: { products: null, on: THURSDAY },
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
      state: { is: "goes_out", roast: "over" },
      lines: [{ name: BRAZIL, bags: 1 }],
      coffeeCents: 5800,
      stopped: [],
      takenOut: [{ coffee: HOUSE, bags: 2, roastedOn: THURSDAY, kind: "safety" }],
    };
    expect(await theirs(number)).toMatchObject(page);
    expect(await atShop(number)).toMatchObject(page);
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
    const state = (await regular())?.state;
    const number = state?.is === "next_is_planned" ? state.number : "";
    await at("2027-04-20T14:00:00Z");
    await at(ROASTED);
    await roasted();
    await stop("house-espresso", { kind: "quality", message: "It came out too dark. Sorry!" });
    await stage.settle();
    expect(await theirs(number)).toMatchObject({ state: { is: "called_off", because: "batch_stopped" } });
    const [letter] = await letters("business_stopped");
    expect(letter?.text).toContain("You owe nothing for it.");
    expect(letter?.text).toContain("Your regular order goes on with the next roast.");
    expect((await regular())?.state).toMatchObject({ is: "next_is_planned", roastOn: "2027-04-29" });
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
    expect((await plan()).businesses[0]).toMatchObject({ number, stopped: [], state: { is: "goes_out" } });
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
    expect(bags).toMatchObject({ number, stopped: [HOUSE], state: { is: "stays_in_shop" } });
    // The day on which they would bring it.
    await at("2027-04-23T18:00:00Z");
    expect((await ana.call(getToday, { params: shop })).forBusinesses).toMatchObject([
      { number, stopped: [HOUSE] },
    ]);
    expect(await atShop(number)).toMatchObject({
      state: { is: "stays_in_shop" },
      stopped: [{ coffee: HOUSE, kind: "safety", message: null }],
    });
    const no = await out(number);
    expect([no.code, no.details.why]).toEqual(["too_late", "batch_stopped"]);
    // The café reads nothing before somebody has written to it.
    expect(await theirs(number)).toMatchObject({ state: { is: "goes_out" }, stopped: [] });
    expect(await letters("business_stopped")).toEqual([]);
    // Nobody asks whether it went out.
    await at("2027-04-25T16:00:00Z");
    expect(await stage.mailsTo("ana@bluedoorroasters.example")).not.toContain("wholesale_forgotten");
  });

  it("after it left: “stop serving it”, and it comes off the invoice by itself, once", async () => {
    const number = await one({ [HOUSE]: 2, [BRAZIL]: 1 });
    await at(FRIDAY);
    await roasted();
    await out(number);
    await stop("house-espresso", { kind: "quality", message: "It came out too dark. Sorry!" });
    await stage.settle();
    // $62.00 a bag and its sales tax.
    const page = await theirs(number);
    expect(page).toMatchObject({
      state: { is: "went_out" },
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
    expect(letter?.text).toContain("You do not pay for it. $125.86 is off your invoice already.");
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

  it("its invoice is paid: it comes off the next one, and the letter says so", async () => {
    const number = await one({ [HOUSE]: 1 });
    await at(FRIDAY);
    await roasted();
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
    await roasted();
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
        state: { is: "coffee_is_over" },
        lines: [{ name: HOUSE, state: { is: "over" } }],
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
        state: { is: "next_is_planned", roastOn: "2027-05-06" },
        lines: [{ name: BRAZIL, state: { is: "here" } }],
      });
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
      expect(Object.fromEntries(r.lines.map((l) => [l.name, l.state.is]))).toEqual({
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
      expect((await regular()).lines.map((l) => [l.name, l.bags, l.state.is]).sort()).toEqual([
        [BRAZIL, 1, "here"],
        [HOUSE, 2, "here"],
      ]);
    });
  });
});
