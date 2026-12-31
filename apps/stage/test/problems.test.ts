import {
  answerChoice,
  cancelOrder,
  cannotMake,
  chooseAfterStop,
  decideReport,
  fromShelf,
  getMyStop,
  getOrder,
  getOurProblem,
  getPayments,
  getReport,
  getShopOrder,
  getStop,
  getTalk,
  getToday,
  listShopProblems,
  lookAgain,
  lookAtProblem,
  type ProblemKind,
  pathOf,
  payPostage,
  reportProblem,
  sendPhoto,
  tickStopStep,
  wasItAllRight,
} from "@eightblocks/contracts";
import { sql } from "kysely";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { adminUrl, type Browser, type StageForTest, startStage } from "./harness";

// Everything that can be wrong with an order (docs/PROBLEMS.md), over HTTP: what the customer gets, who pays, who
// hears of it. The customer never waits for the shop, except when only the shop can know.

const GUJI = "blue-door/ethiopia-guji-hambela";
const MARCALA = "blue-door/honduras-marcala";
const RWANDA = "blue-door/rwanda-nyamasheke";
const PINK = "cedar-and-sons/colombia-pink-bourbon";
const ANA = "ana@bluedoorroasters.example";
const THEO = "theo@cedarandsons.example";

/** One pixel, as a phone would send it. */
const PIXEL = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

describe.skipIf(!adminUrl)("a problem", () => {
  let stage: StageForTest;
  beforeEach(async () => {
    stage = await startStage();
  });
  afterEach(async () => {
    expect(stage.problems).toEqual([]);
    await stage.close();
  });

  const page = (browser: Browser, number: string) => browser.call(getOrder, { params: { number } });
  const photo = async (browser: Browser, number: string): Promise<string> => {
    const answer = await browser.send(pathOf(sendPhoto, { params: { number } }), PIXEL, "image/png");
    expect(answer.statusCode).toBe(200);
    return (answer.json() as { id: string }).id;
  };
  const report = (
    browser: Browser,
    number: string,
    kind: ProblemKind,
    more: Partial<Parameters<typeof browser.call<typeof reportProblem>>[1]["body"]> = {},
  ) => browser.call(reportProblem, { params: { number }, body: { kind, ...more } });

  /** Two bags of Pink Bourbon that lie at the door since Monday. */
  async function delivered(quantity = 2, name = "Dana Kim") {
    const c = await stage.customer(name);
    const { number } = await stage.given.order({
      email: c.email,
      lines: [{ coffee: PINK, quantity, grind: "drip" }],
      ship: ["cedar-and-sons"],
    });
    await stage.given.until({ number, status: "delivered" });
    return { ...c, number };
  }
  async function pickedUp(name = "Dana Kim", coffee = GUJI) {
    const c = await stage.customer(name);
    const { number } = await stage.given.order({ email: c.email, lines: [{ coffee }] });
    await stage.given.until({ number, status: "handed_over" });
    return { ...c, number };
  }

  it("one of two coffees is wrong: the shop reads which one, and how many bags", async () => {
    const { browser, email } = await stage.customer();
    const { number } = await stage.given.order({
      email,
      lines: [{ coffee: GUJI }, { coffee: RWANDA, quantity: 2 }],
    });
    await stage.given.until({ number, status: "handed_over" });
    const { items } = await page(browser, number);
    const rwanda = items.find((i) => i.name === "Rwanda Nyamasheke")?.id;
    await report(browser, number, "torn_bag", {
      item: rwanda,
      wants: "refund",
      photos: [await photo(browser, number)],
    });
    await stage.settle();
    const [letter] = (await stage.given.mails({ to: ANA })).filter((m) => m.template === "shop_problem");
    expect(letter?.text).toContain("- Rwanda Nyamasheke, 12 oz, whole bean");
    expect(letter?.text).not.toContain("Guji");
  });

  it("a pickup became a box, and it smells of mold: the shop reads all that went back, and the next box warns by itself", async () => {
    const lee = await stage.customer("Lee Park");
    const hers = await stage.given.order({
      email: lee.email,
      lines: [{ coffee: PINK }],
      ship: ["cedar-and-sons"],
    });
    const { browser, email } = await stage.customer();
    const { number } = await stage.given.order({ email, lines: [{ coffee: PINK }] });
    await stage.given.until({ number, status: "ready" });
    await stage.given.until({ number: hers.number, status: "shipped" });
    const { shipInstead } = await page(browser, number);
    await browser.call(payPostage, {
      params: { number },
      body: {
        address: {
          recipient: "Dana Kim",
          street: "1500 N Wells St",
          unit: null,
          city: "Chicago",
          region: "IL",
          postalCode: "60610",
        },
        cardToken: "card_visa_4242",
        totalCents: shipInstead?.cents ?? 0,
      },
    });
    await stage.settle();
    await stage.given.until({ number, status: "delivered" });
    await report(browser, number, "bad_smell_or_mold", {
      phone: "7735550118",
      photos: [await photo(browser, number)],
      answers: { ill: "no" },
    });
    await stage.settle();
    // The postage was a payment of its own.
    const { refunds } = await page(browser, number);
    expect(refunds).toHaveLength(2);
    const all = refunds.reduce((n, r) => n + r.amountCents, 0);
    const [letter] = (await stage.given.mails({ to: THEO })).filter((m) => m.template === "shop_problem");
    expect(letter?.text).toContain(`We gave Dana K. $${(all / 100).toFixed(2)} back.`);

    // Nobody has written to anybody yet: one of us calls the shop first.
    await stage.given.box({ number: hers.number, what: "delivered" });
    await stage.settle();
    const [warning] = await stage.given.mails({ to: lee.email });
    expect(warning?.subject).toBe("Please do not drink your Colombia Pink Bourbon");
    expect(warning?.text).toContain("Something went wrong with the Pink Bourbon in this box. Close it and");
    expect(warning?.text).not.toContain("We wrote");
  });

  it("decided before the shop has read of it: the letter of the morning says that it costs nothing", async () => {
    const { browser, number } = await delivered();
    await stage.given.clock({ to: "2027-04-20T04:00:00Z" });
    const photos = [await photo(browser, number)];
    expect((await report(browser, number, "wrong_grind", { bags: 2, wants: "refund", photos })).next).toBe(
      "person",
    );
    await stage.given.weDecide({ number, does: "answered", answer: "It is the grind that you had chosen." });
    await stage.given.clock({ to: "2027-04-20T14:30:00Z" });
    const [letter] = (await stage.given.mails({ to: THEO })).filter((m) => m.template === "shop_problem");
    expect(letter?.text).toContain("We answered Dana K., and gave nothing back. It costs you nothing.");
    expect(letter?.text).not.toContain("disagree");
  });

  it("the wrong grind: a new bag, and the shop carries it", async () => {
    const { browser, number, email } = await delivered();
    const before = await browser.call(lookAtProblem, { params: { number }, query: { kind: "wrong_grind" } });
    expect(before).toMatchObject({
      possible: true,
      until: "2027-05-03",
      photo: "needed",
      newBag: { roastOn: "2027-04-23", arrives: { from: "2027-04-26", until: "2027-04-27" } },
      personAnswersBy: null,
    });
    // One bag of two, then both with the postage.
    expect(before.refunds).toEqual([1982, 4513]);

    // Without a photo the report waits. With one it goes on where it stopped.
    const first = await report(browser, number, "wrong_grind", { note: "The label says whole bean." });
    expect(first.next).toBe("photo");
    const second = await report(browser, number, "wrong_grind", { photos: [await photo(browser, number)] });
    expect(second).toEqual({ reportId: first.reportId, next: "solved" });

    const done = await browser.call(getReport, { params: { number, id: second.reportId } });
    expect(done).toMatchObject({ status: "approved", byItself: true, newBag: { roastOn: "2027-04-23" } });
    const bag = await page(browser, done.newBag?.number ?? "");
    expect(bag).toMatchObject({
      replaces: number,
      items: [{ quantity: 1, grind: "drip" }],
      money: { totalCents: 0 },
    });
    // Our commission on that bag goes back to the shop, and the first sale stays.
    const owed = await stage.world.db
      .selectFrom("order_transfer as t")
      .innerJoin("orders as o", "o.id", "t.order_id")
      .select("t.amount_cents")
      .where("o.number", "=", bag.number)
      .executeTakeFirstOrThrow();
    expect(owed.amount_cents).toBe(420);
    expect(await stage.mailsTo(email)).toContain("problem_solved");
    expect((await stage.given.mails({ to: THEO }))[0]).toMatchObject({
      template: "shop_problem",
      subject: `Wrong grind (${number})`,
    });

    // The new bag is wrong too: no rule sends a third one.
    await stage.given.until({ number: bag.number, status: "delivered" });
    const third = await report(browser, bag.number, "wrong_coffee", {
      photos: [await photo(browser, number)],
    });
    expect(third.next).toBe("person");
    await stage.given.weDecide({ number: bag.number, does: "refund", pays: "roastery" });
    expect((await page(browser, number)).refunds).toMatchObject([{ amountCents: 1982, reason: "problem" }]);
  });

  it("over $25 a person looks first, and the money includes the postage", async () => {
    const { browser, number, email } = await delivered();
    const answer = await report(browser, number, "not_here", { wants: "refund", answers: { looked: "yes" } });
    expect(answer.next).toBe("person");
    expect(await stage.mailsTo(email)).toContain("report_got");
    expect(await browser.call(getReport, { params: { number, id: answer.reportId } })).toMatchObject({
      status: "open",
      amountCents: 4513,
      answerBy: expect.any(String),
    });
    await stage.given.weDecide({ number, does: "refund" });
    expect(await page(browser, number)).toMatchObject({
      status: "refunded",
      refunds: [{ amountCents: 4513, reason: "not_arrived" }],
    });
    // We paid. The shop did nothing wrong and keeps its money.
    expect(await stage.books(number)).toMatchObject({ refund_expense: 4513 + 300 });
  });

  it("taste: a tip, the refund once, and then a no that can be read again", async () => {
    const { browser, number, email } = await pickedUp();
    const tip = await report(browser, number, "not_my_taste", { answers: { off: "too_sour" } });
    expect(tip.next).toBe("tip");
    const shown = await browser.call(getReport, { params: { number, id: tip.reportId } });
    expect(shown.answers.tips).toBe("grind_finer,hotter_water,wait");
    const again = await report(browser, number, "not_my_taste", {
      answers: { off: "too_sour", tip: "tried" },
    });
    expect(again).toEqual({ reportId: tip.reportId, next: "solved" });
    expect(await page(browser, number)).toMatchObject({ refunds: [{ amountCents: 1933, reason: "taste" }] });
    // The shop never learns who did not like it.
    expect(await stage.mailsTo(ANA)).not.toContain("shop_problem");

    const { number: other } = await stage.given.order({ email, lines: [{ coffee: RWANDA }] });
    await stage.given.until({ number: other, status: "handed_over" });
    const no = await report(browser, other, "not_my_taste", { answers: { off: "too_dark" } });
    expect(no.next).toBe("declined");
    const [mail] = await stage.given.mails({ to: email });
    expect(mail?.text).toContain("We cover taste once per customer, and we did that on Wed, Apr 21");
    await browser.call(lookAgain, {
      params: { number: other, id: no.reportId },
      body: { note: "It smelled stale when I opened it." },
    });
    await stage.given.weDecide({ number: other, does: "no", answer: "Sorry, it stays a no." });
    const final = await browser.ask(lookAgain, {
      params: { number: other, id: no.reportId },
      body: { note: "Please" },
    });
    expect(final.code).toBe("too_late");
  });

  it("burnt once is taste and we pay, burnt twice is the roast and the shop pays", async () => {
    const one = await pickedUp("Mei Chen");
    await report(one.browser, one.number, "burnt_or_stale", { wants: "refund" });
    expect((await stage.given.mails({ to: ANA }))[0]?.text).toContain("We pay for it. You are not charged.");
    const c = await stage.customer("Omar Farouk");
    const { number } = await stage.given.order({ email: c.email, lines: [{ coffee: GUJI }] });
    await stage.given.until({ number, status: "handed_over" });
    // His bag is from the same roast.
    await stage.given.change({
      table: "order_item",
      where: {
        order_id: (
          await stage.world.db
            .selectFrom("orders")
            .select("id")
            .where("number", "=", number)
            .executeTakeFirstOrThrow()
        ).id,
      },
      set: { roasted_on: "2027-04-20" },
    });
    await report(c.browser, number, "burnt_or_stale", { wants: "refund" });
    const [mail] = await stage.given.mails({ to: ANA });
    expect(mail?.text).toContain("Two people say the same about one roast.");
    expect(mail?.text).toContain("It comes out of your next payout");
  });

  it("a crushed box is solved at once, and we ask the mail for the money", async () => {
    const { browser, number } = await delivered(1);
    const done = await report(browser, number, "damaged_box", {
      wants: "refund",
      photos: [await photo(browser, number)],
    });
    expect(done.next).toBe("solved");
    expect(await stage.world.db.selectFrom("carrier_claim").select(["kind", "send_until"]).execute()).toEqual(
      [{ kind: "damaged", send_until: "2027-06-15" }],
    );
  });

  it("a photo that never comes: the shop hears of it at no time, and with the photo at once", async () => {
    const { browser, number } = await pickedUp();
    const ana = await stage.team("ana");
    const at = { params: { shop: "blue-door", number } };
    const atShop = async () => {
      const { history, problems } = await ana.call(getShopOrder, at);
      const all = await ana.call(listShopProblems, { params: { shop: "blue-door" } });
      return [
        history.filter((e) => e.what === "problem_reported").length,
        problems.length,
        all.problems.length,
      ];
    };
    expect((await report(browser, number, "wrong_coffee", { wants: "refund" })).next).toBe("photo");
    expect(await atShop()).toEqual([0, 0, 0]);
    // A week later we close it.
    await stage.given.clock({ days: 8 });
    const { rows } = await sql<{ closed_because: string }>`select closed_because from problem_report`.execute(
      stage.world.db,
    );
    expect(rows).toEqual([{ closed_because: "unfinished" }]);
    expect(await atShop()).toEqual([0, 0, 0]);
    // They tell it once more, and this time there is a picture.
    const again = await report(browser, number, "wrong_coffee", {
      wants: "refund",
      photos: [await photo(browser, number)],
    });
    expect(again.next).toBe("solved");
    expect(await atShop()).toEqual([1, 1, 1]);
  });

  it("the door was closed: two more days, a free box, or the money", async () => {
    const c = await stage.customer();
    const { number } = await stage.given.order({ email: c.email, lines: [{ coffee: GUJI }] });
    await stage.given.until({ number, status: "ready" });
    expect((await report(c.browser, number, "shop_closed")).next).toBe("choose");
    expect(await page(c.browser, number)).toMatchObject({
      holdUntil: "2027-04-28",
      choice: { kind: "shop_closed", options: ["pick_up", "ship", "refund"], holdUntil: "2027-04-30" },
    });
    await c.browser.call(answerChoice, {
      params: { number },
      body: {
        option: "ship",
        address: {
          recipient: "Dana Kim",
          street: "2718 W Palmer St",
          unit: "Apt 2",
          city: "Chicago",
          region: "IL",
          postalCode: "60647",
        },
      },
    });
    await stage.given.until({ number, status: "shipped" });
    expect(await page(c.browser, number)).toMatchObject({ status: "shipped", get: "shipping" });
    // The label is the shop's: it was closed during its own hours.
    const box = await stage.world.db
      .selectFrom("shipment")
      .select("postage_paid_by")
      .executeTakeFirstOrThrow();
    expect(box.postage_paid_by).toBe("roastery");
  });

  it("they cannot find the bag: the shop answers on its screen, and the customer reads it at the counter", async () => {
    const c = await stage.customer();
    const { number } = await stage.given.order({ email: c.email, lines: [{ coffee: GUJI }] });
    await stage.given.until({ number, status: "ready" });
    const asked = await report(c.browser, number, "not_found");
    expect(asked.next).toBe("asked_shop");
    const talk = await c.browser.call(getTalk, { params: { number } });
    expect(talk.lines.map((l) => [l.author, l.body])).toEqual([
      ["customer", "#not_found"],
      ["us", "#asked_shop"],
    ]);
    expect(await stage.mailsTo("jamie@bluedoorroasters.example")).toContain("shop_question");
    await stage.given.shopAnswers({
      number,
      answer: "still_here",
      note: "It was on the shelf for Thursday.",
    });
    const after = await c.browser.call(getTalk, { params: { number } });
    expect(after).toMatchObject({ solvedAt: expect.any(String) });
    expect(after.lines.at(-1)).toMatchObject({
      author: "roastery",
      body: "It was on the shelf for Thursday.",
    });
    expect(await page(c.browser, number)).toMatchObject({ status: "ready", holdUntil: "2027-04-30" });
    expect(await stage.mailsTo(c.email)).toContain("bag_found");
    await c.browser.call(wasItAllRight, { params: { number }, body: { yes: true } });
  });

  it("they cannot find the bag, stand at a closed door, and take their money: nobody waits for the answer of the shop anymore", async () => {
    const c = await stage.customer();
    const { number } = await stage.given.order({ email: c.email, lines: [{ coffee: GUJI }] });
    await stage.given.until({ number, status: "ready" });
    const { reportId } = await report(c.browser, number, "not_found");
    await report(c.browser, number, "shop_closed");
    await c.browser.call(answerChoice, { params: { number }, body: { option: "refund" } });
    expect(await page(c.browser, number)).toMatchObject({ status: "refunded" });
    await stage.given.clock({ days: 2 });
    const order = await page(c.browser, number);
    expect(order).toMatchObject({ newBags: [], refunds: [{ amountCents: order.money.totalCents }] });
    expect(await c.browser.call(getReport, { params: { number, id: reportId } })).toMatchObject({
      status: "closed",
    });
  });

  it("something was in a bag that is not in the order anymore: one of us can still read it and answer", async () => {
    const c = await stage.customer();
    const lines = [{ coffee: GUJI }, { coffee: RWANDA }];
    const { number } = await stage.given.order({ email: c.email, lines });
    // The shop has given both away and has not pressed its button.
    await stage.given.until({ number, status: "roasted" });
    const guji = (await page(c.browser, number)).items.find((i) => i.name.includes("Guji"))?.id ?? "";
    const { reportId } = await report(c.browser, number, "foreign_object", {
      item: guji,
      wants: "new_bag",
      phone: "(773) 555-0118",
    });
    // The money for it went back at once, and the order goes on without it.
    const order = await page(c.browser, number);
    expect(order.items.map((i) => i.name)).toEqual(["Rwanda Nyamasheke"]);
    expect(order.problems).toMatchObject([{ id: reportId, itemName: "Ethiopia Guji Hambela" }]);
    const mike = await stage.us("mike");
    expect(await mike.call(getOurProblem, { params: { id: reportId } })).toMatchObject({
      stand: "call",
      coffee: { name: "Ethiopia Guji Hambela" },
    });
    await mike.call(decideReport, {
      params: { id: reportId },
      body: { does: "answered", pays: "roastery", answer: "It was a piece of the bean chute." },
    });
    expect((await page(c.browser, number)).problems).toMatchObject([{ status: "approved" }]);
  });

  it("somebody else took it: a shop that says nothing for a day pays for a new bag", async () => {
    const { browser, number, email } = await pickedUp();
    expect((await report(browser, number, "given_to_someone_else")).next).toBe("asked_shop");
    await stage.given.clock({ days: 1, minutes: 5 });
    const order = await page(browser, number);
    expect(order.newBags).toHaveLength(1);
    expect(await stage.mailsTo(email)).toContain("problem_solved");
    expect((await stage.given.mails({ to: ANA }))[0]?.text).toContain(
      "because nobody answered us in 24 hours",
    );
  });

  it("no email leaves for a day: then nobody reads what was over before it came", async () => {
    const { browser, number, email } = await pickedUp();
    await stage.given.silent({ who: "mail", on: true });
    expect((await report(browser, number, "given_to_someone_else")).next).toBe("asked_shop");
    await stage.given.clock({ days: 1, minutes: 5 });
    await stage.given.silent({ who: "mail", on: false });
    await stage.given.clock({ minutes: 45 });
    const [theirs, hers] = [await stage.mailsTo(email), await stage.mailsTo(ANA)];
    expect(theirs).toContain("problem_solved");
    expect(theirs).not.toContain("report_got");
    expect(hers).toContain("shop_problem");
    expect(hers).not.toContain("shop_question");
  });

  it("somebody else took it, and then the bag is on the shelf after all", async () => {
    const { browser, number } = await pickedUp();
    await report(browser, number, "given_to_someone_else");
    await stage.given.shopAnswers({ number, answer: "still_here" });
    expect(await page(browser, number)).toMatchObject({
      status: "ready",
      holdUntil: "2027-04-28",
      newBags: [],
    });
  });

  it("metal in the bag: the roast stops, a phone rings, and everybody who has it hears of it", async () => {
    const mei = await pickedUp("Mei Chen");
    const lee = await stage.customer("Lee Park");
    const waiting = await stage.given.order({ email: lee.email, lines: [{ coffee: RWANDA }] });
    // Lee's bag is from the same roast as Mei's, and still in the shop.
    const db = stage.world.db;
    const guji = await db
      .selectFrom("order_item as i")
      .innerJoin("orders as o", "o.id", "i.order_id")
      .select(["i.product_variant_id"])
      .where("o.number", "=", mei.number)
      .executeTakeFirstOrThrow();
    await stage.given.until({ number: waiting.number, status: "ready" });
    await db
      .updateTable("order_item")
      .set({ product_variant_id: guji.product_variant_id, roasted_on: "2027-04-20" as never })
      .where("order_id", "=", waiting.orders[0]?.id ?? "")
      .execute();

    const told = await report(mei.browser, mei.number, "foreign_object", {
      note: "A small piece of metal.",
      phone: "(773) 555-0118",
      answers: { ill: "no" },
    });
    expect(told.next).toBe("calling");
    expect(await stage.given.alarms()).toMatchObject([{ title: "Nobody should drink it", loud: true }]);
    expect(await page(mei.browser, mei.number)).toMatchObject({ status: "refunded" });
    // Nobody else has heard of it until one of us has called.
    const stop = await db.selectFrom("batch_stop").selectAll().executeTakeFirstOrThrow();
    expect(stop).toMatchObject({ kind: "safety", stopped_by: "rule", told_at: null });
    expect((await stage.browser().ask(getStop, { params: { id: stop.id } })).status).toBe(404);
    // The bag that is still in the shop does not leave it.
    await expect(stage.given.handOver({ number: waiting.number })).rejects.toThrow();
    // The whole team reads at once what to do, and the Today page says it until somebody has done it.
    for (const email of [ANA, "jamie@bluedoorroasters.example"]) {
      const [letter] = await stage.given.mails({ to: email });
      expect(letter).toMatchObject({ template: "shop_problem" });
      expect(letter?.subject).toBe("Take the April 20 Guji Hambela off the shelf now");
      expect(letter?.text).toContain("do not hand any over");
      expect(letter?.html).toContain(`/problems/stopped/${stop.id}`);
    }
    const jamie = await stage.team("jamie");
    const atShop = { params: { shop: "blue-door" } };
    expect((await jamie.call(getToday, atShop)).stops).toEqual([
      { id: stop.id, kind: "safety", coffee: "Ethiopia Guji Hambela", roastedOn: "2027-04-20" },
    ]);
    await jamie.call(tickStopStep, {
      params: { ...atShop.params, id: stop.id, step: "shelf" },
      body: { done: true },
    });
    expect((await jamie.call(getToday, atShop)).stops).toEqual([]);

    await stage.app.ourStops.tell(
      { email: "mike@eightblocks.example" },
      stop.id,
      "Something went wrong in this batch. Please do not drink it.",
    );
    await stage.settle();
    expect(await stage.mailsTo(lee.email)).toContain("do_not_drink");
    expect(await stage.browser().call(getStop, { params: { id: stop.id } })).toMatchObject({ people: 2 });
    const mine = await lee.browser.call(getMyStop, { params: { number: waiting.number, id: stop.id } });
    expect(mine).toMatchObject({ kind: "safety", choice: null, newBag: { roastOn: "2027-05-04" } });
    // She says nothing, and the next morning the money goes back.
    await stage.given.clock({ days: 1 });
    expect(await page(lee.browser, waiting.number)).toMatchObject({
      status: "refunded",
      refunds: [{ reason: "batch_stopped" }],
    });
  });

  it("four people feel ill after the same roast and tell us in the same second: all are heard, and it stops once", async () => {
    const all = [];
    for (const name of ["Mei Chen", "Lee Park", "Rae Lind", "Omar Farouk"]) {
      const c = await stage.customer(name);
      const { number } = await stage.given.order({ email: c.email, lines: [{ coffee: GUJI }] });
      all.push({ ...c, number });
    }
    await stage.given.roasted({ shop: "blue-door", on: "2027-04-20" });
    for (const c of all) await stage.given.until({ number: c.number, status: "handed_over" });
    const told = await Promise.all(
      all.map((c) => report(c.browser, c.number, "felt_ill", { phone: "7735550118" })),
    );
    expect(told.map((t) => t.next)).toEqual(["calling", "calling", "calling", "calling"]);
    await stage.settle();
    const { db } = stage.world;
    const [stop, ...more] = await db.selectFrom("batch_stop").selectAll().execute();
    expect(more).toEqual([]);
    const theirs = await db.selectFrom("batch_stop_order").select(["choice"]).execute();
    expect(theirs).toEqual(all.map(() => ({ choice: "refund" })));
    // We write to everybody who has it. These four know, and their money is back once.
    await stage.app.ourStops.tell(
      { email: "mike@eightblocks.example" },
      stop?.id ?? "",
      "Please do not drink it.",
    );
    await stage.given.clock({ days: 2 });
    for (const c of all) {
      expect(await stage.mailsTo(c.email)).not.toContain("do_not_drink");
      expect((await page(c.browser, c.number)).refunds).toHaveLength(1);
    }
  });

  it("a good bag, and the one that came for the bad one, are both of a roast that is stopped: each gets a new one", async () => {
    const c = await stage.customer();
    const { number } = await stage.given.order({ email: c.email, lines: [{ coffee: GUJI, quantity: 2 }] });
    await stage.given.until({ number, status: "handed_over" });
    await report(c.browser, number, "missing_bag", { bags: 1, wants: "new_bag" });
    const instead = (await page(c.browser, number)).newBags[0]?.number ?? "";
    const jamie = await stage.team("jamie");
    // One of the same roast stands on the shelf.
    await stage.world.run(sql`
      update product_variant v set ready_quantity = 2, ready_roasted_on = '2027-04-20' from product p
      where p.id = v.product_id and p.slug = 'ethiopia-guji-hambela' and v.size_label = '12 oz'`);
    await jamie.call(fromShelf, { params: { shop: "blue-door", number: instead } });
    const { stopId, people } = await stage.given.stopBatch({
      shop: "blue-door",
      coffee: "ethiopia-guji-hambela",
      roastedOn: "2027-04-20",
      kind: "quality",
      message: "It came out too dark, and yours may be from it.",
    });
    // One letter for each order.
    expect(people).toBe(2);
    for (const n of [number, instead]) {
      const { got } = await c.browser.call(chooseAfterStop, {
        params: { number: n, id: stopId },
        body: { option: "new_bag" },
      });
      expect(got).toBe("new_bag");
      const twice = await c.browser.ask(chooseAfterStop, {
        params: { number: n, id: stopId },
        body: { option: "new_bag" },
      });
      expect(twice.code).toBe("too_late");
    }
    // Two bags were paid. One was missing and came again, and now two of them come once more.
    const { rows } = await sql<{ bags: number }>`
      select sum(i.quantity)::int as bags from order_item i join orders o on o.id = i.order_id
      where o.replaces_order_id is not null and i.roasted_on is null`.execute(stage.world.db);
    expect(rows).toEqual([{ bags: 2 }]);
  });

  /** The shop cannot make this coffee of an order, and its customer takes the money. */
  const cannotMakeOne = async (c: { readonly browser: Browser }, number: string, coffee: string) => {
    const jamie = await stage.team("jamie");
    const at = { shop: "blue-door", number };
    const { items } = await jamie.call(getShopOrder, { params: at });
    const item = items.find((i) => i.name === coffee);
    await jamie.call(cannotMake, { params: at, body: { reason: "green_late", items: [item?.id ?? ""] } });
    await c.browser.call(answerChoice, { params: { number }, body: { option: "refund" } });
    await stage.settle();
  };
  const given = async (c: { readonly browser: Browser }, number: string) =>
    (await page(c.browser, number)).refunds.map((r) => r.amountCents);

  it("a new order with two coffees, and the shop cannot make the one, and then the other: money goes back twice", async () => {
    const c = await stage.customer();
    const { number } = await stage.given.order({
      email: c.email,
      lines: [{ coffee: GUJI }, { coffee: MARCALA }],
    });
    await stage.given.until({ number, status: "handed_over" });
    await report(c.browser, number, "given_to_someone_else", { wants: "new_bag" });
    // Nobody at the shop answers, and it is so much money that one of us looks.
    await stage.given.clock({ days: 1, minutes: 5 });
    await stage.given.weDecide({ number, does: "new_bag", pays: "roastery", answer: "Both come again." });
    const instead = (await page(c.browser, number)).newBags[0]?.number ?? "";
    await cannotMakeOne(c, instead, "Ethiopia Guji Hambela");
    expect(await given(c, number)).toHaveLength(1);
    await cannotMakeOne(c, instead, "Honduras Marcala");
    const back = await given(c, number);
    expect(back).toHaveLength(2);
    const [paid] = stage.outside.payments.moves.filter((m) => m.kind === "payment");
    expect(back.reduce((n, x) => n + x, 0)).toBe(paid?.amount);
    // Nothing of it is left with the shop, and nothing with us but what the card costs.
    expect(await stage.books(number)).toEqual({});
  });

  it("the rest of a new order goes back, and a bag of the first one that was fine stays paid", async () => {
    const c = await stage.customer();
    const { number } = await stage.given.order({
      email: c.email,
      lines: [{ coffee: GUJI, grind: "whole_bean" }, { coffee: GUJI, grind: "drip" }, { coffee: MARCALA }],
    });
    await stage.given.until({ number, status: "handed_over" });
    const { stopId } = await stage.given.stopBatch({
      shop: "blue-door",
      coffee: "ethiopia-guji-hambela",
      roastedOn: "2027-04-20",
      kind: "quality",
      message: "It came out too dark, and yours may be from it.",
    });
    await c.browser.call(chooseAfterStop, { params: { number, id: stopId }, body: { option: "new_bag" } });
    const instead = (await page(c.browser, number)).newBags[0]?.number ?? "";
    await cannotMakeOne(c, instead, "Ethiopia Guji Hambela");
    await c.browser.call(cancelOrder, { params: { number: instead } });
    await stage.settle();
    const refunds = await sql<{ coffee: number }>`
      select sum(f.coffee_cents)::int as coffee from refund f join orders o on o.id = f.order_id
      where o.number = ${number}`.execute(stage.world.db);
    const { items } = await page(c.browser, number);
    const dark = items.filter((i) => i.name === "Ethiopia Guji Hambela");
    expect(dark).toHaveLength(2);
    expect(refunds.rows[0]?.coffee).toBe(dark.reduce((n, i) => n + i.cents, 0));
  });

  it("the shop stops a roast that came out too dark: a new bag for one that never left", async () => {
    const c = await stage.customer();
    const { number } = await stage.given.order({ email: c.email, lines: [{ coffee: GUJI }] });
    await stage.given.until({ number, status: "ready" });
    const { stopId, people } = await stage.given.stopBatch({
      shop: "blue-door",
      coffee: "ethiopia-guji-hambela",
      roastedOn: "2027-04-20",
      kind: "quality",
      message: "It came out too dark, and yours may be from it.",
    });
    expect(people).toBe(1);
    expect(await stage.mailsTo(c.email)).toContain("batch_not_right");
    // It is safe to drink, so only the people who bought it know.
    expect((await stage.browser().ask(getStop, { params: { id: stopId } })).status).toBe(404);
    const done = await c.browser.call(chooseAfterStop, {
      params: { number, id: stopId },
      body: { option: "new_bag" },
    });
    expect(done.got).toBe("new_bag");
    expect(await page(c.browser, number)).toMatchObject({
      status: "fulfilled",
      newBags: [{ roastOn: "2027-04-27" }],
      stops: [{ choice: "new_bag" }],
    });
    const twice = await c.browser.ask(chooseAfterStop, {
      params: { number, id: stopId },
      body: { option: "refund" },
    });
    expect(twice.code).toBe("too_late");
  });

  it("looks up every payment, and gives a missing discount back in the same minute", async () => {
    const c = await stage.customer();
    const { number } = await stage.given.order({ email: c.email, lines: [{ coffee: GUJI }] });
    expect(await c.browser.call(getPayments, { params: { number } })).toMatchObject({
      totalCents: 1933,
      tries: [{ amountCents: 1933, paid: true }],
      refunds: [],
      discounts: [{ shop: "Blue Door Roasters", cents: 300, state: "taken_off" }],
    });
    expect((await report(c.browser, number, "discount_missing")).next).toBe("fine");
  });

  it("we said no, and they tell us the same again: one of us reads that, so there is nothing to look at twice", async () => {
    const c = await stage.customer();
    const { number } = await stage.given.order({ email: c.email, lines: [{ coffee: GUJI }] });
    const first = await report(c.browser, number, "charged_twice", { note: "Twice!" });
    await stage.given.weDecide({ number, does: "no", answer: "It is a hold. It disappears by Monday." });
    await stage.given.clock({ minutes: 1 });
    // They did not ask for money back, so "We cannot refund this one" would be no answer.
    const [letter] = await stage.given.mails({ to: c.email });
    expect(letter).toMatchObject({ template: "said_no", subject: `About your order ${number}` });
    expect(letter?.text).toMatch(/^We looked at it\.\n/);
    const again = await report(c.browser, number, "charged_twice", { note: "It is still there." });
    expect(again.reportId).not.toBe(first.reportId);
    const look = { params: { number, id: first.reportId }, body: { note: "Please look again." } };
    expect(await c.browser.ask(lookAgain, look)).toMatchObject({
      status: 409,
      code: "too_late",
      details: { why: "told_again" },
    });
    await stage.given.clock({ minutes: 1 });
    await stage.given.weDecide({ number, does: "no", answer: "It is gone now, isn't it?" });
    expect((await c.browser.ask(lookAgain, look)).status).toBe(200);
  });

  it("somebody felt ill after the money had gone back: a person calls, and does not answer within four hours", async () => {
    const { browser, number, email } = await pickedUp();
    const photos = [await photo(browser, number)];
    expect((await report(browser, number, "wrong_grind", { wants: "refund", photos })).next).toBe("solved");
    await stage.given.clock({ minutes: 1 });
    expect((await report(browser, number, "felt_ill", { phone: "7735550118" })).next).toBe("calling");
    const [letter] = await stage.given.mails({ to: email });
    expect(letter?.template).toBe("report_got");
    expect(letter?.text).toContain("Please do not drink any more of it. A person calls you today.");
    expect(letter?.text).not.toContain("working hours");
    const [theirs] = (await stage.given.mails({ to: ANA })).filter((m) => m.template === "shop_problem");
    expect(theirs?.text).toContain("We call Dana K. today, too.");
  });

  it("comes too late after 14 days, but never when somebody could get ill", async () => {
    const { browser, number } = await pickedUp();
    await stage.given.clock({ days: 15 });
    const late = await browser.ask(reportProblem, {
      params: { number },
      body: { kind: "burnt_or_stale", wants: "refund" },
    });
    expect(late).toMatchObject({ status: 409, code: "too_late" });
    expect(late.details).toMatchObject({ why: "report_days" });
    const ill = await report(browser, number, "felt_ill", { phone: "7735550118" });
    expect(ill.next).toBe("calling");
  });

  it("only takes pictures, only from people who have the order", async () => {
    const { browser, number } = await pickedUp();
    const url = pathOf(sendPhoto, { params: { number } });
    expect((await browser.send(url, Buffer.from("not a picture"), "image/png")).statusCode).toBe(400);
    const other = await stage.customer("Somebody Else");
    expect((await other.browser.send(url, PIXEL, "image/png")).statusCode).toBe(404);
    // A picture of somebody else cannot be named in a report.
    const theirs = await stage.app.sendPicture(
      { kind: "user", userId: "somebody" },
      "problem",
      new Uint8Array(PIXEL),
    );
    const stolen = await browser.ask(reportProblem, {
      params: { number },
      body: { kind: "torn_bag", photos: [theirs.id] },
    });
    expect(stolen.status).toBe(404);
  });
});
