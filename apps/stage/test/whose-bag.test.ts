import {
  getOrder,
  getStickers,
  getToday,
  handOver,
  listBoxes,
  listShopCoffees,
  listShopOrders,
  lookAtCode,
  printLabels,
  savePlace,
  setShopHabits,
  shelfIsRight,
  takeOffShelf,
} from "@eightblocks/contracts";
import { sql } from "kysely";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { adminUrl, type StageForTest, startStage } from "./harness";

// Names, codes, labels and what stands on the shelf: whoever works in a shop finds the right bag, and gives it to the right person. Today is
// Thursday, April 15, 2027, 9:12 am. Blue Door roasts on Tuesday, and its bags are ready on Wednesday from 10:00 am.

const GUJI = "blue-door/ethiopia-guji-hambela";
const RWANDA = "blue-door/rwanda-nyamasheke";
const shop = "blue-door";
const params = { shop };

describe.skipIf(!adminUrl)("whose bag it is", () => {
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
    expect(before.boxes[0]).toMatchObject({
      arrives: { from: expect.any(String) },
      state: { is: "to_print" },
    });
    await jamie.call(printLabels, { params, body: { boxes: [{ number }] } });
    await stage.settle();
    expect(stage.outside.labels.known.at(-1)).toMatchObject({ on: "2027-04-21" });
    // Two days later nobody has scanned it.
    await stage.given.clock({ to: "2027-04-22T12:00:00-05:00" });
    expect((await jamie.call(listBoxes, { params })).boxes[0]?.state.is).toBe("not_scanned");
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
});
