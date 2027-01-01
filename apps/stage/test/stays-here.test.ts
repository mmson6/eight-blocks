import {
  addressWasRight,
  answerChoice,
  cancelLabel,
  chooseAfterStop,
  fromShelf,
  getOrder,
  getPayment,
  getPulse,
  getRoast,
  getShelf,
  getShopOrder,
  getShopStop,
  getStickers,
  getToday,
  handOver,
  listBoxes,
  listShopOrders,
  lookAtHandRefund,
  markReady,
  markRoasted,
  moveRoast,
  payPostage,
  printLabels,
  refundByHand,
  reportProblem,
  sayGotIt,
  sayHere,
} from "@eightblocks/contracts";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { adminUrl, type Browser, type StageForTest, startStage } from "./harness";

// A roast is stopped, and the shop has a bag of it on the table, on the shelf, or in a box with a label on it. Every list says what stays and what
// goes, so that nobody packs, hands over or mails the wrong one, and nobody forgets the good one beside it. Today is Thursday, April 15, 2027.

const shop = "blue-door";
const params = { shop };
const [GUJI, RWANDA] = [`${shop}/ethiopia-guji-hambela`, `${shop}/rwanda-nyamasheke`];
const [TUE, WED] = ["2027-04-20", "2027-04-21"];

describe.skipIf(!adminUrl)("what stays in the shop, and what goes", () => {
  let stage: StageForTest;
  let ana: Browser;
  let owen: { readonly email: string; readonly browser: Browser };
  beforeEach(async () => {
    stage = await startStage();
    const { person } = await stage.given.signedIn({ email: "ana@bluedoorroasters.example" });
    ana = await stage.browser().signIn(person);
    owen = await stage.customer();
  });
  afterEach(async () => {
    expect(stage.problems).toEqual([]);
    await stage.close();
  });
  const order = async (more: object = {}) =>
    (
      await stage.given.order({
        email: owen.email,
        name: "Owen Lund",
        lines: [{ coffee: GUJI, quantity: 2 }, { coffee: RWANDA }],
        ...more,
      })
    ).number;
  const his = (number: string) => owen.browser.call(getOrder, { params: { number } });
  const page = (number: string) => ana.call(getShopOrder, { params: { shop, number } });
  const plan = () => ana.call(getRoast, { params: { shop, on: TUE } });
  const today = () => ana.call(getToday, { params });
  const box = async (number: string) =>
    (await ana.call(listBoxes, { params })).boxes.find((b) => b.number === number);
  const roasted = async () => {
    await stage.given.clock({ to: `${TUE}T13:20:00Z` });
    await ana.call(markRoasted, { params: { shop, id: (await plan()).id }, body: { products: null } });
  };
  /** The Rwanda of Tuesday tastes of smoke. */
  const smoke = async (coffee = "rwanda-nyamasheke") =>
    (
      await stage.given.stopBatch({
        shop,
        coffee,
        roastedOn: TUE,
        kind: "quality",
        message: "It tastes of smoke. We are sorry.",
      })
    ).stopId;
  const chooses = (number: string, id: string, option: "refund" | "new_bag") =>
    owen.browser.call(chooseAfterStop, { params: { number, id }, body: { option } });

  it("stopped before somebody said that it was roasted: whoever has it hears it in that moment, and chooses", async () => {
    const number = await order();
    await stage.given.clock({ to: `${TUE}T13:20:00Z` });
    const stopId = await smoke();
    const people = async () => (await ana.call(getShopStop, { params: { shop, id: stopId } })).people;
    expect(await people()).toBe(0);
    await roasted();
    await stage.settle();
    expect(await people()).toBe(1);
    expect(await stage.mailsTo(owen.email)).toContain("batch_not_right");
    expect((await page(number)).stop).toMatchObject({ id: stopId, choice: null });
    await chooses(number, stopId, "refund");
    expect((await owen.browser.call(getOrder, { params: { number } })).refunds).toHaveLength(1);
    // Once, however often the clock looks.
    await stage.given.clock({ minutes: 61 });
    expect((await stage.mailsTo(owen.email)).filter((t) => t === "batch_not_right")).toHaveLength(1);
  });

  it("one of us gives the money for it, and then they come for the other one: nothing is left to choose, and no clock looks for it", async () => {
    const number = await order({ lines: [{ coffee: GUJI }, { coffee: RWANDA }] });
    await roasted();
    const stopId = await smoke();
    const mike = await stage.us("mike");
    const bag = (await mike.call(getPayment, { params: { number } })).orders[0]?.items.find((i) =>
      i.name.startsWith("Rwanda"),
    );
    const one = { why: "other" as const, bags: [{ item: bag?.id ?? "", bags: 1 }] };
    const { amountCents } = await mike.call(lookAtHandRefund, { params: { number }, body: one });
    await mike.call(refundByHand, { params: { number }, body: { ...one, amountCents } });
    await stage.given.clock({ to: `${WED}T15:00:00Z` });
    await ana.call(markReady, { params, body: { numbers: [number] } });
    await ana.call(handOver, { params: { shop, number }, body: { proof: "name" } });
    expect((await his(number)).items).toMatchObject([{ name: "Ethiopia Guji Hambela" }]);
    // A week later silence would mean the money. They have it.
    await stage.given.clock({ to: "2027-04-29T14:00:00Z" });
    expect(await ana.call(getShopStop, { params: { shop, id: stopId } })).toMatchObject({
      people: 1,
      undecided: 0,
      refunds: 0,
    });
    expect((await his(number)).refunds).toHaveLength(1);
  });

  it("nobody packs it, and the other one goes on the shelf and over the counter", async () => {
    const number = await order();
    await roasted();
    const stopId = await smoke();
    const now = await plan();
    expect(now.stopped).toEqual([{ id: stopId, coffee: "Rwanda Nyamasheke", bags: 1 }]);
    expect(now.bagsToPack.map((b) => b.coffee)).toEqual(["Ethiopia Guji Hambela", "Ethiopia Guji Hambela"]);
    expect(now.pack.map((p) => p.coffee)).toEqual(["Ethiopia Guji Hambela"]);
    expect(now.toSetAside).toEqual([number]);
    const stickers = async (query: object) => (await ana.call(getStickers, { params, query })).stickers;
    expect((await stickers({ roast: TUE })).map((s) => s.coffee)).not.toContain("Rwanda Nyamasheke");
    // Whoever asks for the stickers of one order gets all of them.
    expect(await stickers({ order: number })).toHaveLength(3);

    const [line] = (await today()).toSetAside;
    expect(line).toMatchObject({ number, stopped: true, stays: false });
    expect(line?.items.map((i) => [i.name, i.stopped])).toEqual([
      ["Ethiopia Guji Hambela", false],
      ["Rwanda Nyamasheke", true],
    ]);
    await ana.call(markReady, { params, body: { numbers: [number] } });
    await stage.given.clock({ to: `${WED}T15:30:00Z` });
    await owen.browser.call(sayHere, { params: { number }, body: { what: "counter" } });
    const [here] = (await ana.call(getPulse, { params, body: {} })).here;
    expect(here?.orders).toMatchObject([
      { stopped: true, stays: false, staysHere: ["Rwanda Nyamasheke"], coffees: [{ quantity: 2 }] },
    ]);
    await ana.call(handOver, { params: { shop, number }, body: { proof: "name" } });
    expect((await page(number)).stop).toEqual({ id: stopId, told: true, choice: null });
    // It has never left, also before he has chosen what he wants for it.
    expect((await his(number)).items.map((i) => [i.name, i.stopped, i.stayed])).toEqual([
      ["Ethiopia Guji Hambela", false, false],
      ["Rwanda Nyamasheke", true, true],
    ]);
    // A bag that was handed over is not one that waits for its sticker, although this shop has ticked none.
    expect((await plan()).bagsToPack.every((b) => b.packed !== null)).toBe(true);
  });

  it("two orders at the same counter, and the bag of one of them stays: it does not ring, and nobody has it", async () => {
    const [good, smoked] = [
      await order({ lines: [{ coffee: GUJI }] }),
      await order({ lines: [{ coffee: RWANDA }] }),
    ];
    await roasted();
    await stage.given.clock({ to: `${WED}T15:00:00Z` });
    await ana.call(markReady, { params, body: { numbers: [good, smoked] } });
    const stopId = await smoke();
    await stage.given.clock({ minutes: 30 });
    const here = await owen.browser.call(sayHere, { params: { number: good }, body: { what: "counter" } });
    expect(here.together).toEqual([]);
    const rings = async () => (await ana.call(getPulse, { params, body: {} })).here;
    expect((await rings()).map((h) => h.orders.map((o) => o.number))).toEqual([[good]]);
    // The other one is an old page of theirs: that bag never left the shop.
    expect((await owen.browser.ask(sayGotIt, { params: { number: smoked } })).code).toBe("too_late");
    expect(await owen.browser.call(sayGotIt, { params: { number: good } })).toEqual({ numbers: [good] });
    expect(await rings()).toEqual([]);
    expect((await his(good)).status).toBe("fulfilled");
    expect((await his(smoked)).status).toBe("ready");
    await chooses(smoked, stopId, "refund");
    expect((await his(smoked)).refunds).toHaveLength(1);
  });

  it("the box goes without it, weighs less, and nobody warns of a bag that is not in it", async () => {
    const number = await order({ ship: [shop] });
    await roasted();
    const whole = await box(number);
    expect(whole).toMatchObject({ stays: [], hint: null });
    const stopId = await smoke();
    const rest = await box(number);
    expect(rest).toMatchObject({ stays: ["Rwanda Nyamasheke"], coffees: "Ethiopia Guji Hambela, 12 oz × 2" });
    expect(rest?.grams).toBeLessThan(whole?.grams ?? 0);
    expect((await today()).toShip.map((l) => l.number)).toEqual([number]);

    await stage.given.clock({ minutes: 60 });
    await ana.call(printLabels, { params, body: { boxes: [{ number }] } });
    await stage.settle();
    expect((await box(number))?.grams).toBe(rest?.grams);
    expect(stage.outside.labels.bought.at(-1)?.parcel.grams).toBe(rest?.grams);
    expect((await today()).keepBack).toEqual([]);
    await chooses(number, stopId, "refund");
    await stage.given.box({ number, what: "scanned", note: "Left Chicago" });
    const sent = await his(number);
    expect(sent.items.map((i) => i.name)).toEqual(["Ethiopia Guji Hambela"]);
    expect(sent.without).toMatchObject([{ name: "Rwanda Nyamasheke", quantity: 1 }]);
    await stage.given.clock({ to: "2027-04-23T15:00:00Z" });
    await stage.given.box({ number, what: "delivered", note: "Left at the front door" });
    const [mail] = (await stage.given.mails({ to: owen.email })).filter((m) => m.template === "delivered");
    expect(mail?.subject).not.toMatch(/drink/);
    expect(mail?.text).not.toContain("Rwanda");
    const atHome = (await owen.browser.call(getShelf, {})).bags.map((b) => b.coffee?.name);
    expect(new Set(atHome)).toEqual(new Set(["Ethiopia Guji Hambela"]));
  });

  it("a box with its label comes out of the mail, and its label is cancelled", async () => {
    const [both, only] = [
      await order({ ship: [shop] }),
      await order({ ship: [shop], lines: [{ coffee: RWANDA }] }),
    ];
    await roasted();
    await ana.call(printLabels, { params, body: { boxes: [{ number: both }, { number: only }] } });
    await stage.settle();
    expect((await today()).keepBack).toEqual([]);
    await stage.given.clock({ minutes: 60 });
    const stopId = await smoke();

    const keep = async () => (await today()).keepBack.map((l) => [l.number, l.why]).sort();
    const why = { [both]: "part", [only]: "stopped" };
    expect(await keep()).toEqual([both, only].sort().map((n) => [n, why[n]]));
    expect(await box(both)).toMatchObject({ hint: "part", stays: ["Rwanda Nyamasheke"] });
    expect(await box(only)).toMatchObject({ hint: "stopped", status: "label" });
    const stop = await ana.call(getShopStop, { params: { shop, id: stopId } });
    expect(stop.boxes).toEqual(
      [both, only].sort().map((number) => ({ number, name: "Owen L.", why: why[number] })),
    );

    // The money is back, and the box still stands in the heap for the mail.
    await chooses(only, stopId, "refund");
    await chooses(both, stopId, "refund");
    expect(await keep()).toEqual([both, only].sort().map((n) => [n, why[n]]));
    await ana.call(cancelLabel, { params: { shop, number: only } });
    // The other one is packed again, without the bag, and gets a label of its own weight.
    await ana.call(cancelLabel, { params: { shop, number: both } });
    await stage.settle();
    expect(await keep()).toEqual([]);
    expect(await box(only)).toBeUndefined();
    await stage.given.clock({ minutes: 5 });
    await ana.call(printLabels, { params, body: { boxes: [{ number: both }] } });
    await stage.settle();
    expect(await keep()).toEqual([]);
    expect(await box(both)).toMatchObject({ hint: null, stays: ["Rwanda Nyamasheke"] });
  });

  it("“I have one on the shelf” is no way out when that one is from the same roast", async () => {
    const number = await order({ lines: [{ coffee: RWANDA }] });
    await roasted();
    await ana.call(markReady, { params, body: { numbers: [number] } });
    await stage.given.clock({ minutes: 30 });
    await chooses(number, await smoke(), "new_bag");
    await stage.settle();
    const next = `${number}-B`;
    expect(await page(next)).toMatchObject({ status: "placed", replaces: number });
    expect((await page(next)).can).not.toContain("from_shelf");
    // The page may be older than the stop.
    const old = await ana.ask(fromShelf, { params: { shop, number: next } });
    expect(old).toMatchObject({ status: 409, details: { why: "batch_stopped" } });
    expect(await page(next)).toMatchObject({ status: "placed" });
    // A week later there are others.
    const other = await order({ lines: [{ coffee: RWANDA }] });
    await stage.given.until({ number: other, status: "roasted" });
    const { roastedOn } = await his(other);
    expect(roastedOn).not.toBe(TUE);
  });

  it("a box that came back stands in no list to send until its customer has said where it goes", async () => {
    const number = await order({ ship: [shop], lines: [{ coffee: GUJI }] });
    await stage.given.until({ number, status: "shipped" });
    await stage.given.box({ number, what: "returning", note: "Address not found" });
    await stage.given.clock({ days: 2 });
    await stage.given.box({ number, what: "returned", postalCode: "60647", note: "Back at the shop" });
    expect(await box(number)).toBeUndefined();
    expect((await today()).cameBack.map((l) => l.number)).toEqual([number]);
    expect((await plan()).toShip).toEqual([]);
    expect(await page(number)).toMatchObject({ asks: { kind: "returned", withoutAnswer: "pick_up" } });
    expect((await page(number)).can).not.toContain("print_label");
    // The address was right all the time, so the mail was at fault, and it goes out again for nothing.
    expect(await owen.browser.call(addressWasRight, { params: { number } })).toEqual({ right: true });
    await owen.browser.call(answerChoice, { params: { number }, body: { option: "ship" } });
    await stage.settle();
    expect(await box(number)).toMatchObject({ hint: "new_address", status: "none", stays: [] });
    expect((await today()).toShip.map((l) => l.number)).toEqual([number]);
    expect((await plan()).toShip).toEqual([number]);
    // "Print the new label" stands on its page, and works once.
    expect((await page(number)).can).toContain("print_label");
    await ana.call(printLabels, { params, body: { boxes: [{ number }] } });
    await stage.settle();
    expect((await page(number)).can).not.toContain("print_label");
    expect((await page(number)).can).toContain("cancel_label");
  });

  it("stopped while the mail brings the box back: it does not go out again, and what they paid for that goes back", async () => {
    const address = {
      recipient: "Owen Lund",
      street: "1500 N Wells St",
      unit: "Apt 4",
      city: "Chicago",
      region: "IL",
      postalCode: "60610",
    };
    const box = { ship: [shop], lines: [{ coffee: RWANDA }] };
    const numbers = [await order(box), await order(box)] as const;
    for (const number of numbers) {
      await stage.given.until({ number, status: "shipped" });
      await stage.given.box({ number, what: "returning", note: "Address not found" });
      const { shipInstead } = await his(number);
      const body = { address, cardToken: "card_visa_4242", totalCents: shipInstead?.cents ?? 0 };
      expect((await owen.browser.call(payPostage, { params: { number }, body })).status).toBe("paid");
    }
    await stage.settle();
    const [first, second] = numbers;
    const stopId = await smoke();
    await stage.settle();

    // A new bag, before the first one is back: to the new address, and the shop pays its postage.
    await chooses(first, stopId, "new_bag");
    await stage.settle();
    expect(await his(`${first}-B`)).toMatchObject({ get: "shipping", shipTo: { street: "1500 N Wells St" } });
    const money = async (number: string) => (await his(number)).refunds.map((r) => r.reason);
    expect(await money(first)).toEqual(["batch_stopped"]);
    const letters = async () =>
      (await stage.given.mails({ to: owen.email })).filter((m) => m.template === "refund").map((m) => m.text);
    expect(await letters()).toHaveLength(1);
    expect((await letters())[0]).toContain(
      "Blue Door Roasters called this roast back, so the box does not go out again. This is the postage that you had paid for it.",
    );

    // Nothing is chosen yet for the other one when it is at the shop again.
    await stage.given.clock({ days: 1 });
    for (const number of numbers)
      await stage.given.box({ number, what: "returned", postalCode: "60647", note: "Back at the shop" });
    await stage.settle();
    expect(await his(second)).toMatchObject({ status: "roasted", get: "pickup" });
    expect((await today()).toShip).toEqual([]);
    expect([await money(first), await money(second)]).toEqual([["batch_stopped"], ["batch_stopped"]]);
    expect(await letters()).toHaveLength(2);
    await chooses(second, stopId, "refund");
    expect(await money(second)).toEqual(["batch_stopped", "batch_stopped"]);
  });

  it("the shop never reads who did not like a coffee, and the money of that moment is not in its history", async () => {
    const number = await order({ lines: [{ coffee: GUJI }] });
    await stage.given.until({ number, status: "handed_over" });
    await stage.given.clock({ days: 9 });
    await owen.browser.call(reportProblem, {
      params: { number },
      body: { kind: "not_my_taste", wants: "refund", answers: { off: "too_sour", tip: "tried" } } as never,
    });
    await stage.settle();
    expect((await his(number)).refunds.length).toBeGreaterThan(0);
    const seen = await page(number);
    expect(seen.history.map((h) => h.what)).not.toContain("problem_reported");
    expect(seen.history.map((h) => h.what)).not.toContain("problem_decided");
    expect(seen.history.map((h) => h.what)).not.toContain("refunded");
    expect(seen.problems).toEqual([]);
    const { orders } = await ana.call(listShopOrders, { params, query: { show: "done" } });
    expect(orders.find((o) => o.number === number)).toMatchObject({ status: "fulfilled", neverLeft: false });
  });

  it("the second time a roast moves, silence is the money, and the shop reads that", async () => {
    const number = await order({ lines: [{ coffee: GUJI }] });
    const move = async (on: string, to: string) =>
      ana.call(moveRoast, {
        params: { shop, id: (await ana.call(getRoast, { params: { shop, on } })).id },
        body: { on: to, reason: "repair" },
      });
    await move(TUE, "2027-04-22");
    expect((await page(number)).asks).toMatchObject({
      kind: "moved",
      withoutAnswer: "new_day",
      chosen: null,
    });
    await move("2027-04-22", "2027-04-26");
    expect((await page(number)).asks).toMatchObject({ kind: "moved", withoutAnswer: "refund", chosen: null });
  });
});
