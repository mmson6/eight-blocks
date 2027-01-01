import {
  answerDispute,
  deleteAccount,
  doForCustomer,
  findCustomers,
  getCheckout,
  getCustomer,
  getOrder,
  listDisputes,
  listRegularOrders,
  lookAtLeaving,
  openCardFields,
  pay,
  payPostage,
  reportProblem,
  saveAddress,
  startCheckout,
} from "@eightblocks/contracts";
import { sql } from "kysely";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { type Answer, adminUrl, type Browser, type StageForTest, startStage } from "./harness";

// Somebody deletes their account while something is going on (Web 4.7; docs/JOBS_AND_MESSAGES.md, part 5): a payment in another window,
// a report without an answer, money that comes back, points they paid with. Today is Thursday, April 15, 2027, 9:12 in Chicago.

const GUJI = "blue-door/ethiopia-guji-hambela";
const PINK = "cedar-and-sons/colombia-pink-bourbon";
const GOOD = "card_4242424242424242";
const BANK_ASKS = "card_4000002500003155";
const BANK_THINKS = "card_4000000000000077";

describe.skipIf(!adminUrl)("leaving in the middle of something", () => {
  let stage: StageForTest;
  beforeEach(async () => {
    stage = await startStage();
  }, 30_000);
  afterEach(async () => {
    expect(stage.problems).toEqual([]);
    await stage.close();
  });

  const sizeOf = (coffee: string) => {
    const [shop = "", slug = ""] = coffee.split("/");
    return stage.world.db
      .selectFrom("product_variant as v")
      .innerJoin("product as p", "p.id", "v.product_id")
      .innerJoin("roastery as r", "r.id", "p.roastery_id")
      .select(["v.id", "r.id as shop"])
      .where("r.slug", "=", shop)
      .where("p.slug", "=", slug)
      .where("v.size_label", "=", "12 oz")
      .executeTakeFirstOrThrow();
  };
  const begin = async (b: Browser, o: { usePoints?: boolean; everyWeeks?: 2 } = {}) => {
    const v = await sizeOf(o.everyWeeks ? PINK : GUJI);
    const { checkoutId, bag } = await b.call(startCheckout, {
      body: {
        lines: [{ variantId: v.id, grind: "whole_bean", quantity: 1, from: "roast", saw: null }],
        shops: [{ roasteryId: v.shop, get: "pickup" }],
        name: "Dana Quimby",
        address: null,
        ...o,
      },
    });
    return { id: checkoutId, total: bag.totalCents };
  };
  const press = (b: Browser, { id, total }: { id: string; total: number }, cardToken: string) =>
    b.ask(pay, { params: { id }, body: { cardToken, totalCents: total } });
  const leave = (b: Browser) => b.ask(deleteAccount, { body: { because: null } });
  const charged = () => stage.outside.payments.moves.filter((m) => m.kind === "payment").map((m) => m.amount);
  const ordersNow = async () =>
    (
      await sql<{ number: string; status: string; email: string | null }>`
        select o.number, o.status, case when o.user_id is null then k.email end as email
        from orders o left join customer k on k.id = o.customer_id
        where o.status <> 'draft' and o.pickup_name = 'Dana Quimby' order by o.created_at desc`.execute(
        stage.world.db,
      )
    ).rows;
  const everybodysPoints = async () =>
    (
      await sql<{ all: number }>`select coalesce(sum(delta), 0)::int as all from points_ledger`.execute(
        stage.world.db,
      )
    ).rows[0]?.all;

  it("whoever has paid with points can go, and the order they were for still arrives", async () => {
    const { email, browser } = await stage.customer("Dana Quimby");
    await stage.given.points({ email, points: 150 });
    await stage.given.clock({ minutes: 1 });
    const one = await begin(browser, { usePoints: true });
    expect((await press(browser, one, GOOD)).body).toMatchObject({ status: "paid" });
    await stage.settle();
    const [order] = await ordersNow();
    expect((await leave(browser)).status).toBe(200);
    expect(await everybodysPoints()).toBe(0);
    await stage.given.until({ number: order?.number ?? "", status: "handed_over" });
    await stage.given.clock({ days: 16 });
    expect((await stage.mailsTo(email)).at(-1)).toBe("account_deleted");
    expect(await stage.whoKnows(email, "Quimby")).toEqual([]);
    // Nobody is there who could get the points that this order brings.
    expect(await everybodysPoints()).toBe(0);
  });

  it("the window of their bank is still open: that question leads nowhere, and nothing is charged", async () => {
    const { email, browser } = await stage.customer("Dana Quimby");
    const one = await begin(browser);
    expect((await press(browser, one, BANK_ASKS)).body).toMatchObject({ status: "bank_asks" });
    expect((await leave(browser)).status).toBe(200);
    stage.outside.payments.finish("pi_1", "paid");
    await stage.settle();
    expect(charged()).toEqual([]);
    expect(await ordersNow()).toEqual([]);
    expect((await stage.mailsTo(email)).at(-1)).toBe("account_deleted");
    expect(await stage.whoKnows(email, "Quimby")).toEqual([]);
  });

  it("they had paid, and we had not heard: it is an order like the others, and arrives", async () => {
    const { email, browser } = await stage.customer("Dana Quimby");
    const one = await begin(browser);
    stage.outside.payments.breaks = true;
    expect((await press(browser, one, GOOD)).status).toBe(503);
    stage.outside.payments.breaks = false;
    stage.problems.length = 0;
    expect((await leave(browser)).status).toBe(200);
    expect(charged()).toEqual([one.total]);
    const [order] = await ordersNow();
    expect(order).toMatchObject({ status: "placed", email });
    await stage.given.until({ number: order?.number ?? "", status: "handed_over" });
    expect(await stage.mailsTo(email)).toEqual(expect.arrayContaining(["receipt", "ready", "picked_up"]));
    await stage.given.clock({ days: 16 });
    expect(await stage.whoKnows(email, "Quimby")).toEqual([]);
  });

  it("another window begins something in the same moment: nothing is left that belongs to nobody", async () => {
    const v = await sizeOf(GUJI);
    const body = {
      lines: [
        { variantId: v.id, grind: "whole_bean" as const, quantity: 1, from: "roast" as const, saw: null },
      ],
      shops: [{ roasteryId: v.shop, get: "pickup" as const }],
      name: "Dana Quimby",
      address: null,
    };
    const home = { recipient: "Dana Quimby", street: "2718 W Palmer St", city: "Chicago", region: "IL" };
    const heard = new Set<string>();
    for (let n = 0; n < 12; n++) {
      const { browser } = await stage.customer(`Dana Quimby ${n}`);
      const window = async (ask: () => Promise<Answer<unknown>>) => {
        await new Promise((done) => setTimeout(done, n));
        const { status, code, details } = await ask();
        heard.add([status, code, details.field].filter(Boolean).join(" "));
      };
      await Promise.all([
        window(() => browser.ask(startCheckout, { body })),
        window(() =>
          browser.ask(saveAddress, {
            body: { id: null, ...home, postalCode: "60647", overruled: true, isDefault: true },
          }),
        ),
        // It begins again when the other window was faster.
        expect(leave(browser)).resolves.toMatchObject({ status: 200 }),
      ]);
    }
    // They were in time, or they are asked to sign in again. Without an account a checkout needs an email.
    const fine = ["200", "401 sign_in", "400 invalid_request email"];
    expect([...heard].filter((what) => !fine.includes(what))).toEqual([]);
    expect(await stage.whoKnows("Quimby", "2718 W Palmer")).toEqual([]);
  });

  it("their bank is still thinking: not now, and nobody pays for something that is gone", async () => {
    const { browser } = await stage.customer("Dana Quimby");
    const one = await begin(browser);
    expect((await press(browser, one, BANK_THINKS)).body).toMatchObject({ status: "working" });
    expect(await leave(browser)).toMatchObject({
      status: 409,
      code: "changed_meanwhile",
      details: { why: "still_paying" },
    });
    stage.outside.payments.finish("pi_1", "paid");
    await stage.settle();
    expect(await browser.call(getCheckout, { params: { id: one.id } })).toMatchObject({
      state: { is: "paid" },
    });
    expect((await leave(browser)).status).toBe(200);
    expect(await ordersNow()).toHaveLength(1);
  });

  it("a regular order is being charged in this very moment: not now, and it arrives like the others", async () => {
    const { email, browser } = await stage.customer("Dana Quimby");
    await browser.call(openCardFields, { query: { kept: "1" } });
    const regular = await begin(browser, { everyWeeks: 2 });
    expect((await press(browser, regular, GOOD)).body).toMatchObject({ status: "paid" });
    await stage.settle();
    expect((await browser.call(listRegularOrders, {})).regular).toHaveLength(1);
    const [first] = await ordersNow();
    await stage.given.until({ number: first?.number ?? "", status: "handed_over" });
    await stage.given.clock({ to: "2027-04-28T13:01:00Z" });
    expect(stage.outside.payments.setAsideNow).toHaveLength(1);

    // Orders close, and the money that the bank kept ready is taken.
    stage.outside.payments.takesMs = 300;
    const closing = stage.given.clock({ to: "2027-04-29T23:01:00Z" });
    await until(async () => (await ordersPaying()) === 1);
    expect(await leave(browser)).toMatchObject({ status: 409, details: { why: "still_paying" } });
    await closing;
    stage.outside.payments.takesMs = 0;
    expect(charged()).toHaveLength(2);

    expect((await leave(browser)).status).toBe(200);
    const [second] = await ordersNow();
    await stage.given.until({ number: second?.number ?? "", status: "handed_over" });
    await stage.given.clock({ days: 16 });
    expect(charged()).toHaveLength(2);
    expect(await stage.whoKnows(email, "Quimby")).toEqual([]);
  });
  const ordersPaying = async () =>
    (
      await sql<{
        n: number;
      }>`select count(*)::int as n from checkout where paying_since is not null`.execute(stage.world.db)
    ).rows[0]?.n;
  const until = async (is: () => Promise<boolean>) => {
    for (let i = 0; i < 200 && !(await is()); i++) await new Promise((done) => setTimeout(done, 10));
  };

  it("a box came back and went out to another address: both are forgotten", async () => {
    const { email, browser } = await stage.customer("Dana Quimby");
    const { number } = await stage.given.order({
      email,
      name: "Dana Quimby",
      lines: [{ coffee: PINK }],
      ship: ["cedar-and-sons"],
      address: { street: "1200 W Addison St", postalCode: "60613" },
    });
    await stage.given.until({ number, status: "shipped" });
    await stage.given.box({ number, what: "returning", note: "The address is not complete" });
    const { shipInstead } = await browser.call(getOrder, { params: { number } });
    const address = {
      recipient: "Dana Quimby",
      street: "1500 N Wells St",
      unit: "Apt 4",
      city: "Chicago",
      region: "IL",
      postalCode: "60610",
    };
    await browser.call(payPostage, {
      params: { number },
      body: { address, cardToken: GOOD, totalCents: shipInstead?.cents ?? 0 },
    });
    await stage.settle();
    await stage.given.box({ number, what: "returned" });
    await stage.given.until({ number, status: "delivered" });
    expect((await stage.whoKnows("1500 N Wells", "1200 W Addison")).length).toBeGreaterThan(1);
    await stage.given.clock({ days: 1 });
    expect((await leave(browser)).status).toBe(200);
    await stage.settle();
    expect(await stage.whoKnows(email, "Quimby", "1500 N Wells", "1200 W Addison")).toEqual([]);
  });

  it("a report has no answer yet: the answer still comes, and the money", async () => {
    const { email, browser } = await stage.customer("Dana Quimby");
    const { number } = await stage.given.order({
      email,
      lines: [{ coffee: PINK, quantity: 2 }],
      ship: ["cedar-and-sons"],
    });
    await stage.given.until({ number, status: "delivered" });
    const { next } = await browser.call(reportProblem, {
      params: { number },
      body: { kind: "not_here", wants: "refund", answers: { looked: "yes" } },
    });
    expect(next).toBe("person");
    expect(await browser.call(lookAtLeaving, {})).toMatchObject({ onTheWay: 0, notFinished: 1 });
    expect((await leave(browser)).status).toBe(200);
    // Longer than 14 days, and nobody has looked at it. It is not forgotten.
    await stage.given.clock({ days: 20 });
    expect(await stage.mailsTo(email)).not.toContain("account_deleted");
    await stage.given.weDecide({ number, does: "refund", pays: "platform" });
    expect(stage.outside.payments.refunds).toHaveLength(1);
    expect((await stage.mailsTo(email)).at(-1)).toBe("refund");
    await stage.given.clock({ days: 16 });
    expect((await stage.mailsTo(email)).at(-1)).toBe("account_deleted");
    expect(await stage.whoKnows(email, "Quimby")).toEqual([]);
  });

  it("somebody whom we have stopped stays stopped, and only a fingerprint of the address is left", async () => {
    const { email, browser } = await stage.customer("Dana Quimby");
    const mike = await stage.us("mike");
    const [person] = (await mike.call(findCustomers, { query: { q: email } })).people;
    const params = { id: person?.id ?? "" };
    await mike.call(doForCustomer, { params, body: { what: "stop", because: "Orders and never comes" } });
    expect((await leave(browser)).status).toBe(200);
    await stage.settle();
    expect(await stage.whoKnows(email, "Quimby")).toEqual([]);

    // The same address in the next minute, with a new account.
    const { person: again } = await stage.given.signedIn({ email, name: "Dana Quimby" });
    const back = await stage.browser().signIn(again);
    const v = await sizeOf(GUJI);
    const no = await back.ask(startCheckout, {
      body: {
        lines: [{ variantId: v.id, grind: "whole_bean", quantity: 1, from: "roast", saw: null }],
        shops: [{ roasteryId: v.shop, get: "pickup" }],
        name: "Dana Quimby",
        address: null,
      },
    });
    expect(no.details).toMatchObject({ why: "account_stopped" });
    // One of us sees why, and can let them order again.
    const theirs = { id: again.id };
    const seen = await mike.call(getCustomer, { params: theirs });
    expect(seen.stop).toMatchObject({ because: "Orders and never comes" });
    await mike.call(doForCustomer, { params: theirs, body: { what: "resume", because: "She called" } });
    await begin(back);
  });

  it("their bank has to decide about a dispute: we keep what it has to know, and then we forget it", async () => {
    const { email, browser } = await stage.customer("Dana Quimby");
    const one = await begin(browser);
    expect((await press(browser, one, GOOD)).body).toMatchObject({ status: "paid" });
    await stage.settle();
    const number = (await ordersNow())[0]?.number ?? "";
    await stage.given.until({ number, status: "handed_over" });
    const dispute = stage.outside.payments.disputed("pi_1");
    await stage.settle();
    expect(await browser.call(lookAtLeaving, {})).toMatchObject({ onTheWay: 0, notFinished: 1 });
    expect((await leave(browser)).status).toBe(200);

    const mike = await stage.us("mike");
    const id = (await mike.call(listDisputes, { query: {} })).disputes[0]?.id ?? "";
    const text = "The coffee was handed over at the counter.";
    await mike.call(answerDispute, { params: { id }, body: { text } });
    await stage.settle();
    expect(stage.outside.payments.proofs[0]?.proof).toMatchObject({ customerEmail: email });
    await stage.given.clock({ days: 30 });
    expect(await stage.mailsTo(email)).not.toContain("account_deleted");
    stage.outside.payments.bankDecides(dispute, "won");
    await stage.settle();
    await stage.given.clock({ days: 2 });
    expect((await stage.mailsTo(email)).at(-1)).toBe("account_deleted");
    expect(await stage.whoKnows(email, "Quimby")).toEqual([]);
  });

  it("money came back from their bank after they had left: we can still ask where it should go", async () => {
    const { email, browser } = await stage.customer("Dana Quimby");
    const one = await begin(browser);
    // This card takes a payment, and never a refund.
    expect((await press(browser, one, "card_4000000000005126")).body).toMatchObject({ status: "paid" });
    await stage.settle();
    const [order] = await ordersNow();
    const number = order?.number ?? "";
    await stage.given.until({ number, status: "handed_over" });
    await browser.call(reportProblem, {
      params: { number },
      body: { kind: "burnt_or_stale", wants: "refund" },
    });
    expect(await browser.call(lookAtLeaving, {})).toMatchObject({ onTheWay: 0, notFinished: 1 });
    expect((await leave(browser)).status).toBe(200);
    await stage.given.clock({ days: 30 });
    expect(await stage.mailsTo(email)).not.toContain("account_deleted");
    expect(await ordersNow()).toMatchObject([{ number, email }]);
  });
});
