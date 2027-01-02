import {
  cancelOrder,
  changePoints,
  chooseAfterStop,
  deleteAccount,
  getCheckout,
  getCustomer,
  getOrder,
  getOurPoints,
  getPoints,
  lookAtBag,
  lookAtHandRefund,
  pay,
  refundByHand,
  setOurPoints,
  startCheckout,
  stopEmails,
  takeBackOurPoints,
} from "@eightblocks/contracts";
import { sql } from "kysely";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { adminUrl, type Browser, type StageForTest, startStage } from "./harness";

// Points from the first coffee to the last day (docs/FLOWS.md, part 3; Web 12.1, 12.2, 10.14, 5.52), over HTTP and on a real
// database. Today is Thursday, April 15, 2027, 9:12 am.

const GUJI = "blue-door/ethiopia-guji-hambela";
const PINK = "cedar-and-sons/colombia-pink-bourbon";
const HUEHUE = "north-branch/guatemala-huehuetenango";
const RULES = {
  perDollar: 1,
  forADollar: 50,
  months: 12,
  alsoWithoutFee: false,
  alsoWithDiscount: true,
  forAFriend: 150,
} as const;

describe.skipIf(!adminUrl)("points", () => {
  let stage: StageForTest;
  beforeEach(async () => {
    stage = await startStage();
  });
  afterEach(async () => {
    expect(stage.problems).toEqual([]);
    await stage.close();
  });

  const points = (b: Browser) => b.call(getPoints, {});
  /** Two first orders in one payment: $22.00 and $42.00, each less $3.00. */
  const both = (email: string) =>
    stage.given.order({ email, lines: [{ coffee: GUJI }, { coffee: PINK, quantity: 2 }] });
  const variantOf = async (coffee: string) => {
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
  const bagOf = async (coffee: string, usePoints: boolean) => {
    const v = await variantOf(coffee);
    return {
      lines: [
        { variantId: v.id, grind: "whole_bean" as const, quantity: 1, from: "roast" as const, saw: null },
      ],
      shops: [{ roasteryId: v.shop, get: "pickup" as const, trips: "one" as const }],
      usePoints,
    };
  };
  const begin = async (b: Browser, coffee: string, usePoints = true) =>
    b.call(startCheckout, {
      body: { ...(await bagOf(coffee, usePoints)), name: "Dana Kim", address: null, insteadOf: null },
    });
  const paid = (b: Browser, id: string, totalCents: number, card = "4242424242424242") =>
    b.call(pay, { params: { id }, body: { cardToken: `card_${card}`, totalCents } });

  it("are on the way while the coffee is, and theirs ten minutes after they have it", async () => {
    const { email, browser } = await stage.customer();
    expect(await points(browser)).toMatchObject({ now: 0, coming: 0, rows: [], before: null });
    const order = await both(email);
    expect(await points(browser)).toMatchObject({
      now: 0,
      coming: 58,
      rows: [
        { what: "on_the_way", on: null, shops: ["Blue Door Roasters", "Cedar & Sons Coffee"], points: 58 },
      ],
    });
    const cedar = order.orders.find((o) => o.slug === "cedar-and-sons")?.number ?? "";
    await stage.given.until({ number: cedar, status: "handed_over" });
    // Whoever pressed "Hand over" can still take it back.
    expect((await points(browser)).now).toBe(0);
    await stage.given.clock({ minutes: 11 });
    const after = await points(browser);
    expect(after).toMatchObject({ now: 39, worthCents: 78, coming: 19 });
    expect(after.rows.map((r) => [r.what, r.shops, r.points])).toEqual([
      ["on_the_way", ["Blue Door Roasters"], 19],
      ["earned", ["Cedar & Sons Coffee"], 39],
    ]);
    // The job may run as often as it likes.
    await stage.given.clock({ minutes: 60 });
    expect((await points(browser)).now).toBe(39);
  });

  it("bring nothing where we earn nothing, and the page says why", async () => {
    const { email, browser } = await stage.customer();
    const { number } = await stage.given.order({ email, lines: [{ coffee: HUEHUE }], own: true });
    expect((await points(browser)).coming).toBe(0);
    await stage.given.until({ number: number, status: "handed_over" });
    await stage.given.clock({ minutes: 11 });
    expect((await points(browser)).rows).toMatchObject([
      { what: "through_the_shop", shops: ["North Branch Roasting"], points: 0 },
    ]);
  });

  it("take money off at the checkout, and the shop gets its price all the same", async () => {
    const { email, browser } = await stage.customer();
    await stage.given.points({ email, points: 184 });
    const asked = await browser.call(lookAtBag, { body: await bagOf(PINK, false) });
    // Pink Bourbon is $21.00, and the first order there takes $3.00 off.
    expect(asked.points).toEqual({
      have: 184,
      canUse: 184,
      offCents: 368,
      used: false,
      earns: 18,
      earnsCents: 36,
    });
    const { checkoutId, bag } = await begin(browser, PINK);
    expect(bag.shops[0]?.orders[0]).toMatchObject({ discountCents: 300, points: 184, pointsCents: 368 });
    expect(bag.points).toMatchObject({ used: true, earns: 14 });
    expect(bag.totalCents).toBe(2100 - 300 - 368 + bag.taxCents);
    // The tax stays on the full price while the shop files it, because we pay the rest to the shop.
    expect(bag.taxCents).toBe(asked.taxCents);
    expect(await paid(browser, checkoutId, bag.totalCents)).toMatchObject({ status: "paid" });

    expect(await points(browser)).toMatchObject({ now: 0, coming: 14 });
    const done = await browser.call(getCheckout, { params: { id: checkoutId } });
    const number = done.orders[0]?.number ?? "";
    expect(done.orders[0]).toMatchObject({ points: 184, pointsCents: 368, totalCents: bag.totalCents });
    expect((await browser.call(getOrder, { params: { number } })).money).toMatchObject({
      discountCents: 300,
      points: 184,
      pointsCents: 368,
    });
    const books = await stage.books(number);
    // What the customer had was a debt of ours, and it is paid now.
    expect(books).toMatchObject({
      points_liability: 368,
      promo_expense: 300,
      stripe_clearing: bag.totalCents,
    });
    const receipt = (await stage.given.mails({ to: email })).find((m) => m.template === "receipt");
    expect(receipt?.text).toContain("Points, 184P");
    expect(receipt?.text).toContain("−$3.68");
  });

  it("cannot be spent in two windows", async () => {
    const { email, browser } = await stage.customer();
    await stage.given.points({ email, points: 184 });
    const one = await begin(browser, PINK);
    const two = await begin(browser, HUEHUE);
    // The bank wants to see the first one: the points are held while nobody has paid yet.
    const first = await paid(browser, one.checkoutId, one.bag.totalCents, "4000002500003155");
    expect(first.status).toBe("bank_asks");
    const second = await paid(browser, two.checkoutId, two.bag.totalCents);
    expect(second).toMatchObject({ status: "changed", why: "points" });
    if (second.status !== "changed") return;
    expect(second.bag.points).toMatchObject({ have: 0, canUse: 0 });
    expect(second.bag.totalCents).toBe(two.bag.totalCents + 368);
    // It is said once. Whoever presses again pays the new total.
    expect(await paid(browser, two.checkoutId, second.bag.totalCents)).toMatchObject({ status: "paid" });
    // Nobody finished the first one. Then its points are free again.
    expect((await points(browser)).now).toBe(184);
    await stage.given.clock({ minutes: 40 });
    const again = await browser.call(lookAtBag, { body: await bagOf(GUJI, true) });
    expect(again.points).toMatchObject({ have: 184, canUse: 184 });
  });

  it("come back when an order is cancelled, and nobody without an account can use them", async () => {
    const { email, browser } = await stage.customer();
    await stage.given.points({ email, points: 100 });
    await stage.given.clock({ minutes: 1 });
    const { number } = await stage.given.order({ email, lines: [{ coffee: GUJI }], usePoints: true });
    expect((await points(browser)).now).toBe(0);
    await stage.given.clock({ minutes: 1 });
    await browser.call(cancelOrder, { params: { number } });
    const back = await points(browser);
    expect(back).toMatchObject({ now: 100, coming: 0 });
    expect(back.rows.map((r) => [r.what, r.points])).toEqual([
      ["came_back", 100],
      ["used", -100],
      ["from_us", 100],
    ]);
    expect(await stage.books(number)).toEqual({});

    const guest = await stage.browser().call(lookAtBag, { body: await bagOf(GUJI, true) });
    expect(guest.points).toBeNull();
    expect(guest.shops[0]?.orders[0]?.pointsCents).toBe(0);
  });

  it("come with the new bag when the first one never left the shop", async () => {
    const { email, browser } = await stage.customer();
    const { number } = await stage.given.order({ email, lines: [{ coffee: GUJI }] });
    const { coming } = await points(browser);
    expect(coming).toBeGreaterThan(0);
    await stage.given.until({ number, status: "ready" });
    const { stopId } = await stage.given.stopBatch({
      shop: "blue-door",
      coffee: "ethiopia-guji-hambela",
      roastedOn: "2027-04-20",
      kind: "quality",
      message: "It came out too dark.",
    });
    await browser.call(chooseAfterStop, { params: { number, id: stopId }, body: { option: "new_bag" } });
    await stage.given.clock({ minutes: 30 });
    // Nobody has the coffee yet.
    expect(await points(browser)).toMatchObject({ now: 0, coming });
    const { newBags } = await browser.call(getOrder, { params: { number } });
    await stage.given.until({ number: newBags[0]?.number ?? "", status: "handed_over" });
    await stage.given.clock({ minutes: 11 });
    expect(await points(browser)).toMatchObject({ now: coming, coming: 0 });
  });

  it("go back with the bag that went back, both the used ones and the new ones", async () => {
    const { email, browser } = await stage.customer();
    await stage.given.points({ email, points: 200 });
    // Two bags for $42.00, less $3.00 and $4.00.
    const { number } = await stage.given.order({
      email,
      lines: [{ coffee: PINK, quantity: 2 }],
      usePoints: true,
    });
    await stage.given.until({ number: number, status: "handed_over" });
    await stage.given.clock({ minutes: 11 });
    expect((await points(browser)).now).toBe(35);
    const item = (await browser.call(getOrder, { params: { number } })).items[0]?.id ?? "";
    const mike = await stage.us("mike");
    const body = { why: "other" as const, bags: [{ item, bags: 1 }] };
    const { amountCents } = await mike.call(lookAtHandRefund, { params: { number }, body });
    // $21.00 less half of the $3.00 and half of the $4.00, and its tax.
    expect(amountCents).toBe(2100 - 150 - 200 + 32);
    await mike.call(refundByHand, { params: { number }, body: { ...body, amountCents } });
    // Half of 200 comes back, and half of 35 goes.
    expect((await points(browser)).now).toBe(35 + 100 - 18);
    // The second one takes the rest, to the point.
    const rest = await mike.call(lookAtHandRefund, { params: { number }, body: { why: "other" } });
    await mike.call(refundByHand, {
      params: { number },
      body: { why: "other", amountCents: rest.amountCents },
    });
    const after = await points(browser);
    expect(after).toMatchObject({ now: 200, coming: 0 });
    expect(after.rows.map((r) => r.what)).toContain("refunded");
    expect((await stage.books(number)).points_liability).toBeUndefined();
  });

  it("do not come for a bag whose money went back before they had it, whatever one of us wrote as the reason", async () => {
    const { email, browser } = await stage.customer();
    const { number } = await stage.given.order({ email, lines: [{ coffee: PINK, quantity: 2 }] });
    const item = (await browser.call(getOrder, { params: { number } })).items[0]?.id ?? "";
    const mike = await stage.us("mike");
    const body = { why: "other" as const, bags: [{ item, bags: 1 }] };
    const { amountCents } = await mike.call(lookAtHandRefund, { params: { number }, body });
    await mike.call(refundByHand, { params: { number }, body: { ...body, amountCents } });
    await stage.given.until({ number, status: "handed_over" });
    await stage.given.clock({ minutes: 11 });
    // Half of the 39 for $42.00 less $3.00.
    expect((await points(browser)).now).toBe(19);
  });

  it("end a year after the last order, and we write thirty days before", async () => {
    const { email, browser } = await stage.customer();
    await stage.given.points({ email, points: 184 });
    await stage.given.clock({ to: "2028-03-10T18:00:00Z" });
    expect(await stage.mailsTo(email)).toEqual([]);
    await stage.given.clock({ to: "2028-03-20T18:00:00Z" });
    const [mail] = await stage.given.mails({ to: email });
    expect(mail?.subject).toBe("184 points run out on Apr 15");
    expect(mail?.text).toContain("They are worth $3.68. Any order before then keeps them for another year.");
    expect(await points(browser)).toMatchObject({ now: 184, endsOn: "2028-04-15" });
    await stage.given.clock({ to: "2028-04-14T18:00:00Z" });
    expect((await points(browser)).now).toBe(184);
    await stage.given.clock({ to: "2028-04-16T18:00:00Z" });
    const after = await points(browser);
    expect(after).toMatchObject({ now: 0, endsOn: null });
    expect(after.rows[0]).toMatchObject({ what: "ended", points: -184 });
    expect(await stage.mailsTo(email)).toEqual(["points_end"]);
  });

  it("stay for another year with any order, and nobody writes who does not want to be written to", async () => {
    const { email, browser } = await stage.customer();
    await stage.given.points({ email, points: 184 });
    await stage.given.clock({ to: "2028-03-20T18:00:00Z" });
    const [mail] = await stage.given.mails({ to: email });
    const token = /\/stop\/([^\s"<)]+)/.exec(mail?.html ?? "")?.[1] ?? "";
    await stage.browser().call(stopEmails, { params: { token: decodeURIComponent(token) }, query: {} });
    await stage.given.order({ email, lines: [{ coffee: GUJI }] });
    await stage.given.clock({ to: "2028-04-20T18:00:00Z" });
    expect((await points(browser)).now).toBeGreaterThanOrEqual(184);
    await stage.given.clock({ to: "2029-03-05T18:00:00Z" });
    expect((await stage.mailsTo(email)).filter((m) => m === "points_end")).toHaveLength(1);
  });

  it("wait for a guest who makes an account later", async () => {
    const { number } = await stage.given.order({ email: "sam@example.com", lines: [{ coffee: PINK }] });
    await stage.given.until({ number: number, status: "handed_over" });
    await stage.given.clock({ minutes: 11 });
    const { person } = await stage.given.signedIn({ email: "sam@example.com", name: "Sam" });
    await stage.app.bringGuestOrders({ userId: person.id, email: "sam@example.com" });
    await stage.given.clock({ minutes: 2 });
    const sam = await stage.browser().signIn(person);
    expect(await points(sam)).toMatchObject({ now: 18, coming: 0 });
  });

  it("stand in our books every night as what we owe", async () => {
    const { email } = await stage.customer();
    await stage.given.points({ email, points: 184 });
    const owed = async () =>
      (
        await sql<{ cents: number }>`
          select coalesce(sum(p.amount_cents), 0)::int as cents from posting p join account a on a.id = p.account_id
          where a.code = 'points_liability'`.execute(stage.world.db)
      ).rows[0]?.cents;
    expect(await owed()).toBe(0);
    await stage.given.clock({ days: 1 });
    expect(await owed()).toBe(-368);
    await stage.given.clock({ days: 1 });
    expect(await owed()).toBe(-368);
    // Used in the meantime: the debt is smaller at once, and the night finds nothing to put right.
    await stage.given.order({ email, lines: [{ coffee: PINK }], usePoints: true });
    expect(await owed()).toBe(0);
  });

  it("one of us gives some or takes some, never more than there are, and the log says why", async () => {
    const { email, browser } = await stage.customer();
    const person = await stage.world.personBy(email);
    const params = { id: person?.id ?? "" };
    const mike = await stage.us("mike");
    const give = (n: number) =>
      mike.ask(changePoints, { params, body: { points: n, because: "Sorry about the wait." } });
    expect((await give(50)).body).toEqual({ now: 50 });
    expect((await mike.call(getCustomer, { params })).points).toMatchObject({ now: 50, coming: 0 });
    expect(await points(browser)).toMatchObject({ now: 50, rows: [{ what: "from_us", points: 50 }] });
    const refused = await give(-60);
    expect([refused.status, refused.details]).toEqual([400, { field: "points", have: 50 }]);
    expect((await give(-50)).body).toEqual({ now: 0 });
    // Whoever only answers customers may do this too.
    expect(
      (
        await (
          await stage.us("jamie")
        ).ask(changePoints, { params, body: { points: 5, because: "A thank-you." } })
      ).status,
    ).toBe(200);
  });

  describe("their rules", () => {
    it("begin at once when nobody loses by them", async () => {
      const { email, browser } = await stage.customer();
      await stage.given.points({ email, points: 100 });
      const mike = await stage.us("mike");
      expect(await mike.call(getOurPoints, {})).toMatchObject({
        now: RULES,
        next: null,
        out: { points: 100, worthCents: 200, people: 1 },
      });
      const better = { ...RULES, forADollar: 25 as const, months: 24 };
      expect(await mike.call(setOurPoints, { body: { ...better, from: null } })).toEqual({
        startsOn: "2027-04-15",
        told: 0,
      });
      expect(await points(browser)).toMatchObject({ worthCents: 400, rules: { forADollar: 25, months: 24 } });
      expect((await mike.ask(setOurPoints, { body: { ...better, from: null } })).details).toEqual({
        why: "nothing_changes",
      });
    });

    it("wait thirty days when somebody does, and everybody who has points hears it", async () => {
      const { email, browser } = await stage.customer();
      await stage.customer("Nobody With Points");
      await stage.given.points({ email, points: 100 });
      const mike = await stage.us("mike");
      const worse = { ...RULES, forADollar: 100 as const };
      const tooSoon = await mike.ask(setOurPoints, { body: { ...worse, from: "2027-05-01" } });
      expect([tooSoon.status, tooSoon.details]).toEqual([
        400,
        { field: "from", why: "notice", firstDay: "2027-05-15" },
      ]);
      expect(await mike.call(setOurPoints, { body: { ...worse, from: null } })).toEqual({
        startsOn: "2027-05-15",
        told: 1,
      });
      const [letter] = await stage.given.mails({ to: email });
      expect(letter?.subject).toBe("Points change on May 15");
      expect(letter?.text).toContain("$2.00, then $1.00");
      expect((await points(browser)).worthCents).toBe(200);
      // One at a time.
      expect((await mike.ask(setOurPoints, { body: { ...RULES, months: 6, from: null } })).code).toBe(
        "changed_meanwhile",
      );
      await stage.given.clock({ to: "2027-05-15T06:00:00Z" });
      expect((await points(browser)).worthCents).toBe(100);
    });

    it("can be taken back before their day, and whoever had the letter hears that", async () => {
      const { email } = await stage.customer();
      await stage.given.points({ email, points: 100 });
      const mike = await stage.us("mike");
      await mike.call(setOurPoints, { body: { ...RULES, months: 6, from: null } });
      await stage.settle();
      expect(await mike.call(takeBackOurPoints, { body: { because: "Nobody liked it." } })).toEqual({
        told: 1,
      });
      expect(await stage.mailsTo(email)).toEqual(["points_change", "points_stay"]);
      expect((await mike.call(getOurPoints, {})).next).toBeNull();
      expect((await mike.ask(takeBackOurPoints, { body: { because: "Again." } })).code).toBe(
        "changed_meanwhile",
      );
    });
  });

  it("go with the account", async () => {
    const { email, browser } = await stage.customer();
    await stage.given.points({ email, points: 184 });
    await browser.call(deleteAccount, { body: { because: null } });
    await stage.given.clock({ days: 1 });
    const { rows } = await sql<{
      all: number;
    }>`select coalesce(sum(delta), 0)::int as all from points_ledger`.execute(stage.world.db);
    expect(rows[0]?.all).toBe(0);
  });
});
