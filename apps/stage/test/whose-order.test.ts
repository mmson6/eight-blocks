import {
  answerLetter,
  getAccount,
  getCheckout,
  getOrder,
  getTalk,
  joinCustomers,
  keepCard,
  listLetters,
  listTalks,
  notMyOrder,
  openCardFields,
  pay,
  payPostage,
  receiptAgain,
  startCheckout,
  wasItAllRight,
  writeAboutOrder,
  writeToPerson,
} from "@eightblocks/contracts";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { adminUrl, type Browser, type StageForTest, startStage } from "./harness";

// An order belongs to somebody, and what was said and kept about it follows them: from a guest to an account, from a mistyped address to the
// right one, from one account to another, and away from a stranger. Today is Thursday, April 15, 2027, 9:12 am.

const GUJI = "ethiopia-guji-hambela";
const VISA = "card_4242424242424242";
const OTHER = "card_4242424242426411";
const PALMER = { street: "2718 W Palmer St", city: "Chicago", region: "IL", postalCode: "60647" };

describe.skipIf(!adminUrl)("whose an order is", () => {
  let stage: StageForTest;
  beforeEach(async () => {
    stage = await startStage();
  });
  afterEach(async () => {
    expect(stage.problems).toEqual([]);
    await stage.close();
  });

  /** One bag of Guji at the counter, in this browser. */
  const buy = async (browser: Browser, o: { readonly email?: string; readonly card?: string } = {}) => {
    const v = await stage.world.db
      .selectFrom("product_variant as v")
      .innerJoin("product as p", "p.id", "v.product_id")
      .select(["v.id", "p.roastery_id as shop"])
      .where("p.slug", "=", GUJI)
      .where("v.size_label", "=", "12 oz")
      .executeTakeFirstOrThrow();
    const { checkoutId, bag } = await browser.call(startCheckout, {
      body: {
        lines: [{ variantId: v.id, grind: "whole_bean", quantity: 1, from: "roast", saw: null }],
        shops: [{ roasteryId: v.shop, get: "pickup" }],
        name: "Dana Kim",
        email: o.email ?? null,
        address: null,
      },
    });
    const params = { id: checkoutId };
    const press = (totalCents: number) =>
      browser.call(pay, { params, body: { cardToken: o.card ?? VISA, totalCents } });
    const first = await press(bag.totalCents);
    // With the card we may know them, and then it is no first order.
    if (first.status === "changed") await press(first.bag.totalCents);
    await stage.settle();
    const { orders } = await browser.call(getCheckout, { params });
    const number = orders[0]?.number ?? "";
    const { discount_cents } = await stage.world.db
      .selectFrom("orders")
      .select("discount_cents")
      .where("number", "=", number)
      .executeTakeFirstOrThrow();
    return { checkoutId, number, discountCents: discount_cents };
  };
  const signIn = async (email: string): Promise<Browser> =>
    stage.browser().signIn((await stage.given.signedIn({ email })).person);
  const linkIn = async (to: string, template: string, page: string): Promise<string> => {
    const letter = (await stage.given.mails({ to })).find((m) => m.template === template);
    return decodeURIComponent(new RegExp(`/${page}/([^\\s"?)]+)`).exec(letter?.html ?? "")?.[1] ?? "");
  };
  const say = (browser: Browser, number: string, body: string) =>
    browser.call(writeAboutOrder, { params: { number }, body: { body } });
  const lines = async (browser: Browser, number: string) =>
    (await browser.call(getTalk, { params: { number }, query: {} })).lines.map((l) => l.body);
  const answer = async (number: string, body: string) => {
    const mike = await stage.us();
    const { letters } = await mike.call(listLetters, { query: {} });
    const { id } = letters.find((l) => l.number === number) ?? { id: "" };
    await mike.call(answerLetter, { params: { id }, body: { body, close: false } });
    await stage.settle();
  };

  it("what somebody writes about an order stands on all of their devices", async () => {
    const dana = await stage.customer();
    const { number } = await buy(dana.browser);
    await say(dana.browser, number, "Can I come on Friday?");
    const phone = await signIn(dana.email);
    expect(await lines(phone, number)).toEqual(["Can I come on Friday?"]);
    expect((await phone.call(listTalks, {})).talks).toHaveLength(1);
    await say(phone, number, "After five?");
    expect(await lines(dana.browser, number)).toEqual(["Can I come on Friday?", "After five?"]);
  });

  it("a guest writes, and finds the conversation in the account later", async () => {
    const email = "min@example.com";
    const guest = stage.browser();
    const { number } = await buy(guest, { email });
    await say(guest, number, "Is it a dark roast?");
    const min = await signIn(email);
    expect(await lines(min, number)).toEqual(["Is it a dark roast?"]);
    // The browser that bought it still opens it, too.
    expect(await lines(guest, number)).toEqual(["Is it a dark roast?"]);
  });

  it("a mistyped address: our answer goes to the right one, and nothing remembers the wrong one", async () => {
    const guest = stage.browser();
    const { checkoutId, number } = await buy(guest, { email: "mni@example.com" });
    await say(guest, number, "Can I come on Friday?");
    await guest.call(receiptAgain, { params: { id: checkoutId }, body: { email: "min@example.com" } });
    await stage.settle();
    await answer(number, "Yes, from nine.");
    expect(await stage.mailsTo("min@example.com")).toEqual(expect.arrayContaining(["receipt", "our_answer"]));
    expect(await stage.mailsTo("mni@example.com")).toEqual(["receipt"]);
    expect(await stage.whoKnows("mni@example.com")).toEqual([]);
  });

  it("the right address had its first order long ago: both orders stay, and nothing breaks", async () => {
    const email = "min@example.com";
    const first = await buy(stage.browser(), { email });
    expect(first.discountCents).toBeGreaterThan(0);
    const guest = stage.browser();
    const second = await buy(guest, { email: "mni@example.com", card: OTHER });
    expect(second.discountCents).toBeGreaterThan(0);
    await guest.call(receiptAgain, { params: { id: second.checkoutId }, body: { email } });
    const min = await signIn(email);
    expect((await min.call(getAccount, {})).ordersOnTheWay).toBe(2);
  });

  it("a stranger says that it was not them: they are nowhere anymore, and their own first order still comes", async () => {
    const email = "stranger@example.com";
    const guest = stage.browser();
    const { number } = await buy(guest, { email });
    await say(guest, number, "Can I come on Friday?");
    await stage.browser().call(notMyOrder, { params: { token: await linkIn(email, "receipt", "receipt") } });
    await stage.settle();
    expect(await stage.whoKnows("stranger@example.com")).toEqual([]);
    // Whoever bought it goes on without an address, and reads our answer on the page.
    await answer(number, "Yes, from nine.");
    await say(guest, number, "Thank you!");
    expect(await lines(guest, number)).toEqual(["Can I come on Friday?", "Yes, from nine.", "Thank you!"]);
    expect(await stage.mailsTo(email)).toEqual(["receipt"]);
    const own = await buy(stage.browser(), { email, card: OTHER });
    expect(own.discountCents).toBeGreaterThan(0);
  });

  it("an order without an address can be reported and talked about", async () => {
    const email = "stranger@example.com";
    const guest = stage.browser();
    const { number } = await buy(guest, { email });
    await stage.browser().call(notMyOrder, { params: { token: await linkIn(email, "receipt", "receipt") } });
    await stage.given.until({ number, status: "handed_over" });
    await stage.given.report({ number, kind: "missing_bag", wants: "refund" });
    const { problems } = await guest.call(getOrder, { params: { number } });
    expect(problems.map((p) => p.state.is)).toEqual(["solved"]);
    const body = { yes: false, report: problems[0]?.id ?? "", note: "The money is not there." };
    await guest.call(wasItAllRight, { params: { number }, body });
    expect(await lines(guest, number)).toEqual(["#not_really", "The money is not there."]);
  });

  it("somebody takes over an address with which they had bought as a guest, and can sign in", async () => {
    const dana = await stage.customer();
    expect((await buy(dana.browser)).discountCents).toBeGreaterThan(0);
    const other = "dana.k@example.com";
    expect((await buy(stage.browser(), { email: other, card: OTHER })).discountCents).toBeGreaterThan(0);
    await stage.world.db
      .updateTable("auth_user")
      .set({ email: other })
      .where("email", "=", dana.email)
      .execute();
    const back = await signIn(other);
    expect((await back.call(getAccount, {})).ordersOnTheWay).toBe(2);
  });

  it("pays the postage with a card that they keep, also for what they bought as a guest in the same browser", async () => {
    const dana = await stage.customer();
    const browser = stage.browser();
    const asGuest = await buy(browser, { email: "dana.at.work@example.com" });
    await browser.signIn((await stage.given.signedIn({ email: dana.email })).person);
    const { number } = await buy(browser);
    await browser.call(openCardFields, { query: { kept: "1" } });
    await browser.call(keepCard, { body: { cardToken: OTHER } });
    for (const n of [number, asGuest.number]) {
      const params = { number: n };
      const { shipInstead } = await browser.call(getOrder, { params });
      const { status } = await browser.call(payPostage, {
        params,
        body: {
          address: { recipient: "Dana Kim", ...PALMER, overruled: true },
          cardToken: `${OTHER}_kept`,
          totalCents: shipInstead?.cents ?? 0,
        },
      });
      expect(status).toBe("paid");
    }
  });

  it("two accounts become one: what was said goes along", async () => {
    const [dana, old] = [await stage.customer(), await stage.customer()];
    const { number } = await buy(old.browser);
    await say(old.browser, number, "Can I come on Friday?");
    const mike = await stage.us();
    const id = (await stage.world.personBy(dana.email))?.id ?? "";
    await mike.call(joinCustomers, {
      params: { id },
      body: { email: old.email, because: "The same person, two emails" },
    });
    expect(await lines(dana.browser, number)).toEqual(["Can I come on Friday?"]);
    // We write to them about it, and it stands in the same place.
    await mike.call(writeToPerson, { params: { id }, body: { body: "Friday is fine.", number } });
    await stage.settle();
    expect(await lines(dana.browser, number)).toEqual(["Can I come on Friday?", "Friday is fine."]);
    expect(await stage.mailsTo(dana.email)).toContain("our_answer");
  });
});
