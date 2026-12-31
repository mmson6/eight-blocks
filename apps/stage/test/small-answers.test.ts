import {
  changeOrder,
  chooseAfterStop,
  getOrder,
  getShopCoffee,
  getShopOrder,
  getStickers,
  getToday,
  getWeekSoFar,
  handOver,
  joinWaitlist,
  keepTeamPhone,
  listBoxes,
  listShopCoffees,
  listShopNotes,
  listShopOrders,
  listShopProblems,
  lookAtCode,
  makeFriendLink,
  markRoasted,
  nameForCounter,
  printLabels,
  reportProblem,
  savePlace,
  sayNewTime,
  setOldestApp,
  setReadyBags,
  setShopHabits,
  shelfIsRight,
  takeOffShelf,
  tickPacked,
  writeAboutOrder,
  writeToCustomer,
} from "@eightblocks/contracts";
import { sql } from "kysely";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { adminUrl, type StageForTest, startStage } from "./harness";

// Small answers that the app for roasteries needs, one field or one line each, over HTTP and on a real database. Today is Thursday, April 15,
// 2027, 9:12 am. Blue Door roasts on Tuesday, and its bags are ready on Wednesday from 10:00 am.

const GUJI = "blue-door/ethiopia-guji-hambela";
const RWANDA = "blue-door/rwanda-nyamasheke";
const shop = "blue-door";
const params = { shop };

describe.skipIf(!adminUrl)("small answers for a shop", () => {
  let stage: StageForTest;
  beforeEach(async () => {
    stage = await startStage();
  });
  afterEach(async () => {
    expect(stage.problems).toEqual([]);
    await stage.close();
  });
  const dana = { email: "dana@example.com", name: "Dana Kim" };
  const buy = async (o: object = {}) => {
    const { number } = await stage.given.order({ ...dana, lines: [{ coffee: GUJI }], ...o });
    return number;
  };

  it("a label from the evening carries the day on which the mail takes it", async () => {
    const jamie = await stage.team("jamie");
    const number = await buy({ ship: [shop] });
    await stage.given.until({ number, status: "roasted" });
    await jamie.call(setShopHabits, { params, body: { mailComesAt: 13 * 60 + 30 } });
    await stage.given.clock({ to: "2027-04-20T12:00:00-05:00" });
    expect((await jamie.call(listBoxes, { params })).mail).toEqual({ on: "2027-04-20", at: 810 });
    await stage.given.clock({ to: "2027-04-20T19:00:00-05:00" });
    const before = await jamie.call(listBoxes, { params });
    expect(before.mail).toEqual({ on: "2027-04-21", at: 810 });
    expect(before.boxes[0]).toMatchObject({ arrives: { from: expect.any(String) }, hint: null });
    await jamie.call(printLabels, { params, body: { boxes: [{ number }] } });
    await stage.settle();
    expect(stage.outside.labels.known.at(-1)).toMatchObject({ on: "2027-04-21" });
    // Two days later nobody has scanned it.
    await stage.given.clock({ to: "2027-04-22T12:00:00-05:00" });
    expect((await jamie.call(listBoxes, { params })).boxes[0]?.hint).toBe("not_scanned");
  });

  it("the short name stands on a bag, and the whole one as soon as somebody else on the shelf has the same short one", async () => {
    const jamie = await stage.team("jamie");
    const first = await buy();
    const called = async (query: { roast?: string; order?: string }) =>
      (await jamie.call(getStickers, { params, query })).stickers.map((s) => [s.called, s.sameName]);
    expect(await called({ roast: "2027-04-20" })).toEqual([["Dana K.", false]]);
    // The same person once more is nobody else.
    await buy();
    expect(await called({ order: first })).toEqual([["Dana K.", true]]);
    await stage.given.order({ email: "kang@example.com", name: "dana kang", lines: [{ coffee: RWANDA }] });
    expect(await called({ order: first })).toEqual([["Dana Kim", true]]);
    expect((await called({ roast: "2027-04-20" })).map(([name]) => name).sort()).toEqual([
      "Dana Kang",
      "Dana Kim",
      "Dana Kim",
    ]);
  });

  it("two people with the same name are two people on the shelf, and nobody can tell who they are", async () => {
    const one = await buy();
    const again = await buy({ lines: [{ coffee: RWANDA }] });
    const other = await buy({ email: "another.dana@example.com" });
    const jamie = await stage.team("jamie");
    const { orders } = await jamie.call(listShopOrders, { params, query: { show: "open" } });
    const of = (number: string) => orders.find((o) => o.number === number);
    expect([one, again, other].map((n) => of(n)?.called)).toEqual(["Dana Kim", "Dana Kim", "Dana Kim"]);
    expect(of(again)?.person).toBe(of(one)?.person);
    expect(of(other)?.person).not.toBe(of(one)?.person);
    expect(of(one)?.person).toMatch(/^[\w-]{16}$/);
    expect(JSON.stringify(orders)).not.toContain("example.com");
  });

  it("whoever has a bag in a shop that moves, or gets one from its next roast, hears where it is now", async () => {
    const number = await buy();
    await stage.given.until({ number, status: "ready" });
    await buy({ email: "lee@example.com", name: "Lee Park" });
    await stage.settle();
    const ana = await stage.team("ana");
    // Its new place has no counter. What is paid is picked up there all the same.
    const { waits } = await ana.call(savePlace, {
      params,
      body: { street: "2100 W Roscoe St", pickup: false },
    });
    await stage.settle();
    expect(waits).toBe(false);
    const [later] = await stage.given.mails({ to: "lee@example.com" });
    expect(later?.template).toBe("shop_moved");
    expect(later?.text).toContain("You pick up your bag at the new address.");
    const [mail] = await stage.given.mails({ to: dana.email });
    expect(mail).toMatchObject({ template: "shop_moved", subject: "Blue Door has moved" });
    expect(mail?.text).toContain("2100 W Roscoe St");
  });

  it("finds somebody by the sound of a name, and by the four numbers", async () => {
    const jamie = await stage.team("jamie");
    await stage.given.order({ email: "s@example.com", name: "Shaun Miller", lines: [{ coffee: GUJI }] });
    await stage.given.order({ email: "r@example.com", name: "Robert Lang", lines: [{ coffee: RWANDA }] });
    const names = async (q: string) =>
      (await jamie.call(listShopOrders, { params, query: { q } })).orders.map((o) => o.called);
    expect(await names("Sean")).toEqual(["Shaun Miller"]);
    expect(await names("bob")).toEqual(["Robert Lang"]);
    expect(await names("lang")).toEqual(["Robert Lang"]);
    expect(await names("Zelda")).toEqual([]);

    const customer = await stage.customer();
    const number = await buy({ email: customer.email });
    const { pickup } = await customer.browser.call(getOrder, { params: { number } });
    const code = pickup?.code ?? "";
    const look = async (body: { code: string; number?: string }) =>
      (await jamie.call(lookAtCode, { params, body })).found;
    expect(await look({ code })).toMatchObject([{ state: "waits", number, name: "Dana K.", shop: null }]);
    await stage.given.until({ number, status: "ready" });
    expect(await look({ code, number })).toMatchObject([{ state: "here", number }]);
    await jamie.call(handOver, { params: { ...params, number }, body: { proof: "code", code } });
    expect(await look({ code })).toMatchObject([{ state: "picked_up", by: "Jamie" }]);
    expect(await look({ code: code === "0001" ? "0002" : "0001" })).toEqual([]);

    // The picture of an order at another shop. Four numbers alone say nothing about it.
    const other = await stage.given.order({
      email: customer.email,
      name: "Lena Moss",
      lines: [{ coffee: "cedar-and-sons/colombia-pink-bourbon" }],
    });
    const theirs = await customer.browser.call(getOrder, { params: { number: other.number } });
    const theirCode = theirs.pickup?.code ?? "";
    expect(await look({ code: theirCode, number: other.number })).toMatchObject([
      { state: "elsewhere", number: null, name: "Lena M.", shop: { name: "Cedar & Sons Coffee" } },
    ]);
    expect((await look({ code: theirCode })).filter((x) => x.state === "elsewhere")).toEqual([]);
  });

  it("the shelf is counted once before the shop closes, and everybody sees that it was", async () => {
    const [ana, jamie] = [await stage.team("ana"), await stage.team("jamie")];
    const closing = async () => (await ana.call(getToday, { params })).closing;
    expect(await closing()).toEqual({ at: "2027-04-15T20:00:00.000Z", counted: null });
    await jamie.call(shelfIsRight, { params });
    expect((await closing())?.counted).toMatchObject({ by: "Jamie" });
    await stage.given.clock({ days: 1 });
    expect((await closing())?.counted).toBeNull();
  });

  it("says before it happens what would stop the orders", async () => {
    const ana = await stage.team("ana");
    const soon = async () => (await ana.call(getToday, { params })).soon;
    expect(await soon()).toEqual([]);
    await stage.given.license({ shop, until: "2027-05-01" });
    expect(await soon()).toEqual([{ what: "license", on: "2027-05-02", weLook: false }]);
    // Whoever only works there has nothing to do about it.
    expect((await (await stage.team("jamie")).call(getToday, { params })).soon).toEqual([]);
    // Every night we count how the shop does. With a few orders it is under no goal.
    await stage.given.clock({ days: 1 });
    await stage.settle();
    expect((await soon()).map((s) => s.what)).toEqual(["license"]);
  });

  it("a customer reads what had been promised, who picks it up, and what the sticker says", async () => {
    const { email, browser } = await stage.customer();
    const { number } = await stage.given.order({ email, name: "정우 김", lines: [{ coffee: GUJI }] });
    const page = () => browser.call(getOrder, { params: { number } });
    expect(await page()).toMatchObject({ newTime: null, friend: null, counterName: { says: null } });
    await browser.call(nameForCounter, { params: { number }, body: { name: "Mike Kim" } });
    await browser.call(makeFriendLink, { params: { number }, body: {} });
    expect(await page()).toMatchObject({ friend: { email: null }, counterName: { says: "Mike Kim" } });
    await stage.given.until({ number, status: "roasted" });
    await stage.given.clock({ to: "2027-04-21T10:20:00-05:00" });
    await (await stage.team("ana")).call(sayNewTime, {
      params,
      body: { at: "2027-04-21T18:00:00.000Z", roastOn: "2027-04-20", numbers: null },
    });
    expect(await page()).toMatchObject({
      pickupFrom: "2027-04-21T18:00:00.000Z",
      newTime: { was: "2027-04-21T15:00:00.000Z" },
    });
  });

  it("a shop finds and reads somebody by the name for the counter, and a new name takes its place", async () => {
    const { email, browser } = await stage.customer();
    const { number } = await stage.given.order({ email, name: "정우 김", lines: [{ coffee: GUJI }] });
    await browser.call(nameForCounter, { params: { number }, body: { name: "Mike Kim" } });
    const jamie = await stage.team("jamie");
    const names = async (q: string) =>
      (await jamie.call(listShopOrders, { params, query: { q } })).orders.map((o) => o.called);
    expect(await names("mike")).toEqual(["Mike Kim"]);
    // As it is heard, and as it is written.
    expect(await names("Michael")).toEqual(["Mike Kim"]);
    expect(await names("정우")).toEqual(["Mike Kim"]);
    // They cannot come themselves.
    const change = (name: string) => browser.call(changeOrder, { params: { number }, body: { name } });
    await change("Hannah Lee");
    expect(await names("hannah")).toEqual(["Hannah Lee"]);
    expect(await names("mike")).toEqual([]);
    await change("김정은");
    expect((await browser.call(getOrder, { params: { number } })).counterName).toEqual({ says: "Mike Kim" });

    // A question about a bag names whoever the counter knows.
    await stage.given.until({ number, status: "handed_over" });
    await browser.call(reportProblem, { params: { number }, body: { kind: "given_to_someone_else" } });
    await stage.settle();
    expect((await jamie.call(getToday, { params })).questions).toMatchObject([{ name: "Mike K." }]);
    const { problems, questions } = await (await stage.team("ana")).call(listShopProblems, { params });
    expect([problems[0]?.name, questions[0]?.name]).toEqual(["Mike K.", "Mike K."]);
  });

  it("a problem that the customer is still telling is no matter of the shop", async () => {
    const { email, browser } = await stage.customer();
    const { number } = await stage.given.order({ email, name: "Dana Kim", lines: [{ coffee: GUJI }] });
    await stage.given.until({ number, status: "handed_over" });
    const first = await browser.call(reportProblem, { params: { number }, body: { kind: "wrong_grind" } });
    expect(first.next).toBe("photo");
    const ana = await stage.team("ana");
    expect((await ana.call(getShopOrder, { params: { ...params, number } })).problems).toEqual([]);
  });

  it("a coffee knows its next roast, who asked for it, and what people say", async () => {
    const jamie = await stage.team("jamie");
    await buy({ lines: [{ coffee: GUJI, quantity: 3 }] });
    const all = async () => (await jamie.call(listShopCoffees, { params })).coffees;
    const guji = (await all()).find((c) => /Guji/.test(c.name));
    expect(guji).toMatchObject({
      next: { on: "2027-04-20", bags: 3 },
      after: "2027-04-27",
      without: null,
      asked: 0,
      look: { color: expect.any(String) },
    });
    await stage.browser().call(joinWaitlist, {
      body: { about: "product_back", productId: guji?.id ?? "", email: "x@example.com" },
    });
    const one = await jamie.call(getShopCoffee, { params: { ...params, id: guji?.id ?? "" } });
    expect(one).toMatchObject({ asked: 1, again: null });

    // Somebody bought one while the page was open. It stays sold.
    const size = one.sizes[0]?.id ?? "";
    const put = (bags: number, saw?: number) =>
      jamie.call(setReadyBags, {
        params,
        body: { size, bags, roastedOn: "2027-04-13", ...(saw === undefined ? {} : { saw }) },
      });
    expect(await put(5)).toMatchObject({ bags: 5 });
    await buy({ email: "y@example.com" });
    const left = (await all()).find((c) => c.id === guji?.id)?.sizes[0]?.ready?.bags ?? 0;
    expect(left).toBeLessThan(5);
    expect(await put(6, 5)).toMatchObject({ bags: left + 1 });
  });

  it("counts the week so far, until the same minute of the week before", async () => {
    await stage.given.business();
    const ana = await stage.team("ana");
    const week = await ana.call(getWeekSoFar, { params });
    expect(week).toMatchObject({ since: "2027-04-12", isStarted: true });
    expect(week.days.map((d) => d.cents === null)).toEqual([false, false, false, false, true, true, true]);
    const known = week.places.flatMap((p) => (p.cents === null ? [] : [p.cents]));
    expect(week.cents).toBe(known.reduce((a, b) => a + b, 0));
    expect(week.lastWeek?.monday).toBe("2027-04-05");
    expect((await (await stage.team("jamie")).ask(getWeekSoFar, { params })).status).toBe(403);
  });

  it("tells the shop when a customer writes back, and that people heard “just roasted”", async () => {
    const { email, browser } = await stage.customer();
    const number = await buy({ email });
    const ana = await stage.team("ana");
    await ana.call(keepTeamPhone, {
      body: { platform: "ios", token: "phone-of-ana", timeZone: "America/Chicago" },
    });
    await ana.call(writeToCustomer, { params: { ...params, number }, body: { body: "Is drip all right?" } });
    await stage.settle();
    await browser.call(writeAboutOrder, { params: { number }, body: { body: "Drip is fine, thank you!" } });
    await stage.settle();
    const titles = async () => (await ana.call(listShopNotes, { params })).notes.map((n) => n.title);
    expect(await titles()).toContain("Dana wrote back");
    // Nobody reads on a locked phone what was written.
    expect(JSON.stringify(stage.outside.notices.on("phone-of-ana"))).not.toContain("Drip is fine");

    await stage.given.clock({ to: "2027-04-20T13:00:00-05:00" });
    const jamie = await stage.team("jamie");
    const { roast } = await jamie.call(getToday, { params });
    await jamie.call(markRoasted, { params: { ...params, id: roast?.id ?? "" }, body: { products: null } });
    await stage.settle();
    expect(await titles()).not.toContain("One person heard: just roasted");
    await stage.given.clock({ minutes: 11 });
    await stage.settle();
    expect((await titles())[0]).toBe("One person heard: just roasted");
  });

  it("an old app for roasteries still packs, and asks for the new one before it changes anything else", async () => {
    await buy();
    const jamie = (await stage.team("jamie")).with({ "x-app": "roaster-ios 1.0.0" });
    await (await stage.us()).call(setOldestApp, { body: { version: "1.2", app: "roaster" } });
    expect((await jamie.ask(listBoxes, { params })).status).toBe(200);
    expect((await jamie.ask(setShopHabits, { params, body: { mailComesAt: 800 } })).code).toBe(
      "update_needed",
    );
    const bags = [{ item: "0c9f7f0e-3f2a-4c56-9d0c-0d5f0f3b7a11", bag: 1 }];
    expect((await jamie.ask(tickPacked, { params, body: { bags, packed: true } })).status).toBe(200);
    // The app for customers has a number of its own.
    const newer = (await stage.team("jamie")).with({ "x-app": "roaster-android 1.2.0" });
    expect((await newer.ask(setShopHabits, { params, body: { mailComesAt: 800 } })).status).toBe(200);
  });

  it("lists a bag that belongs to nobody anymore until somebody takes it off, and sells a fresh one again", async () => {
    const jamie = await stage.team("jamie");
    const left = async () => (await jamie.call(getToday, { params })).offShelf;
    const sam = await buy({ email: "sam@example.com", name: "Sam Ortiz" });
    const dana = await buy();
    await stage.given.until({ number: sam, status: "ready" });
    await stage.given.until({ number: dana, status: "ready" });
    expect(await left()).toEqual([]);
    await stage.given.change({ table: "orders", where: { number: sam }, set: { status: "refunded" } });
    expect(await left()).toMatchObject([
      { number: sam, called: "Sam Ortiz", because: "money_back", sellable: 1 },
    ]);
    const off = (number: string, sellAgain: boolean) =>
      jamie.ask(takeOffShelf, { params: { ...params, number }, body: { sellAgain } });
    // Dana still comes for hers.
    expect((await off(dana, false)).code).toBe("changed_meanwhile");
    const guji = async () =>
      (await jamie.call(listShopCoffees, { params })).coffees.find((c) => /Guji/.test(c.name))?.sizes[0]
        ?.ready;
    const before = (await guji())?.bags ?? 0;
    expect((await off(sam, true)).body).toEqual({ bags: 1 });
    expect(await left()).toEqual([]);
    expect((await guji())?.bags).toBe(before + 1);
    // The second person who taps changes nothing.
    expect((await off(sam, true)).body).toEqual({ bags: 0 });
    expect((await guji())?.bags).toBe(before + 1);
    // Beside bags that nobody can buy anymore, a fresh one is not as old as they are.
    const lee = await buy({ email: "lee@example.com", name: "Lee Park" });
    await stage.given.until({ number: lee, status: "ready" });
    await stage.given.change({ table: "orders", where: { number: lee }, set: { status: "refunded" } });
    await stage.rows(sql`update product_variant v set ready_quantity = 5, ready_roasted_on = '2027-04-02'
      from product p where p.id = v.product_id and p.slug = 'ethiopia-guji-hambela' and v.size_label = '12 oz'`);
    expect((await off(lee, true)).body).toEqual({ bags: 1 });
    expect(await guji()).toEqual({ bags: 1, roastedOn: "2027-04-20" });

    // Seven days on the shelf, and seven more in which it is kept.
    await stage.given.clock({ days: 10 });
    await stage.settle();
    expect(await left()).toEqual([]);
    await stage.given.clock({ days: 8 });
    expect(await left()).toMatchObject([{ number: dana, because: "nobody_came", sellable: 0 }]);
  });

  it("a bag for which another one comes stands there, too: its roast was stopped, or nobody has looked for it", async () => {
    const jamie = await stage.team("jamie");
    const left = async () => (await jamie.call(getToday, { params })).offShelf;
    const dana = await stage.customer();
    const [hers, lees, sams] = [
      await buy({ email: dana.email }),
      await buy({ email: "lee@example.com", name: "Lee Park" }),
      await buy({ email: "sam@example.com", name: "Sam Ortiz" }),
    ];
    for (const number of [hers, lees, sams]) await stage.given.until({ number, status: "ready" });
    // They cannot find the bag of Lee, and nobody in the shop answers. The one of Sam was given to somebody else.
    for (const number of [lees, sams]) await stage.given.report({ number, kind: "not_found" });
    await stage.given.shopAnswers({ number: sams, answer: "mixed_up" });
    await stage.given.clock({ days: 2 });
    expect(await left()).toMatchObject([{ number: lees, because: "new_bag", stopped: false, sellable: 1 }]);
    expect(
      await jamie.call(takeOffShelf, { params: { ...params, number: lees }, body: { sellAgain: true } }),
    ).toEqual({ bags: 1 });

    const { roastedOn } = await dana.browser.call(getOrder, { params: { number: hers } });
    const { stopId } = await stage.given.stopBatch({
      shop: params.shop,
      coffee: "ethiopia-guji-hambela",
      roastedOn: roastedOn ?? "",
      kind: "quality",
      message: "It came out too dark. Sorry!",
    });
    await dana.browser.call(chooseAfterStop, {
      params: { number: hers, id: stopId },
      body: { option: "new_bag" },
    });
    expect(await left()).toMatchObject([{ number: hers, because: "new_bag", stopped: true, sellable: 0 }]);
  });
});
