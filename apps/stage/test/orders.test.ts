import {
  addressWasRight,
  answerChoice,
  cancelOrder,
  changeOrder,
  getOrder,
  getPayment,
  listOrders,
  lookAtHandRefund,
  payPostage,
  refundByHand,
  sendToFriend,
  undoHandOver,
} from "@eightblocks/contracts";
import { sql } from "kysely";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { adminUrl, type Browser, type StageForTest, startStage } from "./harness";

// An order from paid to in their hands (docs/FLOWS.md, part 1), over HTTP and on a real database. Every test has a
// world of its own, so it can let days go by. Today is Thursday, April 15, 2027, 9:12 am, as in the designs.

const GUJI = "blue-door/ethiopia-guji-hambela";
const RWANDA = "blue-door/rwanda-nyamasheke";
const PINK = "cedar-and-sons/colombia-pink-bourbon";
const MARCALA = "blue-door/honduras-marcala";
const PALMER = {
  recipient: "Dana Kim",
  street: "2718 W Palmer St",
  unit: "Apt 2",
  city: "Chicago",
  region: "IL",
  postalCode: "60647",
};
const CARD = "card_4242424242424242";

describe.skipIf(!adminUrl)("an order", () => {
  let stage: StageForTest;
  beforeEach(async () => {
    stage = await startStage();
  });
  afterEach(async () => {
    expect(stage.problems).toEqual([]);
    await stage.close();
  });
  const page = (browser: Browser, number: string) => browser.call(getOrder, { params: { number } });

  it("waits for its roast, and can be changed until the order-by time", async () => {
    const { email, browser } = await stage.customer();
    const { number } = await stage.given.order({ email, lines: [{ coffee: GUJI }] });
    const order = await page(browser, number);
    expect(order).toMatchObject({
      status: "placed",
      get: "pickup",
      roastOn: "2027-04-20",
      changeUntil: "2027-04-19T23:00:00.000Z",
      late: "on_time",
      pickup: { name: "Dana Kim" },
      money: { coffeeCents: 2200, discountCents: 300, taxCents: 33, totalCents: 1933 },
      shipInstead: { cents: 550 },
    });
    expect(order.allowed.sort()).toEqual(["cancel", "change", "ship_instead"]);
    expect(order.items[0]).toMatchObject({ best: { from: "2027-04-27", until: "2027-05-18" } });

    await browser.call(changeOrder, {
      params: { number },
      body: { grinds: { [order.items[0]?.id ?? ""]: "drip" }, name: "Min Kim" },
    });
    expect(await page(browser, number)).toMatchObject({
      items: [{ grind: "drip" }],
      pickup: { name: "Min Kim" },
    });
    expect(await stage.mailsTo(email)).toContain("order_changed");

    await stage.given.clock({ to: "2027-04-19T23:01:00Z" });
    const late = await browser.ask(changeOrder, { params: { number }, body: { name: "Leo" } });
    expect(late).toMatchObject({ status: 409, code: "too_late" });
    expect(late.details.allowedActions).toEqual(["ship_instead"]);
    // The shop hears what to roast.
    expect(await stage.mailsTo("ana@bluedoorroasters.example")).toContain("before_roast");
  });

  it("cancelled in time gives all the money back, and leaves nothing in the books", async () => {
    const { email, browser } = await stage.customer();
    const { number } = await stage.given.order({ email, lines: [{ coffee: GUJI }] });
    expect(await browser.call(cancelOrder, { params: { number } })).toEqual({ refundCents: 1933 });
    await stage.settle();
    expect(await page(browser, number)).toMatchObject({
      status: "cancelled",
      allowed: [],
      refunds: [{ amountCents: 1933, status: "arrived", reason: "cancelled", statementBy: "2027-04-25" }],
    });
    expect(await stage.books(number)).toEqual({});
    expect(await stage.mailsTo(email)).toContain("order_cancelled");
    // The $3.00 can be used again, because it was never a first order.
    const again = await stage.given.order({ email, lines: [{ coffee: GUJI }] });
    expect(await page(browser, again.number)).toMatchObject({ money: { discountCents: 300 } });
  });

  it("cancelled, and others of the same payment still come: the page and the letter name those", async () => {
    const { email, browser } = await stage.customer();
    const both = await stage.given.order({
      email,
      lines: [{ coffee: GUJI }, { coffee: PINK }],
      ship: ["cedar-and-sons"],
    });
    const { now } = await browser.call(listOrders, { query: {} });
    const pink = now.find((o) => o.shop.slug === "cedar-and-sons")?.number ?? "";
    expect(await page(browser, both.number)).toMatchObject({
      payment: { withShops: ["Cedar & Sons Coffee"], stillCome: ["Cedar & Sons Coffee"] },
    });
    await browser.call(cancelOrder, { params: { number: both.number } });
    await stage.settle();
    const letter = (await stage.given.mails({ to: email })).find((m) => m.template === "order_cancelled");
    expect(letter?.text).toContain("Your Cedar & Sons order is not affected.");
    // The first one is cancelled already, so nobody waits for it.
    expect(await page(browser, pink)).toMatchObject({
      payment: { withShops: ["Blue Door Roasters"], stillCome: [] },
    });
  });

  it("is nobody else's business", async () => {
    const { email } = await stage.customer();
    const { number } = await stage.given.order({ email, lines: [{ coffee: GUJI }] });
    const other = await stage.customer("Somebody Else");
    expect((await other.browser.ask(getOrder, { params: { number } })).status).toBe(404);
    expect((await other.browser.ask(cancelOrder, { params: { number } })).status).toBe(404);
    expect((await stage.browser().ask(getOrder, { params: { number } })).code).toBe("sign_in");
  });

  it("is roasted, stands ready, and is picked up", async () => {
    const { email, browser } = await stage.customer();
    const { number } = await stage.given.order({ email, lines: [{ coffee: GUJI }] });
    await stage.given.until({ number, status: "roasted" });
    expect(await page(browser, number)).toMatchObject({ status: "roasted", roastedOn: "2027-04-20" });
    await stage.given.until({ number, status: "ready" });
    expect(await page(browser, number)).toMatchObject({ status: "ready", holdUntil: "2027-04-28" });
    await stage.given.handOver({ number });
    expect(await page(browser, number)).toMatchObject({ status: "fulfilled" });
    expect(await stage.mailsTo(email)).toEqual(["receipt", "just_roasted", "ready", "picked_up"]);
    const { now, earlier } = await browser.call(listOrders, { query: {} });
    expect(now).toEqual([]);
    expect(earlier[0]).toMatchObject({ number, status: "fulfilled" });
  });

  it("stands in a list that goes back page by page, and none is missing or twice when one of them moves again", async () => {
    const { email, browser } = await stage.customer();
    const buy = async () => (await stage.given.order({ email, lines: [{ coffee: GUJI }] })).number;
    const oldest = [await buy(), await buy()];
    const picked = await buy();
    const later: string[] = [];
    for (let n = 0; n < 9; n++) later.push(await buy());
    for (const number of [...oldest, ...later]) await browser.call(cancelOrder, { params: { number } });
    await stage.given.until({ number: picked, status: "ready" });
    await stage.given.handOver({ number: picked });
    const list = async (before?: string) => {
      const page = await browser.call(listOrders, { query: before ? { before } : {} });
      return { numbers: page.earlier.map((o) => o.number), next: page.next };
    };
    // Ten on a page, the newest first, and it ends with the one that was picked up.
    expect(await list()).toEqual({ numbers: [...later.reverse(), picked], next: picked });
    const second = { numbers: [...oldest].reverse(), next: null };
    expect(await list(picked)).toEqual(second);
    // They tapped the wrong name at the counter and took it back: it waits again.
    const { person } = await stage.given.signedIn({ email: "ana@bluedoorroasters.example" });
    const ana = await stage.browser().signIn(person);
    await ana.call(undoHandOver, { params: { shop: "blue-door", number: picked } });
    expect((await browser.call(listOrders, { query: {} })).now.map((o) => o.number)).toEqual([picked]);
    expect(await list(picked)).toEqual(second);
  });

  it("goes in a box: label, scan, delivery", async () => {
    const { email, browser } = await stage.customer();
    const { number } = await stage.given.order({
      email,
      lines: [{ coffee: PINK, quantity: 2, grind: "drip" }],
      ship: ["cedar-and-sons"],
    });
    expect(await page(browser, number)).toMatchObject({
      get: "shipping",
      arrives: { from: "2027-04-19", until: "2027-04-20" },
      money: { shippingCents: 550, totalCents: 4513 },
    });
    await stage.given.until({ number, status: "label" });
    // The box has a label, and the postage the customer had paid is spent.
    expect((await stage.books(number)).postage_payable).toBeUndefined();
    await stage.given.until({ number, status: "delivered" });
    const order = await page(browser, number);
    expect(order).toMatchObject({
      status: "fulfilled",
      box: { status: "delivered", news: "Left at the front door" },
    });
    expect(await stage.mailsTo(email)).toEqual(["receipt", "just_roasted", "shipped", "delivered"]);
  });

  it("the money goes back while the box is in a mailbox: the mail is heard, and the order stays over", async () => {
    const { email, browser } = await stage.customer();
    const { number } = await stage.given.order({
      email,
      lines: [{ coffee: PINK }],
      ship: ["cedar-and-sons"],
    });
    await stage.given.until({ number, status: "label" });
    const mike = await stage.us();
    const why = "shop_mistake" as const;
    const { amountCents } = await mike.call(lookAtHandRefund, { params: { number }, body: { why } });
    await mike.call(refundByHand, { params: { number }, body: { why, amountCents } });
    await stage.given.clock({ minutes: 60 });
    // The news about its way comes after the last one.
    for (const what of ["scanned", "delivered", "moving"] as const) await stage.given.box({ number, what });
    expect(await page(browser, number)).toMatchObject({ status: "refunded", box: { status: "delivered" } });
    expect(await stage.mailsTo(email)).not.toContain("shipped");
    const { history } = await mike.call(getPayment, { params: { number } });
    const steps = history.map((h) => h.what);
    expect(steps.slice(steps.indexOf("refund"))).toEqual(expect.arrayContaining(["shipped", "delivered"]));
    expect(steps.filter((s) => s === "shipped")).toHaveLength(1);
  });

  it("goes in the mail after all, for the postage", async () => {
    const { email, browser } = await stage.customer();
    const { number } = await stage.given.order({ email, lines: [{ coffee: GUJI }] });
    const higher = await browser.ask(payPostage, {
      params: { number },
      body: { address: PALMER, cardToken: CARD, totalCents: 100 },
    });
    expect(higher.code).toBe("total_changed");
    const paid = await browser.call(payPostage, {
      params: { number },
      body: { address: PALMER, cardToken: CARD, totalCents: 550 },
    });
    expect(paid.status).toBe("paid");
    await stage.settle();
    expect(await page(browser, number)).toMatchObject({
      get: "shipping",
      status: "placed",
      shipTo: { unit: "Apt 2" },
      shipInstead: null,
      arrives: { from: "2027-04-23", until: "2027-04-24" },
    });
    // Both payments come back when it is cancelled.
    expect(await browser.call(cancelOrder, { params: { number } })).toEqual({ refundCents: 1933 + 550 });
    await stage.settle();
    expect(await stage.books(number)).toEqual({});
  });

  it("a bank that takes its time with the postage gets no second question, and the box waits for its answer", async () => {
    const { email, browser } = await stage.customer();
    const { number } = await stage.given.order({ email, lines: [{ coffee: GUJI }] });
    const mailIt = (cardToken: string) =>
      browser.ask(payPostage, { params: { number }, body: { address: PALMER, cardToken, totalCents: 550 } });
    expect((await mailIt("card_4000000000000077")).body).toMatchObject({ status: "working" });
    // Somebody who waits presses once more, with another card.
    expect((await mailIt(CARD)).body).toMatchObject({ status: "working" });
    await stage.given.clock({ minutes: 45 });
    const payments = (
      await sql<{ id: string; status: string }>`
        select stripe_payment_intent_id as id, status from postage_payment`.execute(stage.world.db)
    ).rows;
    expect(payments).toMatchObject([{ status: "open" }]);
    expect(await page(browser, number)).toMatchObject({ get: "pickup" });
    stage.outside.payments.finish(payments[0]?.id ?? "", "paid");
    await stage.settle();
    expect(await page(browser, number)).toMatchObject({ get: "shipping" });
  });

  it("mailed after all, picked up after all, and mailed once more: each postage is paid, and what was for nothing goes back", async () => {
    const { email, browser } = await stage.customer();
    const { number } = await stage.given.order({ email, lines: [{ coffee: GUJI }] });
    const mailIt = (cardToken = CARD) =>
      browser.ask(payPostage, { params: { number }, body: { address: PALMER, cardToken, totalCents: 550 } });
    expect((await mailIt()).body).toMatchObject({ status: "paid" });
    await stage.given.clock({ minutes: 5 });
    await browser.call(changeOrder, { params: { number }, body: { get: "pickup" } });
    await stage.settle();
    expect(await page(browser, number)).toMatchObject({
      get: "pickup",
      refunds: [{ amountCents: 550, reason: "became_pickup" }],
    });
    const [mail] = await stage.given.mails({ to: email });
    expect(mail?.text).toContain("$5.50 goes back to your card");

    // The bank asks something. They close its window and take another card, so the first payment has to end.
    await stage.given.clock({ minutes: 5 });
    const asked = await mailIt("card_4000002500003155");
    expect(asked.body).toMatchObject({ status: "bank_asks" });
    expect((await mailIt()).body).toMatchObject({ status: "paid" });
    await stage.settle();
    expect(await page(browser, number)).toMatchObject({ get: "shipping", status: "placed" });
    expect(await browser.call(cancelOrder, { params: { number } })).toEqual({ refundCents: 1933 + 550 });
    await stage.settle();
    expect(await stage.books(number)).toEqual({});
  });

  it("two windows pay the postage at the same moment, and it is paid once", async () => {
    const { email, browser } = await stage.customer();
    const { number } = await stage.given.order({ email, lines: [{ coffee: GUJI }] });
    const windows = Array.from({ length: 4 }, (_, n) =>
      browser.ask(
        payPostage,
        { params: { number }, body: { address: PALMER, cardToken: CARD, totalCents: 550 } },
        `window-${n}-of-${number}`,
      ),
    );
    const answers = await Promise.all(windows);
    expect(answers.filter((a) => a.status >= 500)).toEqual([]);
    await stage.settle();
    const order = await page(browser, number);
    expect(order).toMatchObject({ get: "shipping", status: "placed" });
    // Whatever went through too often is on its way back, and one postage stays for the label.
    expect((await stage.books(number)).postage_payable).toBe(-550);
    await browser.call(cancelOrder, { params: { number } });
    await stage.settle();
    expect(await stage.books(number)).toEqual({});
  });

  it("a box becomes a pickup, and only the postage goes back", async () => {
    const { email, browser } = await stage.customer();
    const { number } = await stage.given.order({
      email,
      lines: [{ coffee: PINK }],
      ship: ["cedar-and-sons"],
    });
    await browser.call(changeOrder, { params: { number }, body: { get: "pickup" } });
    await stage.settle();
    expect(await page(browser, number)).toMatchObject({
      get: "pickup",
      status: "placed",
      refunds: [{ amountCents: 550, reason: "became_pickup" }],
    });
  });

  it("a friend picks it up, and learns nothing about the money", async () => {
    const { email, browser } = await stage.customer();
    const { number } = await stage.given.order({ email, lines: [{ coffee: GUJI }] });
    await browser.call(sendToFriend, { params: { number }, body: { email: "min@example.com" } });
    const [mail] = await stage.given.mails({ to: "min@example.com" });
    expect(mail?.subject).toBe("Dana asked you to pick up some coffee");
    expect(mail?.text).not.toMatch(/\$/);
  });

  it("a bag from the shelf can be cancelled until the shop has set it aside", async () => {
    const { email, browser } = await stage.customer();
    const { number } = await stage.given.order({ email, lines: [{ coffee: MARCALA }] });
    expect(await page(browser, number)).toMatchObject({
      status: "placed",
      changeUntil: null,
      roastOn: null,
      roastedOn: "2027-04-13",
    });
    await stage.given.until({ number, status: "ready" });
    const order = await page(browser, number);
    expect(order).toMatchObject({ status: "ready", holdUntil: "2027-04-22" });
    expect(order.allowed).not.toContain("cancel");
    const late = await browser.ask(cancelOrder, { params: { number } });
    expect(late).toMatchObject({ status: 409, code: "too_late" });
    expect(late.details.allowedActions).toEqual(expect.arrayContaining(["ship_instead"]));
  });

  it("nobody comes: the shop is paid, and the bag waits one more week", async () => {
    const { email, browser } = await stage.customer();
    const { number } = await stage.given.order({ email, lines: [{ coffee: GUJI }] });
    await stage.given.until({ number, status: "ready" });
    await stage.given.clock({ to: "2027-04-26T13:20:00Z" });
    expect(await stage.mailsTo(email)).toContain("still_waiting");
    await stage.given.clock({ to: "2027-04-28T13:20:00Z" });
    expect(await stage.mailsTo(email)).toContain("last_day");
    expect(await page(browser, number)).toMatchObject({ status: "ready" });
    await stage.given.clock({ to: "2027-04-28T20:15:00Z" });
    expect(await page(browser, number)).toMatchObject({
      status: "expired",
      keptUntil: "2027-05-05",
      allowed: ["say_got_it", "ship_instead"],
    });
    const [mail] = await stage.given.mails({ to: "ana@bluedoorroasters.example" });
    expect(mail?.text).toContain("$16.74 comes with the payout on Fri, May 7");
    // They come after all, a few days later. The money of the shop is released only once.
    await stage.given.clock({ days: 3 });
    await stage.given.handOver({ number });
    expect(await page(browser, number)).toMatchObject({ status: "fulfilled" });
  });

  it("the roast moves: silence is a yes once, and the second time the money goes back", async () => {
    const { email, browser } = await stage.customer();
    const { number } = await stage.given.order({ email, lines: [{ coffee: GUJI }] });
    await stage.given.moveRoast({ shop: "blue-door", on: "2027-04-20", to: "2027-04-21" });
    expect(await page(browser, number)).toMatchObject({
      roastOn: "2027-04-21",
      choice: {
        kind: "moved",
        withoutAnswer: "new_day",
        shopSays: "Their roaster is being repaired.",
        wasOn: "2027-04-20",
        refundCents: 1933,
      },
    });
    await stage.given.clock({ to: "2027-04-20T23:30:00Z" });
    expect(await page(browser, number)).toMatchObject({ status: "scheduled", choice: null });
    await stage.given.moveRoast({ shop: "blue-door", on: "2027-04-21", to: "2027-04-24", reason: "illness" });
    expect(await page(browser, number)).toMatchObject({ choice: { kind: "moved", withoutAnswer: "refund" } });
    await stage.given.clock({ to: "2027-04-22T23:30:00Z" });
    expect(await page(browser, number)).toMatchObject({
      status: "refunded",
      refunds: [{ amountCents: 1933, reason: "moved" }],
    });
    expect(await stage.books(number)).toEqual({});
  });

  it("the shop cannot make it: a similar coffee costs more, and we pay the difference", async () => {
    const { email, browser } = await stage.customer();
    const { number } = await stage.given.order({ email, lines: [{ coffee: GUJI }] });
    await stage.given.cannotMake({ number });
    expect(await page(browser, number)).toMatchObject({
      choice: {
        kind: "cannot_make",
        options: ["next_roast", "swap", "refund"],
        withoutAnswer: "refund",
        shopSays: "The green coffee did not arrive in time.",
        roastOn: "2027-04-27",
        swap: { name: "Rwanda Nyamasheke", differenceCents: 100 },
      },
    });
    await browser.call(answerChoice, { params: { number }, body: { option: "swap" } });
    expect(await page(browser, number)).toMatchObject({
      status: "placed",
      roastOn: "2027-04-27",
      items: [{ name: "Rwanda Nyamasheke" }],
      money: { coffeeCents: 2300, discountCents: 400, totalCents: 1933 },
      choice: null,
    });
  });

  it("a cheaper coffee, then a dearer one, then no coffee: all that was paid comes back, to the cent", async () => {
    const { email, browser } = await stage.customer();
    // Another coffee of the shop costs less than theirs at first, and then more.
    const priceOfRwanda = (cents: number) =>
      stage.world.db
        .updateTable("product_variant")
        .set({ price_cents: cents })
        .where("size_label", "=", "12 oz")
        .where("product_id", "in", (e) =>
          e.selectFrom("product").select("id").where("slug", "=", "rwanda-nyamasheke"),
        )
        .execute();
    await priceOfRwanda(1900);
    const { number } = await stage.given.order({ email, lines: [{ coffee: GUJI }, { coffee: RWANDA }] });
    const params = { number };
    const { money } = await page(browser, number);
    for (const cents of [1700, 2900]) {
      await priceOfRwanda(cents);
      await stage.given.cannotMake({ number });
      const { choice } = await page(browser, number);
      if (choice?.options.includes("swap"))
        await browser.call(answerChoice, { params, body: { option: "swap" } });
    }
    const seen = await page(browser, number);
    if (seen.choice) await browser.call(answerChoice, { params, body: { option: "refund" } });
    else await browser.call(cancelOrder, { params });
    await stage.settle();
    const { refunds } = await page(browser, number);
    expect(refunds.reduce((sum, r) => sum + r.amountCents, 0)).toBe(money.totalCents);
    expect(await stage.books(number)).toEqual({});
  });

  it("the shop cannot make one of two coffees: the rest goes on", async () => {
    const { email, browser } = await stage.customer();
    const { number } = await stage.given.order({ email, lines: [{ coffee: GUJI }, { coffee: RWANDA }] });
    const order = await page(browser, number);
    const guji = order.items.find((i) => i.name.includes("Guji"));
    const shop = await stage.world.db
      .selectFrom("roastery_member as m")
      .innerJoin("roastery as r", "r.id", "m.roastery_id")
      .select(["m.user_id", "r.id"])
      .where("r.slug", "=", "blue-door")
      .where("m.role", "=", "owner")
      .executeTakeFirstOrThrow();
    await stage.app.cannotMake({ userId: shop.user_id, shopId: shop.id }, number, {
      itemIds: [guji?.id ?? ""],
      reason: "bad_batch",
      note: null,
    });
    await browser.call(answerChoice, { params: { number }, body: { option: "refund" } });
    await stage.settle();
    const after = await page(browser, number);
    expect(after.status).toBe("placed");
    // $22.00 of $45.00: with its share of the $3.00 and of the tax.
    expect(after.refunds).toMatchObject([{ amountCents: 2086, reason: "cannot_make" }]);
  });

  it("a letter that comes in the morning does not say that yesterday is today", async () => {
    const { email } = await stage.customer();
    await stage.given.order({ email, lines: [{ coffee: GUJI }] });
    await stage.given.clock({ to: "2027-04-20T21:00:00Z" });
    // Nobody was there at six in the evening, neither they nor our clock.
    await stage.given.clock({ to: "2027-04-21T12:10:00Z" });
    const [ask] = await stage.given.mails({ to: "ana@bluedoorroasters.example" });
    expect(ask?.subject).toBe("Did you roast on Tuesday? 1 customer waits for the word");
    expect(ask?.text).toContain("1 bag in 1 order was planned for Tue, Apr 20, and nobody has pressed");
    expect(ask?.text).toContain("On another day");
    expect(ask?.text).not.toContain("today, Tue");
  });

  it("a shop that roasts once a week: on its roast day a new order is for the one a week later", async () => {
    // Cedar & Sons, on Fridays. It is Friday, April 16.
    await stage.given.clock({ to: "2027-04-16T15:00:00Z" });
    const { email } = await stage.customer();
    await stage.given.order({ email, lines: [{ coffee: "cedar-and-sons/colombia-pink-bourbon" }] });
    const [told] = await stage.given.mails({ to: "theo@cedarandsons.example" });
    expect(told?.subject).toBe("New order for the roast on Fri, Apr 23");
    // And moved by a week, it does not roast "Friday instead" of Friday.
    await stage.given.moveRoast({ shop: "cedar-and-sons", on: "2027-04-23", to: "2027-04-30" });
    const [moved] = (await stage.given.mails({ to: email })).filter((m) => m.template === "roast_moved");
    expect(moved?.subject).toBe("Your coffee roasts Fri, Apr 30 instead");
    expect(moved?.text).toContain("If we hear nothing, Fri, Apr 30 it is.");
  });

  it("the shop forgets to press: we ask it twice, then the customer chooses", async () => {
    const { email, browser } = await stage.customer();
    const { number } = await stage.given.order({ email, lines: [{ coffee: GUJI }] });
    const ana = "ana@bluedoorroasters.example";
    await stage.given.clock({ to: "2027-04-20T23:05:00Z" });
    expect((await stage.given.mails({ to: ana }))[0]?.subject).toBe(
      "Did you roast today? 1 customer waits for the word",
    );
    await stage.given.clock({ to: "2027-04-21T15:05:00Z" });
    expect((await stage.given.mails({ to: ana }))[0]?.subject).toMatch(/^Is it ready\?/);
    expect(await page(browser, number)).toMatchObject({ late: "late", choice: null });
    await stage.given.clock({ to: "2027-04-22T15:05:00Z" });
    expect(await page(browser, number)).toMatchObject({
      late: "customer_chooses",
      choice: { kind: "not_ready", options: ["wait", "refund"], withoutAnswer: "wait" },
    });
    expect(await stage.mailsTo(email)).toContain("not_ready");
    await browser.call(answerChoice, { params: { number }, body: { option: "refund" } });
    await stage.settle();
    // The shop gets nothing for that order.
    expect(await stage.books(number)).toEqual({});
  });

  it("the box comes back: a wrong address costs new postage, a mistake of the mail does not", async () => {
    const { email, browser } = await stage.customer();
    const { number } = await stage.given.order({
      email,
      lines: [{ coffee: PINK }],
      ship: ["cedar-and-sons"],
    });
    await stage.given.until({ number, status: "shipped" });
    await stage.given.clock({ days: 3 });
    await stage.given.box({ number, what: "returning", note: "The address is not complete" });
    expect(await page(browser, number)).toMatchObject({
      status: "shipped",
      choice: { kind: "returned", options: ["ship", "pick_up"], fault: "address", withoutAnswer: "pick_up" },
    });
    expect(await stage.mailsTo(email)).toContain("box_back");
    const free = await browser.ask(answerChoice, { params: { number }, body: { option: "ship" } });
    expect(free.code).toBe("invalid_request");
    // They say the address was right, and the mail knows it.
    expect(await browser.call(addressWasRight, { params: { number } })).toEqual({ right: true });
    await stage.given.clock({ days: 1 });
    await stage.given.box({ number, what: "returned" });
    expect(await page(browser, number)).toMatchObject({
      status: "roasted",
      choice: { options: ["ship", "pick_up", "refund"], fault: "carrier" },
    });
    await browser.call(answerChoice, { params: { number }, body: { option: "ship" } });
    expect(await page(browser, number)).toMatchObject({ status: "roasted", choice: null, get: "shipping" });
    await stage.given.until({ number, status: "shipped" });
    expect(await page(browser, number)).toMatchObject({ status: "shipped" });
  });

  describe("a box that comes back to a shop without a counter", () => {
    const back = async (note: string) => {
      const { email, browser } = await stage.customer();
      const { number } = await stage.given.order({ email, lines: [{ coffee: GUJI }], ship: ["blue-door"] });
      await stage.given.until({ number, status: "shipped" });
      const { money } = await page(browser, number);
      await stage.given.box({ number, what: "returning", note });
      return { number, email, browser, money };
    };
    const letter = async (email: string, template: string) =>
      (await stage.given.mails({ to: email })).find((m) => m.template === template)?.text ?? "";
    beforeEach(async () => {
      await stage.given.onlySends();
    });

    it("cannot be picked up there. Nobody says anything: the money for the coffee goes back, and the shop keeps its own", async () => {
      const { number, email, browser, money } = await back("The address is not complete");
      const coffee = money.totalCents - money.shippingCents;
      expect(await page(browser, number)).toMatchObject({
        choice: {
          options: ["ship", "refund"],
          fault: "address",
          withoutAnswer: "refund",
          refundCents: coffee,
        },
      });
      const asked = await letter(email, "box_back");
      expect(asked).toContain("you get the money for the coffee back, without the postage");
      expect(asked).not.toContain("pick it up");
      const before = (await stage.books(number)).roastery_payable;
      await stage.given.clock({ days: 1 });
      await stage.given.box({ number, what: "returned" });
      await stage.given.clock({ days: 3 });
      expect(await page(browser, number)).toMatchObject({
        status: "refunded",
        refunds: [{ amountCents: coffee }],
      });
      expect(await letter(email, "refund")).toContain("The postage is used up.");
      expect((await stage.books(number)).roastery_payable).toBe(before);
    });

    it("goes out again with a whole address, and nobody asks them for a walk", async () => {
      const { number, browser } = await back("The address is not complete");
      await stage.given.box({ number, what: "returned" });
      const no = await browser.ask(answerChoice, { params: { number }, body: { option: "pick_up" } });
      expect(no.code).toBe("changed_meanwhile");
      expect((await page(browser, number)).shipInstead?.cents).toBeGreaterThan(0);
    });

    it("was the mistake of the mail: all of the money, with the postage", async () => {
      const { number, email, browser, money } = await back("Missent");
      expect(await page(browser, number)).toMatchObject({
        choice: { options: ["ship", "refund"], fault: "carrier", refundCents: money.totalCents },
      });
      expect(await letter(email, "box_back")).toContain("your money goes back by itself");
      await stage.given.box({ number, what: "returned" });
      await stage.given.clock({ days: 3 });
      expect(await page(browser, number)).toMatchObject({
        status: "refunded",
        refunds: [{ amountCents: money.totalCents }],
      });
    });
  });

  it("the box is still on its way back, and the answer is there already", async () => {
    const { email, browser } = await stage.customer();
    const sent = async () => {
      const { number } = await stage.given.order({
        email,
        lines: [{ coffee: PINK }],
        ship: ["cedar-and-sons"],
      });
      await stage.given.until({ number, status: "shipped" });
      await stage.given.box({ number, what: "returning", note: "The address is not complete" });
      return number;
    };

    // They pay the postage before the box is at the shop. It goes out again the day it is there.
    const first = await sent();
    expect(await page(browser, first)).toMatchObject({
      shipInstead: { cents: 550, leavesOn: null, arrives: null },
      planned: null,
    });
    const address = { ...PALMER, street: "1500 N Wells St", unit: "Apt 4", postalCode: "60610" };
    expect(
      await browser.call(payPostage, {
        params: { number: first },
        body: { address, cardToken: CARD, totalCents: 550 },
      }),
    ).toMatchObject({ status: "paid" });
    await stage.settle();
    expect(await page(browser, first)).toMatchObject({ status: "shipped", choice: null, planned: "ship" });
    // Time passes, and nothing happens before the box is there.
    await stage.given.clock({ days: 3 });
    expect(await page(browser, first)).toMatchObject({ status: "shipped", planned: "ship" });
    await stage.given.box({ number: first, what: "returned" });
    expect(await page(browser, first)).toMatchObject({
      status: "roasted",
      get: "shipping",
      shipTo: { street: "1500 N Wells St", unit: "Apt 4" },
      planned: null,
    });
    await stage.given.until({ number: first, status: "shipped" });
    expect(await page(browser, first)).toMatchObject({ status: "shipped" });

    // Or they come and get it.
    const second = await sent();
    await browser.call(answerChoice, { params: { number: second }, body: { option: "pick_up" } });
    expect(await page(browser, second)).toMatchObject({ status: "shipped", planned: "pick_up" });
    await stage.given.box({ number: second, what: "returned" });
    expect(await page(browser, second)).toMatchObject({ status: "roasted", get: "pickup" });

    // Nobody answers: the two days begin when the box is there.
    const third = await sent();
    await stage.given.clock({ days: 4 });
    expect(await page(browser, third)).toMatchObject({ status: "shipped", choice: { kind: "returned" } });
    await stage.given.box({ number: third, what: "returned" });
    expect(await page(browser, third)).toMatchObject({ status: "roasted", choice: { kind: "returned" } });
    await stage.given.clock({ days: 3 });
    expect(await page(browser, third)).toMatchObject({ status: "roasted", get: "pickup", choice: null });
  });

  it("the box is three days late: a new bag, and we ask the mail for the money", async () => {
    const { email, browser } = await stage.customer();
    const { number } = await stage.given.order({
      email,
      lines: [{ coffee: PINK }],
      ship: ["cedar-and-sons"],
    });
    await stage.given.until({ number, status: "shipped" });
    await stage.given.box({ number, what: "late", expectedOn: "2027-04-21" });
    expect(await stage.mailsTo(email)).toContain("box_late");
    await stage.given.clock({ to: "2027-04-23T15:00:00Z" });
    expect(await page(browser, number)).toMatchObject({
      choice: { kind: "late", options: ["refund", "new_bag", "wait"], roastOn: "2027-04-30" },
    });
    await browser.call(answerChoice, { params: { number }, body: { option: "new_bag" } });
    const order = await page(browser, number);
    expect(order.newBags).toEqual([
      { number: number.replace(/(-A)?$/, "-B"), roastOn: "2027-04-30", state: "comes", bags: 1 },
    ]);
    const bag = await page(browser, order.newBags[0]?.number ?? "");
    expect(bag).toMatchObject({
      status: "placed",
      replaces: number,
      money: { totalCents: 0 },
      get: "shipping",
    });
    const claim = await stage.world.db.selectFrom("carrier_claim").selectAll().executeTakeFirstOrThrow();
    expect(claim).toMatchObject({ kind: "lost", can_send_from: "2027-05-01", send_until: "2027-06-15" });
    // Cancelled in time, the money comes from the first order.
    expect(await browser.call(cancelOrder, { params: { number: bag.number } })).toEqual({
      refundCents: order.money.totalCents,
    });
    const letter = (await stage.given.mails({ to: email }))[0];
    expect(letter?.template).toBe("order_cancelled");
    expect(letter?.text).toContain(`$${(order.money.totalCents / 100).toFixed(2)} goes back to`);
  });
});
