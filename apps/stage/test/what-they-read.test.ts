import {
  answerChoice,
  atCounter,
  cancelOrder,
  cannotMake,
  chooseAfterStop,
  getOrder,
  getRoaster,
  getShelf,
  getShopOrder,
  getToday,
  home,
  keepPhone,
  listOrders,
  listShopOrders,
  payPostage,
  printLabels,
  reportProblem,
} from "@eightblocks/contracts";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { adminUrl, type StageForTest, startStage } from "./harness";

// The same order stands on many pages: its own, the list, the bar at home, the page of the shop, and in our letters. Whatever happens to it, all of them
// say what is true, and nobody is asked about a bag that cannot go anywhere. Today is Thursday, April 15, 2027.

const GUJI = "blue-door/ethiopia-guji-hambela";
const RWANDA = "blue-door/rwanda-nyamasheke";
/** Three bags of it are ready since Tuesday. */
const MARCALA = "blue-door/honduras-marcala";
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

  const buys = async (o: { coffees?: string[]; ship?: string[] } = {}) => {
    const dana = await stage.customer();
    await dana.browser.call(keepPhone, { body: { platform: "ios", token: PHONE } });
    const { number } = await stage.given.order({
      email: dana.email,
      name: "Dana Kim",
      lines: (o.coffees ?? [GUJI]).map((coffee) => ({ coffee })),
      ...(o.ship ? { ship: o.ship } : {}),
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
  const stop = async (number: string, roastedOn: string | null, kind: "quality" | "safety" = "quality") =>
    (
      await stage.given.stopBatch({
        shop: params.shop,
        coffee: "ethiopia-guji-hambela",
        roastedOn: roastedOn ?? "",
        kind,
        message: `It came out too dark. Sorry about ${number}!`,
      })
    ).stopId;
  const to = (day: string, hour = "10:10") => stage.given.clock({ to: `2027-04-${day}T${hour}:00-05:00` });
  const lettersOfTheShop = async () =>
    (await stage.given.mails({})).filter((m) => m.to.endsWith("bluedoorroasters.example"));

  it("a roast that is stopped before “Ready” is not late: nobody can call it ready", async () => {
    const dana = await buys();
    await stage.given.until({ number: dana.number, status: "roasted" });
    await stop(dana.number, (await dana.order()).roastedOn);
    for (const day of ["21", "22", "23"]) await to(day);
    expect(await dana.order()).toMatchObject({ status: "roasted", late: "on_time", choice: null });
    expect(await dana.inList()).toMatchObject({ isLate: false, asks: true });
    expect(await dana.live()).toMatchObject({ state: "asks" });
    expect(await dana.letters()).not.toContain("not_ready");
    expect((await lettersOfTheShop()).map((m) => m.template)).not.toContain("did_you_roast");

    const jamie = await stage.team("jamie");
    const page = await jamie.call(getShopOrder, { params: { ...params, number: dana.number } });
    expect(page.can).toEqual([]);
    expect((await jamie.call(getToday, { params })).late).toEqual([]);
  });

  it("a box that cannot leave needs no label", async () => {
    const jamie = await stage.team("jamie");
    const dana = await buys({ ship: [params.shop] });
    const other = await buys({ coffees: [RWANDA], ship: [params.shop] });
    await stage.given.until({ number: dana.number, status: "roasted" });
    await stop(dana.number, (await dana.order()).roastedOn);
    await to("21", "10:00");
    const boxes = async () =>
      (await jamie.call(listShopOrders, { params, query: { show: "to_ship" } })).orders.map((o) => o.number);
    expect(await boxes()).toContain(other.number);
    const page = await jamie.call(getShopOrder, { params: { ...params, number: dana.number } });
    expect(page.can).not.toContain("print_label");
    const { status } = await jamie.ask(printLabels, {
      params,
      body: { boxes: [{ number: dana.number }] },
    });
    expect(status).toBe(409);
  });

  it("one of two coffees was stopped: letters and the bar at home name the other one", async () => {
    const dana = await buys({ coffees: [GUJI, RWANDA] });
    await stage.given.until({ number: dana.number, status: "roasted" });
    expect(await dana.live()).toMatchObject({ state: "roasted", more: 1 });
    const stopId = await stop(dana.number, (await dana.order()).roastedOn);
    // The question names the coffee that it is about.
    expect(await dana.live()).toMatchObject({ state: "asks", coffee: "Ethiopia Guji Hambela", more: 0 });
    await dana.browser.call(chooseAfterStop, {
      params: { number: dana.number, id: stopId },
      body: { option: "new_bag" },
    });
    await stage.settle();
    const solved = (await stage.given.mails({ to: dana.email })).find((m) => m.template === "problem_solved");
    expect(solved?.text).toContain("The first one stays in the shop.");
    await stage.given.until({ number: dana.number, status: "handed_over" });
    const sent = await stage.given.mails({ to: dana.email });
    const pickedUp = sent.find((m) => m.template === "picked_up");
    expect(pickedUp?.text).toContain("handed over Rwanda Nyamasheke, 12 oz, on");
    expect(pickedUp?.text).not.toContain("Guji");
    expect(stage.outside.notices.shown.filter((n) => n.title === "Ready to pick up")).toMatchObject([
      { body: expect.stringContaining("Your Rwanda Nyamasheke is on the shelf.") },
    ]);
    expect(await dana.order()).toMatchObject({ stops: [{ stayed: true }] });
    expect((await dana.browser.call(getShelf, {})).bags.map((b) => b.name)).toEqual(["Rwanda Nyamasheke"]);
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
      expect(await dana.order()).toMatchObject({ status: "roasted", get: "shipping", readyAt: null });
      expect(await dana.inList()).toMatchObject({ status: "roasted", get: "shipping" });
      expect(await dana.live()).toMatchObject({ number: dana.number, state: "roasted", get: "shipping" });
      const jamie = await stage.team("jamie");
      const toShip = await jamie.call(listShopOrders, { params, query: { show: "to_ship" } });
      expect(toShip.orders.map((o) => o.number)).toContain(dana.number);
      await stage.given.until({ number: dana.number, status: "shipped" });
      expect(await dana.order()).toMatchObject({ status: "shipped" });
    }
  });

  it("nobody pressed “All roasted”: every page says the same about it", async () => {
    const dana = await buys();
    const reads = async () => [
      (await dana.order()).late,
      (await dana.inList())?.isLate,
      (await dana.live())?.state,
    ];
    // Only the shop is asked in the evening of the roast day.
    await to("20", "18:16");
    expect((await lettersOfTheShop()).map((m) => m.template)).toContain("did_you_roast");
    expect(await reads()).toEqual(["on_time", false, "roasts"]);
    await to("21", "07:00");
    expect(await reads()).toEqual(["ask_shop", true, "late"]);
    await to("21", "10:20");
    expect(await reads()).toEqual(["late", true, "late"]);
  });

  it("the page of a roastery knows that it closes early today", async () => {
    await to("21", "09:00");
    await stage.given.otherDay({ day: "2027-04-21", opens: 8 * 60, closes: 12 * 60, note: "We close early" });
    const page = await stage.browser().call(getRoaster, { params, query: {} });
    expect(page.hours[0]).toMatchObject({ weekday: 3, opens: 8 * 60, closes: 12 * 60 });
    expect(page.week.find((h) => h.weekday === 3)).toMatchObject({ closes: 15 * 60 });
    expect(page.otherDays).toMatchObject([{ day: "2027-04-21", note: "We close early" }]);
  });

  it("somebody else took it: it is on no shelf, and nobody reads that they picked it up", async () => {
    const dana = await buys();
    await stage.given.until({ number: dana.number, status: "handed_over" });
    const names = async () => (await dana.browser.call(getShelf, {})).bags.map((b) => b.name);
    expect(await names()).toEqual(["Ethiopia Guji Hambela"]);
    const { reportId } = await dana.browser.call(reportProblem, {
      ...dana.at,
      body: { kind: "given_to_someone_else" },
    });
    await stage.given.shopAnswers({ number: dana.number, answer: "mixed_up" });
    expect(await dana.order()).toMatchObject({
      isReplaced: true,
      problems: [{ id: reportId, status: "approved" }],
    });
    expect(await names()).toEqual([]);
    expect(await dana.inList()).toMatchObject({ isReplaced: true });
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

  it("nobody finds it at the counter: it “is not there anymore”, and did not miss its roast", async () => {
    const dana = await buys();
    await stage.given.until({ number: dana.number, status: "ready" });
    await (await stage.team("jamie")).call(atCounter, {
      params: { ...params, number: dana.number },
      body: { what: "none_left", item: null, because: "not_found" },
    });
    await stage.settle();
    expect((await dana.order()).choice).toMatchObject({ kind: "cannot_make", isGone: true });
    const mail = (await stage.given.mails({ to: dana.email })).find((m) => m.template === "cannot_make");
    expect(mail?.subject).toBe("Your Ethiopia Guji Hambela is not there anymore");
  });

  it("a roast moves: the bag from the shelf does not roast, and what is left without the other one comes sooner", async () => {
    const dana = await buys({ coffees: [MARCALA, GUJI] });
    await stage.given.moveRoast({ shop: params.shop, on: "2027-04-20", to: "2027-04-22" });
    expect((await dana.order()).choice).toMatchObject({ kind: "moved", coffees: ["Ethiopia Guji Hambela"] });
    const letter = async (template: string) =>
      (await stage.given.mails({ to: dana.email })).find((m) => m.template === template)?.text;
    expect(await letter("roast_moved")).toContain(
      "Your Ethiopia Guji Hambela now roasts Thu, Apr 22, and your order is ready Fri, Apr 23, 10:00 am.",
    );
    const guji = (await dana.order()).items.find((i) => i.name.includes("Guji"));
    await (await stage.team("jamie")).call(cannotMake, {
      params: { ...params, number: dana.number },
      body: { reason: "green_late", items: [guji?.id ?? ""] },
    });
    await dana.browser.call(answerChoice, { ...dana.at, body: { option: "refund" } });
    await stage.settle();
    // The other one stands in the shop already. It does not wait for the hour of a roast that makes nothing for it.
    const { status, pickupFrom } = await dana.order();
    expect([status, pickupFrom]).toEqual(["roasted", "2027-04-15T15:12:00.000Z"]);
    expect(await letter("refund")).toContain("The rest of your order is ready Thu, Apr 15, 10:12 am.");
    // And from then on the shop is late with it, as with every bag from the shelf.
    await to("15", "10:20");
    expect((await dana.order()).late).toBe("late");
  });

  it("a bag from the shelf is not there: nobody says that the shop could not make it", async () => {
    const dana = await buys({ coffees: [MARCALA] });
    await stage.given.cannotMake({ number: dana.number });
    await dana.browser.call(answerChoice, { ...dana.at, body: { option: "refund" } });
    await stage.settle();
    const mail = (await stage.given.mails({ to: dana.email })).find((m) => m.template === "refund");
    expect(mail?.text).toContain("Your bag was not there anymore at Blue Door Roasters.");
  });

  it("a coffee in a set is stopped: the warning names what they bought", async () => {
    const { coffee, size } = await stage.given.aSet();
    const dana = await stage.customer();
    const { number } = await stage.given.order({ email: dana.email, lines: [{ coffee, size }] });
    await stage.given.until({ number, status: "handed_over" });
    await stage.given.stopBatch({
      shop: params.shop,
      coffee: "honduras-marcala",
      roastedOn: "2027-04-13",
      kind: "safety",
      message: "A piece of metal may be in it.",
    });
    await stage.settle();
    const mail = (await stage.given.mails({ to: dana.email })).find((m) => m.template === "do_not_drink");
    expect(mail?.subject).toBe("Please do not drink your Two from the hills");
    expect(mail?.text).toContain("It is in your Two from the hills.");
    expect((await dana.browser.call(getOrder, { params: { number } })).stops).toMatchObject([
      { kind: "safety", coffee: "Two from the hills" },
    ]);
  });

  it("the new bag does not come either: no page promises it anymore, and the letter speaks of no order that is over", async () => {
    const dana = await buys();
    await stage.given.until({ number: dana.number, status: "roasted" });
    const stopId = await stop(dana.number, (await dana.order()).roastedOn);
    await dana.browser.call(chooseAfterStop, {
      params: { ...dana.at.params, id: stopId },
      body: { option: "new_bag" },
    });
    const newBag = (await dana.order()).newBags[0];
    expect(newBag).toMatchObject({ state: "comes" });
    expect(await dana.order()).toMatchObject({ isReplaced: true, moneyInstead: false });
    const jamie = await stage.team("jamie");
    const atShop = () => jamie.call(getShopOrder, { params: { ...params, number: dana.number } });
    expect(await atShop()).toMatchObject({ newBagState: "comes" });

    await dana.browser.call(cancelOrder, { params: { number: newBag?.number ?? "" } });
    await stage.settle();
    expect(await dana.order()).toMatchObject({ moneyInstead: true, newBags: [{ state: "off" }] });
    expect(await dana.inList()).toMatchObject({ isReplaced: true, moneyInstead: true });
    expect(await atShop()).toMatchObject({ newBagState: "off" });
    const mail = (await stage.given.mails({ to: dana.email })).find((m) => m.template === "order_cancelled");
    expect(mail?.text).not.toContain("not affected");
  });

  it("the door was closed: the shop reads that the customer chooses, and not that it pays already", async () => {
    const dana = await buys();
    await stage.given.until({ number: dana.number, status: "ready" });
    await dana.browser.call(reportProblem, { ...dana.at, body: { kind: "shop_closed" } });
    await stage.settle();
    const mail = (await lettersOfTheShop()).find((m) => m.template === "shop_problem");
    expect(mail?.text).toContain("They came for nothing, so they choose now");
    expect(mail?.text).not.toContain("14 days to disagree");
  });
});
