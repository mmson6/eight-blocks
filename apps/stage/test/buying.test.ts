import { BLUE_DOOR, CEDAR, type ShopInWorld } from "@eightblocks/backend/testing";
import { type BagWish, getCheckout, lookAtBag, pay, startCheckout } from "@eightblocks/contracts";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { adminUrl, type Backend, type Browser, startBackend } from "./harness";

// Buying over HTTP, on a real database, with fakes for Stripe, the mail and the labels. The amounts are the ones
// of the designs: Dana's bag of Guji and two bags of Pink Bourbon.

/** A good card nobody has used yet. The same card twice at one shop is no first order. */
let cards = 0;
const newCard = (): string => `card_42424242${String(++cards).padStart(4, "0")}6411`;
const size = (shop: ShopInWorld, coffee: string, label = "12 oz"): string =>
  shop.coffees[coffee]?.sizes[label] ?? "";
const palmer = {
  recipient: "Dana Kim",
  street: "2718 W Palmer St",
  unit: "Apt 2",
  city: "Chicago",
  region: "IL",
  postalCode: "60647",
};

describe.skipIf(!adminUrl)("buying", () => {
  let be: Backend;
  let blueDoor: ShopInWorld;
  let cedar: ShopInWorld;
  let guests = 0;

  beforeAll(async () => {
    be = await startBackend();
    blueDoor = await be.world.shop(BLUE_DOOR, { plan: "partner" });
    cedar = await be.world.shop(CEDAR, { plan: "partner" });
    const sam = await be.world.person({ email: "ana@bluedoor.example", name: "Ana" });
    await be.world.member(blueDoor, sam, "owner");
  });
  afterAll(() => be.stop());

  const wish = (variantId: string, more: Partial<BagWish> = {}): BagWish => ({
    variantId,
    grind: "whole_bean",
    quantity: 1,
    from: "roast",
    saw: null,
    ...more,
  });
  const danasBag = () => ({
    lines: [wish(size(blueDoor, "guji")), wish(size(cedar, "pink"), { quantity: 2, grind: "drip" })],
    shops: [
      { roasteryId: blueDoor.id, get: "pickup" as const },
      { roasteryId: cedar.id, get: "shipping" as const },
    ],
  });
  /** A new customer every time, with an address of their own. */
  const guest = () => {
    const n = ++guests;
    return {
      email: `dana${n}@example.com`,
      name: "Dana Kim",
      address: { ...palmer, unit: `Apt ${n}` },
    };
  };
  const books = async () =>
    be.world.db
      .selectFrom("posting as p")
      .innerJoin("account as a", "a.id", "p.account_id")
      .select((e) => ["a.code", e.fn.sum<number>("p.amount_cents").as("cents")])
      .groupBy("a.code")
      .execute();

  async function buy(browser: Browser, bag = danasBag(), who = guest(), card = newCard()) {
    const started = await browser.call(startCheckout, { body: { ...bag, ...who } });
    const answer = await browser.call(pay, {
      params: { id: started.checkoutId },
      body: { cardToken: card, totalCents: started.bag.totalCents },
    });
    return { ...started, answer, who };
  }

  it("shows the bag like the design: $64.00 of coffee, $3.00 off, $5.50 for the box", async () => {
    const bag = await be.browser().call(lookAtBag, { body: danasBag() });
    expect(bag).toMatchObject({
      today: "2027-04-15",
      coffeeCents: 6400,
      discountCents: 600,
      shippingCents: 550,
      taxCents: 96,
      beforeTaxCents: 6350,
    });
    const [first, second] = bag.shops;
    expect(first).toMatchObject({
      shop: { name: "Blue Door Roasters", neighborhood: "Logan Square" },
      offers: ["pickup", "shipping"],
      get: "pickup",
    });
    expect(first?.orders[0]).toMatchObject({
      roastOn: "2027-04-20",
      orderBy: "2027-04-19T23:00:00.000Z",
      pickupFrom: "2027-04-21T15:00:00.000Z",
      arrives: null,
    });
    expect(second?.orders[0]).toMatchObject({
      roastOn: "2027-04-16",
      arrives: { from: "2027-04-19", until: "2027-04-20" },
      untilFreeShippingCents: 800,
      pickupFrom: null,
    });
    // Nobody outside learns what a shop pays us, or how much room a roast has.
    expect(JSON.stringify(bag)).not.toMatch(/"(fee|commission|room)/i);
  });

  it("a guest buys from two shops, and everything follows from one payment", async () => {
    const browser = be.browser();
    const { checkoutId, bag, answer, who } = await buy(browser);
    expect(answer).toMatchObject({ status: "paid" });

    const page = await browser.call(getCheckout, { params: { id: checkoutId } });
    expect(page).toMatchObject({
      state: { is: "paid" },
      firstName: "Dana",
      email: who.email,
      mayCorrectEmail: true,
      totalCents: bag.totalCents,
    });
    // What comes first stands first.
    expect(page.orders.map((o) => [o.shop.name, o.roastOn])).toEqual([
      ["Cedar & Sons Coffee", "2027-04-16"],
      ["Blue Door Roasters", "2027-04-20"],
    ]);
    expect(page.orders.map((o) => o.number.slice(-1)).sort()).toEqual(["A", "B"]);

    const rows = await be.world.db
      .selectFrom("orders")
      .selectAll()
      .where("checkout_id", "=", checkoutId)
      .execute();
    const atBlueDoor = rows.find((o) => o.roastery_id === blueDoor.id);
    // The early partner plan: 20% of $22.00, and Stripe's part of this payment.
    expect(atBlueDoor).toMatchObject({
      status: "placed",
      fee_cents: 440,
      tax_cents: 33,
      discount_cents: 300,
      total_cents: 1933,
    });
    const owed = await be.world.db
      .selectFrom("order_transfer")
      .select(["amount_cents", "card_fee_cents", "released_at"])
      .where("order_id", "=", atBlueDoor?.id ?? "")
      .executeTakeFirst();
    expect(owed).toEqual({ amount_cents: 1695, card_fee_cents: 65, released_at: null });
    expect((await books()).reduce((sum, a) => sum + a.cents, 0)).toBe(0);
  });

  it("sends the receipt to the customer and tells the shop, once each", async () => {
    const browser = be.browser();
    const { who } = await buy(browser);
    await be.settle();
    const [receipt, ...more] = be.outside.mailbox.to(who.email);
    expect(more).toEqual([]);
    expect(receipt?.subject).toMatch(/^Your coffee is in the next roast \(EB-\d+\)$/);
    expect(receipt?.text).toContain(
      "Roasts Tue, Apr 20. Pick up from Wed, Apr 21, 10:00 am at 2451 N Milwaukee Ave.",
    );
    expect(receipt?.text).toContain("Roasts Fri, Apr 16. Arrives Apr 19 to 20.");
    expect(receipt?.text).toContain("Paid with Visa ending 6411: $64.46");
    const toShop = be.outside.mailbox.to("ana@bluedoor.example").at(-1);
    expect(toShop?.subject).toBe("New order for Tuesday’s roast");
    expect(toShop?.text).toContain("Dana K. ordered 1 bag.");
  });

  it("the $3.00 comes off once: not for the same email, card or address again", async () => {
    const who = guest();
    await buy(be.browser(), danasBag(), who, "card_4111111111111111");
    const again = await be.browser().call(lookAtBag, { body: { ...danasBag(), email: who.email } });
    expect(again.discountCents).toBe(0);

    // A new email, but the same card: seen only when the card is there. Nothing is charged.
    const browser = be.browser();
    const started = await browser.call(startCheckout, { body: { ...danasBag(), ...guest() } });
    expect(started.bag.discountCents).toBe(600);
    const body = { cardToken: "card_4111111111111111", totalCents: started.bag.totalCents };
    const answer = await browser.call(pay, { params: { id: started.checkoutId }, body });
    expect(answer).toMatchObject({ status: "changed", why: "total", bag: { discountCents: 0 } });
    // The new total stands on the button, and pressing it charges that.
    if (answer.status !== "changed") throw new Error("unreachable");
    const second = await browser.call(pay, {
      params: { id: started.checkoutId },
      body: { ...body, totalCents: answer.bag.totalCents },
    });
    expect(second).toMatchObject({ status: "paid" });
  });

  it("two open windows at the same moment: the discount is given once", async () => {
    const who = guest();
    const [one, two] = [be.browser(), be.browser()];
    const a = await one.call(startCheckout, { body: { ...danasBag(), ...who } });
    const b = await two.call(startCheckout, { body: { ...danasBag(), ...who } });
    const card = newCard();
    const answers = await Promise.all([
      one.call(pay, {
        params: { id: a.checkoutId },
        body: { cardToken: card, totalCents: a.bag.totalCents },
      }),
      two.call(pay, {
        params: { id: b.checkoutId },
        body: { cardToken: card, totalCents: b.bag.totalCents },
      }),
    ]);
    expect(answers.map((x) => x.status).sort()).toEqual(["changed", "paid"]);
  });

  it("a refused card charges nothing and keeps the bag. After five of them we stop", async () => {
    const browser = be.browser();
    const started = await browser.call(startCheckout, { body: { ...danasBag(), ...guest() } });
    const press = (cardToken: string) =>
      browser.ask(pay, {
        params: { id: started.checkoutId },
        body: { cardToken, totalCents: started.bag.totalCents },
      });
    expect((await press("card_4000000000000002")).body).toEqual({
      status: "declined",
      because: "ask_the_bank",
      triesLeft: 4,
    });
    expect((await press("card_4000000000009995")).body).toMatchObject({
      because: "not_enough",
      triesLeft: 3,
    });
    for (let i = 0; i < 3; i++) await press("card_4000000000000002");
    expect((await press("card_4000000000000069")).code).toBe("too_often");
    const page = await browser.call(getCheckout, { params: { id: started.checkoutId } });
    expect(page.state.is).toBe("open");
  });

  it("the bank asks first, then the message from Stripe makes it paid", async () => {
    const browser = be.browser();
    const { checkoutId, answer } = await buy(browser, danasBag(), guest(), "card_4000002500003155");
    expect(answer).toMatchObject({ status: "bank_asks", browserSecret: expect.stringContaining("pi_") });
    expect((await browser.call(getCheckout, { params: { id: checkoutId } })).state.is).toBe("paying");
    const payment = await be.world.db
      .selectFrom("checkout")
      .select("stripe_payment_intent_id")
      .where("id", "=", checkoutId)
      .executeTakeFirstOrThrow();
    be.outside.payments.finish(payment.stripe_payment_intent_id ?? "", "paid");
    await expect
      .poll(async () => (await browser.call(getCheckout, { params: { id: checkoutId } })).state.is)
      .toBe("paid");
  });

  it("pressed twice is one payment, also in the same moment", async () => {
    const browser = be.browser();
    const started = await browser.call(startCheckout, { body: { ...danasBag(), ...guest() } });
    const card = newCard();
    const press = () =>
      browser.ask(
        pay,
        {
          params: { id: started.checkoutId },
          body: { cardToken: card, totalCents: started.bag.totalCents },
        },
        "one-key-for-this-press",
      );
    const answers = await Promise.all([press(), press()]);
    // One does the work. The other hears the same answer, or that somebody is working on it.
    expect(answers.map((a) => a.status).sort()).toEqual([200, 409]);
    expect((await press()).body).toMatchObject({ status: "paid" });
    const entries = await be.world.db
      .selectFrom("journal_entry")
      .select("id")
      .where("checkout_id", "=", started.checkoutId)
      .execute();
    expect(entries).toHaveLength(2);
  });

  it("a guest changes the next bag twenty times, and still sees what they paid before", async () => {
    const browser = be.browser();
    const paid = await buy(browser);
    let insteadOf: string | null = null;
    for (let n = 0; n < 20; n++) {
      const next: { readonly checkoutId: string } = await browser.call(startCheckout, {
        body: { ...danasBag(), ...guest(), insteadOf },
      });
      insteadOf = next.checkoutId;
    }
    const seen = await browser.call(getCheckout, { params: { id: paid.checkoutId } });
    expect(seen.state.is).toBe("paid");
    // Only what is over makes room. What was paid stays, also when the page names it as the one before.
    const { checkoutId } = await browser.call(startCheckout, {
      body: { ...danasBag(), ...guest(), insteadOf: paid.checkoutId },
    });
    expect(checkoutId).not.toBe(paid.checkoutId);
    expect((await browser.call(getCheckout, { params: { id: paid.checkoutId } })).state.is).toBe("paid");
  });

  it("the last ready bags go to who pays first. The other one chooses", async () => {
    const shelf = { from: "shelf" as const, quantity: 3 };
    const bag = {
      lines: [wish(size(blueDoor, "decafp"), shelf)],
      shops: [{ roasteryId: blueDoor.id, get: "pickup" as const }],
    };
    const [one, two] = [be.browser(), be.browser()];
    const a = await one.call(startCheckout, { body: { ...bag, ...guest(), address: null } });
    const b = await two.call(startCheckout, { body: { ...bag, ...guest(), address: null } });
    const press = (browser: Browser, s: typeof a) =>
      browser.call(pay, {
        params: { id: s.checkoutId },
        body: { cardToken: newCard(), totalCents: s.bag.totalCents },
      });
    expect(await press(one, a)).toMatchObject({ status: "paid" });
    // Seen before paying: nothing is charged.
    expect(await press(two, b)).toMatchObject({ status: "changed", why: "sold_out" });
    const left = await be.browser().call(lookAtBag, { body: bag });
    expect(left.lines[0]).toMatchObject({ problem: "sold_out", instead: "2027-04-20" });
  });

  it("asks about an address the mail does not know, and says where we do not ship", async () => {
    const start = (address: object) =>
      be.browser().ask(startCheckout, {
        body: { ...danasBag(), ...guest(), address: { ...palmer, ...address } },
      });
    const missing = await start({ unit: null });
    expect([missing.status, missing.code, missing.details]).toEqual([
      422,
      "address_unclear",
      { says: "unit_missing" },
    ]);
    expect((await start({ unit: null, overruled: true })).status).toBe(200);
    const far = await start({ region: "IN", city: "Gary", postalCode: "46402" });
    expect([far.code, far.details]).toEqual([
      "does_not_ship_there",
      { region: "IN", shipsTo: ["IL"], roasteryIds: [cedar.id] },
    ]);
  });

  it("nobody else can look at a checkout", async () => {
    const { checkoutId } = await buy(be.browser());
    const stranger = await be.browser().ask(getCheckout, { params: { id: checkoutId } });
    expect(stranger.status).toBe(401);
    const ben = await be.world.person();
    const signedIn = await (await be.browser().signIn(ben)).ask(getCheckout, { params: { id: checkoutId } });
    expect([signedIn.status, signedIn.code]).toEqual([404, "not_found"]);
  });

  it("a checkout nobody finished is closed after half an hour, and the discount can be used again", async () => {
    const who = guest();
    const browser = be.browser();
    const started = await browser.call(startCheckout, { body: { ...danasBag(), ...who } });
    // Their bank asks whether it is them, and nobody answers it.
    await browser.call(pay, {
      params: { id: started.checkoutId },
      body: { cardToken: "card_4000003800000446", totalCents: started.bag.totalCents },
    });
    const during = await be.browser().call(lookAtBag, { body: { ...danasBag(), email: who.email } });
    expect(during.discountCents).toBe(0);
    be.outside.clock.set("2027-04-15T14:43:00Z");
    await be.settle();
    const after = await be.browser().call(lookAtBag, { body: { ...danasBag(), email: who.email } });
    expect(after.discountCents).toBe(600);
    expect((await browser.call(getCheckout, { params: { id: started.checkoutId } })).state.is).toBe(
      "expired",
    );
  });

  it("their bank takes its time: the checkout stays open until it has answered", async () => {
    const browser = be.browser();
    const { checkoutId, answer } = await buy(browser, danasBag(), guest(), "card_4000000000000077");
    expect(answer).toMatchObject({ status: "working" });
    const status = async () => (await browser.call(getCheckout, { params: { id: checkoutId } })).state.is;
    be.outside.clock.set("2027-04-15T15:30:00Z");
    await be.settle();
    expect(await status()).toBe("paying");
    const { paymentId } = await be.world.db
      .selectFrom("checkout")
      .select("stripe_payment_intent_id as paymentId")
      .where("id", "=", checkoutId)
      .executeTakeFirstOrThrow();
    be.outside.payments.finish(paymentId ?? "", "paid");
    await expect.poll(status).toBe("paid");
  });
});
