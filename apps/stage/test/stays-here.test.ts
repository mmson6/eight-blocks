import {
  addressWasRight,
  answerChoice,
  cancelLabel,
  chooseAfterStop,
  fromShelf,
  getMyStop,
  getOrder,
  getOurProblem,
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
  markReady,
  markRoasted,
  type ProblemKind,
  printLabels,
  reopenOurStop,
  reportProblem,
  sayHere,
  tellAboutStop,
  undoHandOver,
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
  const smoke = async () =>
    (
      await stage.given.stopBatch({
        shop,
        coffee: "rwanda-nyamasheke",
        roastedOn: TUE,
        kind: "quality",
        message: "It tastes of smoke. We are sorry.",
      })
    ).stopId;
  const chooses = (number: string, id: string, option: "refund" | "new_bag") =>
    owen.browser.call(chooseAfterStop, { params: { number, id }, body: { option } });

  it("stopped before somebody said that it was roasted: whoever waits for it hears it at once, and chooses", async () => {
    const number = await order();
    await stage.given.clock({ to: `${TUE}T13:20:00Z` });
    const stopId = await smoke();
    const people = async () => (await ana.call(getShopStop, { params: { shop, id: stopId } })).people;
    expect(await people()).toBe(1);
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

  it("stopped, and nobody has said that it was roasted: it stays there, at the counter and in the mail", async () => {
    const lines = [{ coffee: RWANDA }];
    const [a, b] = [await order({ lines }), await order({ lines, ship: [shop] })];
    await stage.given.clock({ to: `${WED}T15:30:00Z` });
    const stopId = await smoke();
    const given = await ana.ask(handOver, { params: { shop, number: a }, body: { proof: "name" } });
    const label = await ana.ask(printLabels, { params, body: { boxes: [{ number: b }] } });
    expect([given.status, label.status]).toEqual([409, 409]);
    // With a new bag the first order is over, and the shop is paid for it.
    await chooses(a, stopId, "new_bag");
    expect((await his(a)).state).toMatchObject({ is: "never_had_it", instead: "new_bag" });
  });

  it("stopped, and then the shop makes it in its next roast: nothing to choose about the first one", async () => {
    const number = await order({ lines: [{ coffee: RWANDA }] });
    await stage.given.clock({ to: `${WED}T15:30:00Z` });
    const what = { shop, coffee: "rwanda-nyamasheke", roastedOn: TUE, message: "Metal fell in." };
    const { stopId: id } = await stage.given.stopBatch({ ...what, kind: "safety" });
    await stage.settle();
    const others = { to: "next_roast", reason: "bad_batch" } as const;
    await ana.call(markRoasted, {
      params: { shop, id: (await plan()).id },
      body: { products: [], on: TUE, others },
    });
    await stage.settle();
    expect((await his(number)).state).toMatchObject({ is: "asks", about: "moved" });
    const stop = await owen.browser.call(getMyStop, { params: { number, id } });
    expect(stop.choice).toBe("other_roast");
    await stage.given.clock({ days: 1 });
    // Once. They have had no money, and their bag was never in their hands.
    expect((await stage.mailsTo(owen.email)).filter((m) => m === "do_not_drink")).toHaveLength(1);
  });

  describe("nobody should drink it, and whoever has it at home is warned", () => {
    const one = (coffee: { coffee: string; size?: string }) => order({ lines: [coffee] });
    const stop = (roastedOn = TUE) =>
      stage.given.stopBatch({
        shop,
        coffee: "ethiopia-guji-hambela",
        roastedOn,
        kind: "safety",
        message: "Metal fell in. Please do not drink it.",
      });
    const give = (number: string, more: object = {}) =>
      ana.call(handOver, { params: { shop, number }, body: { proof: "name", ...more } });
    const tells = (b: Browser, number: string, kind: ProblemKind, more: object = {}) =>
      b.call(reportProblem, { params: { number }, body: { kind, ...more } });

    it.each<[string, number, () => Promise<string>]>([
      [
        "it was handed over before somebody pressed “All roasted”",
        1,
        async () => {
          const number = await one({ coffee: GUJI });
          await stage.given.clock({ to: `${WED}T15:30:00Z` });
          await give(number);
          await stop();
          return number;
        },
      ],
      [
        "it left before anybody pressed “All roasted”, and then the shop says that it was another day than planned",
        1,
        async () => {
          const number = await one({ coffee: GUJI });
          await stage.given.clock({ to: `${WED}T15:30:00Z` });
          await give(number);
          const { id } = await plan();
          await ana.call(markRoasted, { params: { shop, id }, body: { products: null, on: WED } });
          await stop(WED);
          return number;
        },
      ],
      [
        "it left an hour before “All roasted”, and that roast came a day early",
        1,
        async () => {
          const lee = await stage.customer("Lee Park");
          await stage.given.order({ email: lee.email, lines: [{ coffee: GUJI }] });
          await roasted();
          const number = await one({ coffee: GUJI });
          await stage.given.clock({ to: "2027-04-26T23:05:00Z" });
          await give(number);
          await stage.given.clock({ minutes: 20 });
          const { id } = await ana.call(getRoast, { params: { shop, on: "2027-04-27" } });
          await ana.call(markRoasted, { params: { shop, id }, body: { products: null, on: "2027-04-26" } });
          await stop("2027-04-26");
          return number;
        },
      ],
      [
        "their money went back before the stop, and nobody had pressed “Hand over”: also once more on the next day",
        2,
        async () => {
          const number = await one({ coffee: GUJI });
          await stage.given.until({ number, status: "ready" });
          await tells(owen.browser, number, "burnt_or_stale", { wants: "refund" });
          await stop();
          await stage.given.clock({ days: 1 });
          return number;
        },
      ],
      [
        "our rule had stopped it and told nobody, and then the shop tells them",
        1,
        async () => {
          const lee = await stage.customer("Lee Park");
          const theirs = await stage.given.order({ email: lee.email, lines: [{ coffee: GUJI }] });
          const number = await one({ coffee: GUJI });
          for (const n of [theirs.number, number])
            await stage.given.until({ number: n, status: "handed_over" });
          await tells(lee.browser, theirs.number, "foreign_object", { phone: "7735550118" });
          await stop();
          return number;
        },
      ],
      [
        "a tablet without a signal gave it away after the stop: once more, because they hold it now",
        2,
        async () => {
          const number = await one({ coffee: GUJI });
          await stage.given.until({ number, status: "ready" });
          await stop();
          await stage.given.clock({ minutes: 20 });
          const at = new Date(stage.outside.clock.now().getTime() - 600_000).toISOString();
          await give(number, { at });
          return number;
        },
      ],
      [
        "they have not opened the letter: once more on the next day, although their money is back",
        2,
        async () => {
          const number = await one({ coffee: GUJI });
          await stage.given.until({ number, status: "handed_over" });
          await stop();
          await stage.given.clock({ days: 1 });
          return number;
        },
      ],
      [
        "it is in a set, and the other coffee in it turned out to be fine",
        2,
        async () => {
          const aSet = await stage.given.aSet();
          const lee = await stage.customer("Lee Park");
          const theirs = await stage.given.order({ email: lee.email, lines: [aSet] });
          const number = await one(aSet);
          for (const n of [theirs.number, number]) await stage.given.handOver({ number: n });
          const { reportId } = await tells(lee.browser, theirs.number, "felt_ill", { phone: "7735550118" });
          const jamie = await stage.us("jamie");
          const { stops } = await jamie.call(getOurProblem, { params: { id: reportId } });
          for (const { id } of stops)
            await jamie.call(tellAboutStop, { params: { id }, body: { message: "Please do not drink it." } });
          await stage.settle();
          const params = { id: stops[0]?.id ?? "" };
          await jamie.call(reopenOurStop, { params, body: { because: "It was the other one" } });
          return number;
        },
      ],
    ])("%s", async (_, times, happens) => {
      const number = await happens();
      await stage.settle();
      const letters = await stage.mailsTo(owen.email);
      expect(letters.filter((m) => m === "do_not_drink")).toHaveLength(times);
      expect(letters).not.toContain("false_alarm");
      const { items, stops } = await his(number);
      expect([items.map((i) => i.stayed), stops.some((s) => s.fineAgain)]).toEqual([[false], false]);
    });
  });

  it("they had it on the evening before its roast, out of the roast a week ago: it keeps that day", async () => {
    const lee = await stage.customer("Lee Park");
    await stage.given.order({ email: lee.email, lines: [{ coffee: GUJI }] });
    await roasted();
    const number = await order({ lines: [{ coffee: GUJI }] });
    await stage.given.clock({ to: "2027-04-26T23:05:00Z" });
    await ana.call(handOver, { params: { shop, number }, body: { proof: "name" } });
    await stage.given.clock({ to: "2027-04-27T15:30:00Z" });
    const { id } = await ana.call(getRoast, { params: { shop, on: "2027-04-27" } });
    await ana.ask(markRoasted, { params: { shop, id }, body: { products: null } });
    expect((await his(number)).items.map((i) => i.roastedOn)).toEqual([TUE]);
  });

  it("a wrong tap, “Hand over” and “Undo”, before its roast: the bag is still in the plan", async () => {
    const number = await order({ lines: [{ coffee: GUJI }] });
    await stage.given.clock({ to: "2027-04-19T23:05:00Z" });
    const before = await plan();
    await ana.call(handOver, { params: { shop, number }, body: { proof: "name" } });
    await ana.call(undoHandOver, { params: { shop, number } });
    expect((await plan()).coffees).toEqual(before.coffees);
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
    expect(line).toMatchObject({
      number,
      stopped: true,
      state: { is: "asks", about: "stop", meanwhile: { is: "roasted" } },
    });
    expect(line?.items.map((i) => [i.name, i.stopped])).toEqual([
      ["Ethiopia Guji Hambela", false],
      ["Rwanda Nyamasheke", true],
    ]);
    await ana.call(markReady, { params, body: { numbers: [number] } });
    await stage.given.clock({ to: `${WED}T15:30:00Z` });
    await owen.browser.call(sayHere, { params: { number }, body: { what: "counter" } });
    const [here] = (await ana.call(getPulse, { params, body: {} })).here;
    expect(here?.orders).toMatchObject([
      {
        state: { is: "asks", about: "stop", meanwhile: { is: "ready" } },
        staysHere: ["Rwanda Nyamasheke"],
        coffees: [{ quantity: 2 }],
      },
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

  it("the box goes without it, weighs less, and nobody warns of a bag that is not in it", async () => {
    const number = await order({ ship: [shop] });
    await roasted();
    const whole = await box(number);
    expect(whole).toMatchObject({ stays: [], state: { is: "to_print" } });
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
    expect(await box(both)).toMatchObject({
      state: { is: "must_stay", why: "part" },
      stays: ["Rwanda Nyamasheke"],
    });
    expect(await box(only)).toMatchObject({
      state: { is: "must_stay", why: "stopped", url: expect.any(String) },
    });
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
    expect(await box(both)).toMatchObject({ state: { is: "printed" }, stays: ["Rwanda Nyamasheke"] });
  });

  it("“I have one on the shelf” is no way out when that one is from the same roast", async () => {
    const number = await order({ lines: [{ coffee: RWANDA }] });
    await roasted();
    await ana.call(markReady, { params, body: { numbers: [number] } });
    await stage.given.clock({ minutes: 30 });
    await chooses(number, await smoke(), "new_bag");
    await stage.settle();
    const next = `${number}-B`;
    expect(await page(next)).toMatchObject({ state: { is: "in_a_roast", isOpen: true }, replaces: number });
    expect((await page(next)).can).not.toContain("from_shelf");
    // The page may be older than the stop.
    const old = await ana.ask(fromShelf, { params: { shop, number: next } });
    expect(old).toMatchObject({ status: 409, details: { why: "batch_stopped" } });
    expect(await page(next)).toMatchObject({ state: { is: "in_a_roast", isOpen: true } });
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
    expect(await box(number)).toMatchObject({ state: { is: "new_address" }, stays: [] });
    expect((await today()).toShip.map((l) => l.number)).toEqual([number]);
    expect((await plan()).toShip).toEqual([number]);
    // "Print the new label" stands on its page, and works once.
    expect((await page(number)).can).toContain("print_label");
    await ana.call(printLabels, { params, body: { boxes: [{ number }] } });
    await stage.settle();
    expect((await page(number)).can).not.toContain("print_label");
    expect((await page(number)).can).toContain("cancel_label");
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
    expect(orders.find((o) => o.number === number)).toMatchObject({ state: { is: "with_them" } });
  });
});
