import { cancelOrder, getCheckout, pay, startCheckout } from "@eightblocks/contracts";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { adminUrl, type Browser, type StageForTest, startStage } from "./harness";

// What somebody pays for stands still until their bank has answered (docs/FLOWS.md, part 2). Two windows, a bank that asks, a line that
// breaks: one thing is paid once, and what was charged is what stands on the order. Today is Thursday, April 15, 2027.

const GOOD = "card_4242424242424242";
const ANOTHER = "card_5555555555554444";
const BANK_ASKS = "card_4000002500003155";
const NO_MONEY = "card_4000000000009995";

describe.skipIf(!adminUrl)("paying once", () => {
  let stage: StageForTest;
  let browser: Browser;
  beforeEach(async () => {
    stage = await startStage();
    browser = stage.browser();
  });
  afterEach(async () => {
    expect(stage.problems).toEqual([]);
    await stage.close();
  });

  const guji = () =>
    stage.world.db
      .selectFrom("product_variant as v")
      .innerJoin("product as p", "p.id", "v.product_id")
      .select(["v.id", "p.roastery_id as shop", "v.price_cents as price"])
      .where("p.slug", "=", "ethiopia-guji-hambela")
      .where("v.size_label", "=", "12 oz")
      .executeTakeFirstOrThrow();
  const begin = async (o: { readonly insteadOf?: string; readonly gift?: boolean } = {}) => {
    const { id, shop } = await guji();
    const { checkoutId, bag } = await browser.call(startCheckout, {
      body: {
        lines: [{ variantId: id, grind: "whole_bean", quantity: 1, from: "roast", saw: null }],
        shops: [{ roasteryId: shop, get: o.gift ? "shipping" : "pickup" }],
        email: "dana@example.com",
        name: "Dana Kim",
        address: null,
        ...(o.gift ? { gift: { to: "Rosa Lind", note: "For you", askEmail: "rosa@example.com" } } : {}),
        ...(o.insteadOf ? { insteadOf: o.insteadOf } : {}),
      },
    });
    return { id: checkoutId, total: bag.totalCents };
  };
  const press = (id: string, totalCents: number, cardToken: string) =>
    browser.ask(pay, { params: { id }, body: { cardToken, totalCents } });
  const look = (id: string) => browser.call(getCheckout, { params: { id } });
  const charged = () => stage.outside.payments.moves.filter((m) => m.kind === "payment").map((m) => m.amount);
  /** While somebody pays, the shop raises the price, or somebody else buys the last bag. Then a bag is worked out anew. */
  const dearer = async (by: number) => {
    const { id, price } = await guji();
    await stage.world.db
      .updateTable("product_variant")
      .set({ price_cents: price + by })
      .where("id", "=", id)
      .execute();
  };
  const soon = (ms: number) => new Promise((done) => setTimeout(done, ms));

  it("a second window presses while the first one is at the bank: nothing changes under the payment", async () => {
    const { id, total } = await begin();
    stage.outside.payments.takesMs = 250;
    const first = press(id, total, GOOD);
    await soon(120);
    // Without the rule the bag would be cheaper now, and the card charged with the old amount for it.
    await dearer(-600);
    const second = await press(id, total, ANOTHER);
    expect(second.body).toMatchObject({ status: "working" });
    expect((await look(id)).paying).toBe(true);
    expect((await first).body).toMatchObject({ status: "paid" });
    const paid = await look(id);
    expect(paid).toMatchObject({ status: "paid", paying: false, totalCents: total });
    expect(charged()).toEqual([total]);
    expect(paid.orders.map((o) => o.totalCents)).toEqual([total]);
  });

  it("two windows in the very same moment: one payment", async () => {
    const { id, total } = await begin();
    stage.outside.payments.takesMs = 50;
    const answers = await Promise.all([press(id, total, GOOD), press(id, total, ANOTHER)]);
    expect(answers.map((a) => ("status" in a.body ? a.body.status : "")).sort()).toEqual(["paid", "working"]);
    expect(charged()).toEqual([total]);
  });

  it("the window of their bank is still open, and they take another card: the old question leads nowhere", async () => {
    const { id, total } = await begin();
    expect((await press(id, total, BANK_ASKS)).body).toMatchObject({ status: "bank_asks" });
    expect((await look(id)).paying).toBe(true);
    await dearer(500);
    const changed = await press(id, total, GOOD);
    expect(changed.body).toMatchObject({ status: "changed", why: "total" });
    // Now somebody answers the first question. That payment is over.
    stage.outside.payments.finish("pi_1", "paid");
    await stage.settle();
    expect(await look(id)).toMatchObject({ status: "open", paying: false });
    const now = (await look(id)).totalCents;
    expect((await press(id, now, GOOD)).body).toMatchObject({ status: "paid" });
    expect(charged()).toEqual([now]);
  });

  it("their bank has asked, and they press in two windows at once: one payment, and a refund goes back to it", async () => {
    const { id, total } = await begin();
    await press(id, total, BANK_ASKS);
    stage.outside.payments.takesMs = 30;
    const answers = await Promise.all([press(id, total, GOOD), press(id, total, ANOTHER)]);
    expect(answers.map((a) => ("status" in a.body ? a.body.status : "")).sort()).toEqual(["paid", "working"]);
    expect(charged()).toEqual([total]);
    const number = (await look(id)).orders[0]?.number ?? "";
    expect(await browser.call(cancelOrder, { params: { number } })).toEqual({ refundCents: total });
    await stage.settle();
    expect(stage.outside.payments.refunds).toHaveLength(1);
    expect(await stage.books(number)).toEqual({});
  });

  it("their bank says no after its question: another card can pay at once", async () => {
    const { id, total } = await begin();
    await press(id, total, BANK_ASKS);
    stage.outside.payments.finish("pi_1", "declined");
    await stage.settle();
    // The page they come back to says at once that nothing was charged.
    expect(await look(id)).toMatchObject({ status: "open", paying: false });
    expect((await press(id, total, GOOD)).body).toMatchObject({ status: "paid" });
    expect(charged()).toEqual([total]);
  });

  it.each(["the news of it came", "they press again before the news of it"])(
    "a payment whose question failed cannot be paid anymore, so the $3.00 is used once: %s",
    async (when) => {
      const first = await begin();
      await press(first.id, first.total, BANK_ASKS);
      const { payments } = stage.outside;
      const tell = payments.onNews;
      if (when !== "the news of it came") payments.onNews = async () => {};
      payments.finish("pi_1", "declined");
      if (when !== "the news of it came") await press(first.id, first.total, NO_MONEY);
      payments.onNews = tell;
      await stage.settle();
      const second = await begin();
      expect(second.total).toBe(first.total);
      expect((await press(second.id, second.total, GOOD)).body).toMatchObject({ status: "paid" });
      // The browser still has the key to the first one.
      stage.outside.payments.finish("pi_1", "paid");
      await stage.settle();
      expect((await look(first.id)).status).not.toBe("paid");
      expect(charged()).toEqual([second.total]);
    },
  );

  it("the line breaks while the card is charged: nobody pays again, and a minute later the order is there", async () => {
    const { id, total } = await begin();
    stage.outside.payments.breaks = true;
    expect(await press(id, total, GOOD)).toMatchObject({ status: 503, code: "helper_silent" });
    stage.outside.payments.breaks = false;
    stage.problems.length = 0;
    expect(await look(id)).toMatchObject({ status: "open", paying: true });
    expect((await press(id, total, ANOTHER)).body).toMatchObject({ status: "working" });
    await stage.given.clock({ minutes: 3 });
    expect(await look(id)).toMatchObject({ status: "paid", totalCents: total });
    expect(charged()).toEqual([total]);
  });

  it("the line breaks, and the bank had said no: the page says that nothing was charged, and they can pay", async () => {
    const { id, total } = await begin();
    stage.outside.payments.breaks = true;
    await press(id, total, NO_MONEY);
    stage.outside.payments.breaks = false;
    stage.problems.length = 0;
    await stage.given.clock({ minutes: 3 });
    expect(await look(id)).toMatchObject({ status: "open", paying: false });
    expect((await press(id, total, GOOD)).body).toMatchObject({ status: "paid" });
    expect(charged()).toEqual([total]);
  });

  it("they had closed the page by then: a letter says that nothing was charged, unless they have paid meanwhile", async () => {
    const lost = async () => {
      const { id, total } = await begin();
      stage.outside.payments.breaks = true;
      await press(id, total, NO_MONEY);
      stage.outside.payments.breaks = false;
      stage.problems.length = 0;
      await stage.given.clock({ minutes: 3 });
      return { id, total };
    };
    const letters = async () =>
      (await stage.given.mails({ to: "dana@example.com" })).filter((m) => m.template === "not_paid");
    const first = await lost();
    await stage.given.clock({ minutes: 5 });
    expect(await letters()).toEqual([]);
    await stage.given.clock({ minutes: 6 });
    const [letter] = await letters();
    expect(letter?.subject).toBe("Your order did not go through");
    expect(letter?.text).toContain(`your bank said no to $${(first.total / 100).toFixed(2)}`);

    // They begin anew in another browser, and what was taken off the first time still is.
    const second = await lost();
    expect(second.total).toBe(first.total);
    expect((await press(second.id, second.total, GOOD)).body).toMatchObject({ status: "paid" });
    await stage.given.clock({ minutes: 20 });
    // The first letter stays the only one.
    expect(await letters()).toHaveLength(1);
  });

  it("the payment company is silent before any card is asked: they can press again at once", async () => {
    const { id, total } = await begin();
    await stage.given.silent({ who: "payments", on: true });
    expect((await press(id, total, GOOD)).code).toBe("helper_silent");
    await stage.given.silent({ who: "payments", on: false });
    expect(await look(id)).toMatchObject({ status: "open", paying: false });
    expect((await press(id, total, GOOD)).body).toMatchObject({ status: "paid" });
  });

  it("they go back to the bag and begin anew: the old question of the bank leads nowhere", async () => {
    const old = await begin();
    await press(old.id, old.total, BANK_ASKS);
    const next = await begin({ insteadOf: old.id });
    await stage.settle();
    stage.outside.payments.finish("pi_1", "paid");
    await stage.settle();
    expect((await press(next.id, next.total, GOOD)).body).toMatchObject({ status: "paid" });
    expect(charged()).toEqual([next.total]);
  });

  it("they answer it in that very moment: what was paid is there, with all they had asked for", async () => {
    const old = await begin({ gift: true });
    await press(old.id, old.total, BANK_ASKS);
    await begin({ insteadOf: old.id, gift: true });
    // Before we could take it back.
    stage.outside.payments.finish("pi_1", "paid");
    await stage.settle();
    expect(charged()).toEqual([old.total]);
    const order = await stage.world.db
      .selectFrom("orders as o")
      .innerJoin("gift as g", "g.order_id", "o.id")
      .select(["o.status", "o.waits_for_address as waits", "g.to_name as to", "g.to_email as asked"])
      .where("o.checkout_id", "=", old.id)
      .executeTakeFirstOrThrow();
    expect(order).toEqual({ status: "placed", waits: true, to: "Rosa Lind", asked: "rosa@example.com" });
  });
});
