import {
  addressWasRight,
  answerChoice,
  cancelLabel,
  getOrder,
  getShopOrder,
  listBoxes,
  lookAtHandRefund,
  payPostage,
  printLabels,
  refundByHand,
} from "@eightblocks/contracts";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { adminUrl, type Browser, type StageForTest, startStage } from "./harness";

// What the mail knows of a box, and what it does not say (Web 7.12, 3.3, 3.20, 3.37). It has no word for "late" and none for "it is back at
// the shop", its scans repeat themselves, and some never reach us. Today is Thursday, April 15, 2027, 9:12 am. Blue Door roasts on Tuesday.

const shop = "blue-door";
const params = { shop };
const GUJI = "blue-door/ethiopia-guji-hambela";
const WELLS = {
  recipient: "Dana Kim",
  street: "1500 N Wells St",
  unit: "Apt 4",
  city: "Chicago",
  region: "IL",
  postalCode: "60610",
};

describe.skipIf(!adminUrl)("a box", () => {
  let stage: StageForTest;
  beforeEach(async () => {
    stage = await startStage();
  });
  afterEach(async () => {
    expect(stage.problems).toEqual([]);
    await stage.close();
  });

  const order = async (status: "roasted" | "shipped", quantity = 1) => {
    const { email, browser } = await stage.customer();
    const { number } = await stage.given.order({ email, lines: [{ coffee: GUJI, quantity }], ship: [shop] });
    await stage.given.until({ number, status });
    return { number, email, browser };
  };
  const page = (browser: Browser, number: string) => browser.call(getOrder, { params: { number } });
  /** They pay for a second way while it goes back. Returns what that costs. */
  const paysAgain = async (browser: Browser, number: string) => {
    const totalCents = (await page(browser, number)).shipInstead?.cents ?? 0;
    const body = { address: WELLS, cardToken: "card_visa_4242", totalCents };
    expect((await browser.call(payPostage, { params: { number }, body })).status).toBe("paid");
    await stage.settle();
    return totalCents;
  };
  const labels = () => stage.outside.labels.bought;
  /** The label service was silent, and our programs said so. */
  const saidSo = () => {
    const said = stage.problems.splice(0);
    expect(said.length).toBeGreaterThan(0);
    expect(said.filter((p) => !/EasyPost does not answer/.test(p))).toEqual([]);
  };
  const count = async (email: string, letter: string) =>
    (await stage.mailsTo(email)).filter((l) => l === letter).length;

  describe("has a size", () => {
    it("which we guess, until the shop has measured it once", async () => {
      const [one, two] = [await order("roasted"), await order("roasted", 2)];
      const jamie = await stage.team("jamie");
      const { sizes } = await jamie.call(listBoxes, { params });
      expect(sizes.map((s) => s.upToGrams)).toEqual([453, 907, 1360, 2267, 4535, 9071, 31_750]);
      expect(sizes[0]).toEqual({ upToGrams: 453, length: 10, width: 7, height: 3, isOurs: true });

      await jamie.call(printLabels, {
        params,
        body: {
          boxes: [{ number: one.number }, { number: two.number }],
          sizes: [{ upToGrams: 453, length: 3.5, width: 9.25, height: 6 }],
        },
      });
      await stage.settle();
      expect(labels().map((l) => l.parcel)).toEqual([
        { grams: 395, size: { length: 9.3, width: 6, height: 3.5 } },
        { grams: 750, size: { length: 12, width: 9, height: 4 } },
      ]);
      const next = await jamie.call(listBoxes, { params });
      expect(next.sizes.slice(0, 2)).toMatchObject([
        { length: 9.3, width: 6, height: 3.5, isOurs: false },
        { length: 12, isOurs: true },
      ]);

      // The next one goes in the same box, and what it costs is asked for that box.
      const third = await order("roasted");
      await jamie.call(printLabels, { params, body: { boxes: [{ number: third.number }] } });
      await stage.settle();
      expect(labels().at(-1)?.parcel.size).toEqual({ length: 9.3, width: 6, height: 3.5 });
    });

    it("that the mail takes, or no label is printed", async () => {
      const { number } = await order("roasted");
      const jamie = await stage.team("jamie");
      const print = (size: { length: number; width: number; height: number; upToGrams?: number }) =>
        jamie.ask(printLabels, {
          params,
          body: { boxes: [{ number }], sizes: [{ upToGrams: 453, ...size }] },
        });
      const wrong = { status: 400, code: "invalid_request" };
      expect(await print({ length: 60, width: 20, height: 20 })).toMatchObject(wrong);
      expect(await print({ length: 5, width: 4, height: 3 })).toMatchObject(wrong);
      expect(await print({ length: 10, width: 7, height: 3, upToGrams: 500 })).toMatchObject(wrong);
      await stage.settle();
      expect(labels()).toEqual([]);
      const { boxes, sizes } = await jamie.call(listBoxes, { params });
      expect(boxes.find((b) => b.number === number)?.state.is).toBe("to_print");
      expect(sizes[0]?.isOurs).toBe(true);
    });
  });

  describe("has one label", () => {
    const print = async (number: string) =>
      (await stage.team("jamie")).call(printLabels, { params, body: { boxes: [{ number }] } });

    it("also when the answer gets lost after it was paid", async () => {
      const { number } = await order("roasted");
      stage.outside.labels.loseNextAnswer = true;
      await print(number);
      await stage.settle();
      saidSo();
      expect(labels()).toHaveLength(1);
      await stage.given.clock({ minutes: 2 });
      expect(labels()).toHaveLength(1);
      expect(stage.outside.labels.known).toHaveLength(1);
      const { box } = await (await stage.team("jamie")).call(getShopOrder, { params: { shop, number } });
      expect(box).toMatchObject({ tracking: labels()[0]?.trackingNumber });
    });

    it("that comes late: the team reads it once, for all of one press", async () => {
      const [one, two] = [await order("roasted"), await order("roasted")];
      await stage.given.silent({ who: "labels", on: true });
      const jamie = await stage.team("jamie");
      await jamie.call(printLabels, {
        params,
        body: { boxes: [{ number: one.number }, { number: two.number }] },
      });
      await stage.settle();
      await stage.given.clock({ minutes: 2 });
      saidSo();
      const box = async () =>
        (await jamie.call(getShopOrder, { params: { shop, number: one.number } })).box ?? {};
      // Nobody reads "The label is printed" while USPS is still making it.
      expect(await box()).toMatchObject({ hasLabel: false });
      await stage.given.silent({ who: "labels", on: false });
      await stage.given.clock({ minutes: 6 });
      expect(labels()).toHaveLength(2);
      expect(await box()).toMatchObject({ hasLabel: true });
      const letters = async () =>
        (await stage.given.mails({ to: "jamie@bluedoorroasters.example" })).filter(
          (m) => m.template === "labels_ready",
        );
      expect(await letters()).toEqual([]);
      await stage.given.clock({ minutes: 2 });
      expect((await letters()).map((m) => m.subject)).toEqual(["Your two shipping labels are there now"]);
      await stage.given.clock({ minutes: 60 });
      expect(await letters()).toHaveLength(1);
    });

    it("and gives it back when it was called off meanwhile and nobody knows whether it was paid", async () => {
      const { number } = await order("roasted");
      const before = await stage.books(number);
      stage.outside.labels.loseNextAnswer = true;
      await print(number);
      await stage.settle();
      saidSo();
      const jamie = await stage.team("jamie");
      await jamie.call(cancelLabel, { params: { shop, number } });
      await stage.given.clock({ minutes: 2 });
      expect(labels()).toMatchObject([{ cancelled: true }]);
      expect(await stage.books(number)).toEqual(before);
    });

    it("the one that is on it: called off, and it went with it all the same", async () => {
      const { number, browser } = await order("roasted");
      const jamie = await stage.team("jamie");
      await print(number);
      await stage.settle();
      const once = await stage.books(number);
      await jamie.call(cancelLabel, { params: { shop, number } });
      await stage.settle();
      await print(number);
      await stage.settle();
      const [first, second] = labels();
      expect([first?.cancelled, second?.cancelled]).toEqual([true, false]);
      await stage.app.boxNews({
        eventId: "evt_first",
        trackingNumber: first?.trackingNumber ?? "",
        kind: "moving",
        at: stage.outside.clock.now(),
        expectedOn: null,
        note: null,
        postalCode: null,
      });
      await stage.settle();
      expect(await page(browser, number)).toMatchObject({
        state: { is: "on_its_way" },
        box: { tracking: first?.trackingNumber },
      });
      expect(second?.cancelled).toBe(true);
      const { our_bank, postage_payable } = await stage.books(number);
      expect({ our_bank, postage_payable }).toEqual({
        our_bank: once.our_bank,
        postage_payable: once.postage_payable,
      });
    });

    it("both of them, when two boxes went: the order follows one, and nothing comes back for the other", async () => {
      const { number, browser } = await order("roasted");
      const jamie = await stage.team("jamie");
      await print(number);
      await stage.settle();
      const { our_bank: price = 0 } = await stage.books(number);
      await jamie.call(cancelLabel, { params: { shop, number } });
      await print(number);
      await stage.settle();
      const [first, second] = labels();
      await stage.given.box({ number, what: "scanned" });
      expect((await stage.books(number)).our_bank).toBe(price);

      // Nobody tells us of the first one, so it is us who ask, a day later.
      await stage.given.box({ number, what: "scanned", calledOff: true, silently: true });
      expect((await stage.books(number)).our_bank).toBe(price);
      await stage.given.clock({ days: 2 });
      expect([first?.cancelled, second?.cancelled]).toEqual([false, false]);
      expect(await page(browser, number)).toMatchObject({
        state: { is: "on_its_way" },
        box: { tracking: second?.trackingNumber },
      });
      expect((await stage.books(number)).our_bank).toBe(2 * price);
      const { history } = await jamie.call(getShopOrder, { params: { shop, number } });
      expect(history.filter((h) => h.what === "second_box")).toHaveLength(1);

      // Each further scan of it says nothing new.
      await stage.given.box({ number, what: "delivered", calledOff: true });
      await stage.given.box({ number, what: "delivered" });
      expect(await page(browser, number)).toMatchObject({ state: { is: "with_them" } });
      expect((await stage.books(number)).our_bank).toBe(2 * price);
    });
  });

  it("a label that nobody has used goes back after three weeks, once its order is over", async () => {
    const [over, open] = [await order("roasted"), await order("roasted")];
    const jamie = await stage.team("jamie");
    const mike = await stage.us();
    for (const { number } of [over, open])
      await jamie.call(printLabels, { params, body: { boxes: [{ number }] } });
    await stage.settle();
    const why = "shop_mistake" as const;
    const about = { params: { number: over.number }, body: { why } };
    const { amountCents } = await mike.call(lookAtHandRefund, about);
    await mike.call(refundByHand, { ...about, body: { why, amountCents } });
    await stage.given.box({ number: open.number, what: "scanned" });
    // The box may lie in a mailbox, and only the shop would know.
    await stage.given.clock({ days: 20 });
    expect(labels().map((l) => l.cancelled)).toEqual([false, false]);
    await stage.given.clock({ days: 2 });
    expect(labels().map((l) => l.cancelled)).toEqual([true, false]);
    // The shop had carried the label with the refund, so the shop has it back.
    expect(await stage.books(over.number)).toEqual({});
  });

  describe("that the mail has measured", () => {
    const shipped = () => order("shipped");
    const books = async (number: string) => {
      const { our_bank, postage_difference = 0 } = await stage.books(number);
      return { our_bank, postage_difference };
    };
    const letters = async () =>
      (await stage.given.mails({ to: "ana@bluedoorroasters.example" })).filter(
        (m) => m.template === "boxes_measured",
      );

    it("costs us the difference, once, and a complaint that was right gives it back", async () => {
      const { number } = await shipped();
      const before = await stage.books(number);
      await stage.given.measured({ number, more: 160, grams: 600 });
      await stage.given.measured({ number, more: 160, grams: 600 });
      expect(await books(number)).toEqual({
        our_bank: (before.our_bank ?? 0) - 160,
        postage_difference: (before.postage_difference ?? 0) + 160,
      });
      // What the shop gets does not change.
      expect((await stage.books(number)).roastery_payable).toBe(before.roastery_payable);
      await stage.given.measured({ number, more: 0, grams: 600 });
      expect(await stage.books(number)).toEqual(before);
      expect(await letters()).toEqual([]);
    });

    it("the third time in a month the shop hears of it, and not again in that month", async () => {
      const orders = [await shipped(), await shipped(), await shipped(), await shipped()];
      const size = { length: 12, width: 10, height: 6 };
      await stage.given.clock({ to: "2027-04-22T15:00:00Z" });
      for (const [n, { number }] of orders.entries()) {
        await stage.given.measured(n === 0 ? { number, more: 160, grams: 600 } : { number, more: 90, size });
        expect(await letters()).toHaveLength(n < 2 ? 0 : 1);
      }
      const [letter] = await letters();
      expect(letter?.subject).toBe("USPS measured 3 boxes of yours");
      expect(letter?.text).toContain("Label: 14 oz, 10 × 7 × 3 in. USPS: 22 oz");
      expect(letter?.text).toContain("USPS: 12 × 10 × 6 in");
      expect(letter?.text).toContain("USPS took $3.40 more for them in the last 30 days, and we paid it.");
    });
  });

  describe("on its way", () => {
    it("is late when its day is after the last one we promised, and we say each new day once", async () => {
      const { number, email, browser } = await order("shipped");
      const { arrives } = await page(browser, number);
      expect(arrives?.until).toBe("2027-04-24");
      await stage.given.box({ number, what: "moving", expectedOn: "2027-04-24" });
      expect(await page(browser, number)).toMatchObject({ state: { is: "on_its_way" } });
      expect(await count(email, "box_late")).toBe(0);
      for (const at of ["15:00", "15:10", "19:00"]) {
        await stage.given.clock({ to: `2027-04-22T${at}:00Z` });
        await stage.given.box({ number, what: "late", expectedOn: "2027-04-26" });
      }
      // A scan that names no day changes nothing about it.
      await stage.given.clock({ minutes: 10 });
      await stage.given.box({ number, what: "moving" });
      expect(await page(browser, number)).toMatchObject({
        state: { is: "late_in_the_mail", now: "2027-04-26" },
      });
      expect(await count(email, "box_late")).toBe(1);
      await stage.given.clock({ to: "2027-04-23T15:00:00Z" });
      await stage.given.box({ number, what: "late", expectedOn: "2027-04-27" });
      expect(await count(email, "box_late")).toBe(2);
    });

    it("that goes back is asked about once, whatever is scanned on the way, and is at the shop when it is “delivered”", async () => {
      const { number, email, browser } = await order("shipped");
      await stage.given.box({ number, what: "returning", note: "Insufficient Address" });
      await browser.call(addressWasRight, { params: { number } });
      await browser.call(answerChoice, { params: { number }, body: { option: "pick_up" } });
      for (const what of ["returning", "moving", "returning"] as const) {
        await stage.given.clock({ minutes: 200 });
        await stage.given.box({ number, what, note: "Arrived at USPS Regional Facility" });
      }
      expect(await page(browser, number)).toMatchObject({
        state: { is: "goes_back", wants: "pick_up" },
        choice: null,
      });
      expect(await count(email, "box_back")).toBe(1);
      await stage.given.clock({ days: 1 });
      await stage.given.box({ number, what: "returned", note: "Delivered, To Original Sender" });
      expect(await page(browser, number)).toMatchObject({
        state: { is: "came_back", wants: "pick_up" },
        get: "pickup",
      });
      expect(await count(email, "delivered")).toBe(0);
      // What is said about this label from now on is old.
      await stage.given.clock({ minutes: 30 });
      await stage.given.box({ number, what: "delivered" });
      await stage.given.box({ number, what: "moving" });
      expect(await page(browser, number)).toMatchObject({
        state: { is: "came_back", wants: "pick_up" },
        get: "pickup",
      });
    });

    it("is back, and the mail had never said so: they are asked, and the order does not wait for ever", async () => {
      const { number, email, browser } = await order("shipped");
      await stage.given.box({ number, what: "returned", note: "Delivered, To Original Sender" });
      expect(await page(browser, number)).toMatchObject({
        state: { is: "asks", about: "returned", meanwhile: { is: "came_back", wants: null } },
        choice: { kind: "returned", options: ["ship", "pick_up", "refund"], withoutAnswer: "pick_up" },
      });
      const [letter] = await stage.given.mails({ to: email });
      expect(letter?.template).toBe("box_back");
      expect(letter?.text).toContain("Your box is back at Blue Door.");
    });

    it("gets lost on its way back: after two weeks they choose again, and postage for a second way goes back", async () => {
      const { number, email, browser } = await order("shipped");
      await stage.given.box({ number, what: "returning", note: "Insufficient Address" });
      const { money } = await page(browser, number);
      const postage = await paysAgain(browser, number);
      await stage.given.clock({ days: 13 });
      expect(await page(browser, number)).toMatchObject({
        state: { is: "goes_back", wants: "ship" },
        choice: null,
      });
      await stage.given.clock({ days: 2 });
      expect(await page(browser, number)).toMatchObject({
        choice: { kind: "late", options: ["refund", "new_bag", "wait"] },
        refunds: [{ amountCents: postage }],
      });
      const letter = (await stage.given.mails({ to: email })).find((m) => m.template === "box_late");
      expect(letter?.text).toContain("USPS was bringing your box back to Blue Door, and it is not there.");
      await browser.call(answerChoice, { params: { number }, body: { option: "refund" } });
      const { refunds } = await page(browser, number);
      expect(refunds.reduce((n, r) => n + r.amountCents, 0)).toBe(money.totalCents + postage);
      // No label had used the second postage, so it waits nowhere anymore.
      expect((await stage.books(number)).postage_payable).toBeUndefined();
    });

    it.each(["late", "returned"] as const)(
      "%s on its second way: they are asked about that one, whatever they had wished for the first",
      async (what) => {
        const { number, browser } = await order("shipped");
        await stage.given.box({ number, what: "returning", note: "Insufficient Address" });
        await paysAgain(browser, number);
        await stage.given.clock({ days: 2 });
        await stage.given.box({ number, what: "returned", note: "Delivered, To Original Sender" });
        await (await stage.team("jamie")).call(printLabels, { params, body: { boxes: [{ number }] } });
        await stage.given.clock({ minutes: 200 });
        await stage.given.box({ number, what: "scanned", note: "Left Chicago" });
        if (what === "late") await stage.given.clock({ days: 7 });
        else await stage.given.box({ number, what, note: "Delivered, To Original Sender" });
        // A label has used the postage of the second way, so it does not go back.
        expect(await page(browser, number)).toMatchObject({ choice: { kind: what }, refunds: [] });
      },
    );

    it("was brought all the same: the last scan was where the customer lives, and a second way goes back", async () => {
      const { number, email, browser } = await order("shipped");
      const { shipTo } = await page(browser, number);
      await stage.world.db
        .updateTable("listing")
        .set({ postal_code: "60622" })
        .where("name", "=", "Blue Door Roasters")
        .execute();
      await stage.given.box({ number, what: "returning", note: "Return to Sender" });
      const postage = await paysAgain(browser, number);
      await stage.given.clock({ days: 1 });
      await stage.given.box({ number, what: "delivered", postalCode: shipTo?.postalCode ?? "" });
      expect(await page(browser, number)).toMatchObject({
        state: { is: "with_them" },
        choice: null,
        refunds: [{ amountCents: postage }],
      });
      expect(await count(email, "delivered")).toBe(1);
    });
  });

  describe("whose news did not reach us", () => {
    it("is asked about after a silent day, once a day", async () => {
      const { number, email, browser } = await order("shipped");
      await stage.given.box({ number, what: "delivered", note: "Left at the front door", silently: true });
      await stage.given.clock({ minutes: 23 * 60 });
      expect(await page(browser, number)).toMatchObject({ state: { is: "on_its_way" } });
      await stage.given.clock({ minutes: 121 });
      expect(await page(browser, number)).toMatchObject({ state: { is: "with_them" } });
      // The letter waits for the morning.
      await stage.given.clock({ minutes: 14 * 60 });
      expect(await count(email, "delivered")).toBe(1);
    });

    it("counts as late only if the mail can be asked at all", async () => {
      const { number, browser } = await order("shipped");
      stage.outside.labels.silent = true;
      for (let day = 0; day < 6; day++) await stage.given.clock({ days: 1 });
      expect(await page(browser, number)).toMatchObject({ state: { is: "late_in_the_mail" }, choice: null });
      saidSo();
      stage.outside.labels.silent = false;
      await stage.given.clock({ minutes: 61 });
      expect(await page(browser, number)).toMatchObject({ choice: { kind: "late" } });
    });
  });
});
