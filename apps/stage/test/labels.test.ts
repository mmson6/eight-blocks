import {
  cancelLabel,
  cancelOrder,
  changeOrder,
  getOrder,
  getRoast,
  getShopOrder,
  listBoxes,
  moveRoast,
  printLabels,
} from "@eightblocks/contracts";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { adminUrl, type StageForTest, startStage } from "./harness";

// A label costs money before a box goes anywhere (Web 7.12). When the box does not go after all, whoever paid gets it back, and nothing goes
// to an address that does not count anymore. Today is Thursday, April 15, 2027, 9:12 am. Blue Door roasts on Tuesday.

const shop = "blue-door";
const params = { shop };

describe.skipIf(!adminUrl)("a label that nobody uses", () => {
  let stage: StageForTest;
  beforeEach(async () => {
    stage = await startStage();
  });
  afterEach(async () => {
    expect(stage.problems).toEqual([]);
    await stage.close();
  });

  const order = async (o: Record<string, unknown> = {}) => {
    const { email, browser } = await stage.customer();
    const { number } = await stage.given.order({
      email,
      lines: [{ coffee: "blue-door/ethiopia-guji-hambela" }],
      ship: [shop],
      ...o,
    });
    return { number, browser };
  };
  const print = async (number: string) => {
    await (await stage.team("jamie")).call(printLabels, { params, body: { boxes: [{ number }] } });
    await stage.settle();
  };
  const box = async (number: string) =>
    (await (await stage.team("jamie")).call(listBoxes, { params })).boxes.find((b) => b.number === number);
  const labels = () => stage.outside.labels.bought;

  it("costs nobody anything, and the postage of the customer pays for the next one", async () => {
    const { number } = await order();
    await stage.given.until({ number, status: "roasted" });
    // The box is lighter than what the customer paid for.
    stage.outside.labels.prices = { light: 480, heavy: 890 };
    const before = await stage.books(number);
    await print(number);
    const once = await stage.books(number);
    for (let n = 0; n < 2; n++) {
      await (await stage.team("jamie")).call(cancelLabel, { params: { shop, number } });
      await stage.settle();
      expect(await stage.books(number)).toEqual(before);
      expect(await box(number)).toMatchObject({ state: { is: "to_print" }, paidBy: "customer" });
      await print(number);
      expect(await stage.books(number)).toEqual(once);
    }
    expect(labels().map((l) => l.cancelled)).toEqual([true, true, false]);
    // What the shop gets has not changed.
    expect(once.roastery_payable).toBe(before.roastery_payable);
    const late = await (await stage.team("jamie")).ask(cancelLabel, { params: { shop, number: "EB-1" } });
    expect(late.status).toBe(404);
  });

  it("is given back when its roast moves and the customer types another address", async () => {
    const { number, browser } = await order();
    await stage.given.clock({ to: "2027-04-20T14:00:00Z" });
    await print(number);
    const ana = await stage.team("ana");
    const roast = await ana.call(getRoast, { params: { shop, on: "next" } });
    await ana.call(moveRoast, {
      params: { shop, id: roast.id },
      body: { on: "2027-04-22", reason: "repair" },
    });
    await stage.settle();
    const { allowed } = await browser.call(getOrder, { params: { number } });
    expect(allowed).toContain("change");
    const address = {
      recipient: "Dana Kim",
      street: "4200 N Lincoln Ave",
      city: "Chicago",
      region: "IL",
      postalCode: "60618",
      overruled: true,
    };
    await browser.call(changeOrder, { params: { number }, body: { address } });
    await stage.settle();
    expect(labels()).toMatchObject([{ cancelled: true }]);
    expect(await stage.books(number)).not.toHaveProperty("our_bank");

    await stage.given.clock({ to: "2027-04-22T14:00:00Z" });
    await print(number);
    expect(labels()[1]).toMatchObject({ cancelled: false, to: { street: "4200 N Lincoln Ave" } });
  });

  it("is given back when the customer picks it up after all, or calls it off, and the postage goes back whole", async () => {
    const [one, two] = [await order(), await order()];
    await stage.given.clock({ to: "2027-04-20T14:00:00Z" });
    for (const { number } of [one, two]) await print(number);
    const ana = await stage.team("ana");
    const roast = await ana.call(getRoast, { params: { shop, on: "next" } });
    await ana.call(moveRoast, {
      params: { shop, id: roast.id },
      body: { on: "2027-04-22", reason: "repair" },
    });
    await stage.settle();
    await one.browser.call(changeOrder, { params: { number: one.number }, body: { get: "pickup" } });
    await two.browser.call(cancelOrder, { params: { number: two.number } });
    await stage.settle();
    expect(labels().map((l) => l.cancelled)).toEqual([true, true]);
    for (const { number } of [one, two]) {
      const books = await stage.books(number);
      expect(books).not.toHaveProperty("our_bank");
      expect(books).not.toHaveProperty("postage_payable");
      expect(books).not.toHaveProperty("postage_difference");
    }
    expect(await ana.call(getShopOrder, { params: { shop, number: one.number } })).toMatchObject({
      get: "pickup",
      can: expect.not.arrayContaining(["cancel_label", "print_label"]),
    });
    // Somebody has put the box into a mailbox by mistake. The history says so, and the pickup goes on.
    await stage.app.boxNews({
      eventId: "evt_late",
      trackingNumber: labels()[0]?.trackingNumber ?? "",
      kind: "moving",
      at: stage.outside.clock.now(),
      expectedOn: null,
      note: null,
      postalCode: null,
    });
    const { state } = await one.browser.call(getOrder, { params: { number: one.number } });
    expect(state).toMatchObject({ is: "asks", about: "moved", meanwhile: { is: "in_a_roast" } });
    const { history } = await ana.call(getShopOrder, { params: { shop, number: one.number } });
    expect(history.at(-1)).toMatchObject({ what: "shipped" });
  });

  it("on a bag that was ready when they bought it: it is set aside, so nobody calls it off or picks it up instead", async () => {
    const marcala = [{ coffee: "blue-door/honduras-marcala", from: "shelf" }];
    const { number, browser } = await order({ lines: marcala });
    const may = async () => (await browser.call(getOrder, { params: { number } })).allowed;
    expect(await may()).toContain("cancel");
    await print(number);
    await stage.given.clock({ minutes: 300 });
    expect(await may()).not.toEqual(expect.arrayContaining(["cancel"]));
    expect((await browser.ask(cancelOrder, { params: { number } })).code).toBe("too_late");
    expect(labels()).toMatchObject([{ cancelled: false }]);
  });

  it("is given back when it was called off while it was being bought", async () => {
    const { number } = await order();
    await stage.given.until({ number, status: "roasted" });
    const jamie = await stage.team("jamie");
    const { buy } = stage.outside.labels;
    stage.outside.labels.buy = async (what) => {
      const label = await buy.call(stage.outside.labels, what);
      await jamie.call(cancelLabel, { params: { shop, number } });
      return label;
    };
    const before = await stage.books(number);
    await print(number);
    await stage.settle();
    expect(labels()).toMatchObject([{ cancelled: true }]);
    expect(await stage.books(number)).toEqual(before);
    expect(await box(number)).toMatchObject({ state: { is: "to_print" }, paidBy: "customer" });
  });
});
