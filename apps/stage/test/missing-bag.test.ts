import {
  answerChoice,
  atCounter,
  cancelRoast,
  getCheckout,
  getCoffee,
  getFriendPickup,
  getOrder,
  getPulse,
  getRoast,
  getShopOrder,
  getToday,
  handOver,
  makeFriendLink,
  markReady,
  markRoasted,
  pay,
  printLabels,
  sayNewTime,
  startCheckout,
} from "@eightblocks/contracts";
import { sql } from "kysely";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { adminUrl, type Browser, type StageForTest, startStage } from "./harness";

// One of two bags cannot be made, and its customer has not said yet what they want instead. Everything else goes on around this question, and the
// money for that bag is never forgotten. Today is Thursday, April 15, 2027.

const shop = "blue-door";
const [GUJI, RWANDA] = [`${shop}/ethiopia-guji-hambela`, `${shop}/rwanda-nyamasheke`];
const TUE = "2027-04-20";
const ROAST_MORNING = { to: `${TUE}T13:20:00Z` };

describe.skipIf(!adminUrl)("a bag that nobody can make", () => {
  let stage: StageForTest;
  let ana: Browser;
  let owen: { readonly email: string; readonly browser: Browser };
  let number = "";
  beforeEach(async () => {
    stage = await startStage();
    const { person } = await stage.given.signedIn({ email: "ana@bluedoorroasters.example" });
    ana = await stage.browser().signIn(person);
    owen = await stage.customer();
    const lines = [{ coffee: GUJI }, { coffee: RWANDA }];
    number = (await stage.given.order({ email: owen.email, name: "Owen Lund", lines })).number;
  });
  afterEach(async () => {
    expect(stage.problems).toEqual([]);
    await stage.close();
  });
  const his = () => owen.browser.call(getOrder, { params: { number } });
  const plan = () => ana.call(getRoast, { params: { shop, on: TUE } });
  const cannot = async (part: string) => {
    const { id, coffees } = await plan();
    const product = coffees.find((c) => c.name.includes(part))?.id ?? "";
    const body = { reason: "green_late" as const, products: [product] };
    return ana.call(cancelRoast, { params: { shop, id }, body });
  };
  const allRoasted = async () =>
    ana.call(markRoasted, { params: { shop, id: (await plan()).id }, body: { products: null } });
  const answer = (option: "refund" | "next_roast") =>
    owen.browser.call(answerChoice, { params: { number }, body: { option } });
  const ready = (...slugs: string[]) =>
    stage.rows(sql`update product_variant v set ready_quantity = 3, ready_roasted_on = '2027-04-13'
      from product p where p.id = v.product_id and p.slug = any (${slugs}) and v.size_label = '12 oz'`);
  const backSoFar = async () => (await his()).refunds.reduce((n, r) => n + r.amountCents, 0);

  it("leaves the roast at once, and nobody can order it for that day anymore", async () => {
    const page = () =>
      stage.browser().call(getCoffee, { params: { shop, coffee: "rwanda-nyamasheke" }, query: {} });
    expect((await page()).roast).toMatchObject({ on: TUE });
    expect(await cannot("Rwanda")).toEqual({ orders: 1 });
    expect((await page()).roast?.on).not.toBe(TUE);
    const { coffees, bagsToPack } = await plan();
    expect(coffees.map((c) => c.name)).toEqual(["Ethiopia Guji Hambela"]);
    // His other bag is roasted as planned, and whoever packs it reads that the order is not complete.
    expect(bagsToPack.map((b) => [b.coffee, b.asked])).toEqual([["Ethiopia Guji Hambela", true]]);
  });

  it("everything is roasted: nobody tells him that the missing one is, and with his answer the rest can go", async () => {
    await stage.given.clock(ROAST_MORNING);
    await cannot("Rwanda");
    expect(await allRoasted()).toEqual({ orders: 0 });
    await stage.given.clock({ minutes: 11 });
    expect(await stage.mailsTo(owen.email)).not.toContain("just_roasted");
    expect(await his()).toMatchObject({
      status: "scheduled",
      choice: { kind: "cannot_make", coffees: ["Rwanda Nyamasheke"], isPart: true },
    });
    const asked = (await stage.given.mails({ to: owen.email })).find((m) => m.template === "cannot_make");
    expect(asked?.subject).toBe("Your Rwanda Nyamasheke missed the roast");
    expect(asked?.text).toContain("The rest of your order comes as planned.");
    // The shop has done its part. It is not asked "Did you roast?", and nothing of it is late.
    await stage.given.clock({ to: `${TUE}T23:30:00Z` });
    expect((await ana.call(getToday, { params: { shop } })).late).toEqual([]);
    await answer("refund");
    expect(await his()).toMatchObject({ status: "roasted", choice: null });
    expect(await backSoFar()).toBeGreaterThan(0);
    expect((await ana.call(getToday, { params: { shop } })).toSetAside.map((l) => l.number)).toEqual([
      number,
    ]);
  });

  it("he waits for the next roast with both, and has one day for them", async () => {
    await stage.given.clock(ROAST_MORNING);
    await cannot("Rwanda");
    await allRoasted();
    await answer("next_roast");
    const { roastOn, status } = await his();
    expect(status).toBe("placed");
    expect(roastOn).not.toBe(TUE);
    const next = await ana.call(getRoast, { params: { shop, on: roastOn ?? "" } });
    expect(next.pack.map((p) => p.coffee)).toEqual(["Rwanda Nyamasheke"]);
    expect(next.bagsToPack.map((b) => b.alsoFrom)).toEqual([TUE]);
  });

  it("he comes before he has answered: he takes what is there, and the money for the other bag goes back", async () => {
    await stage.given.clock(ROAST_MORNING);
    await cannot("Rwanda");
    await allRoasted();
    // A new time for the roast says nothing about the bag that is missing.
    const at = "2027-04-21T18:00:00Z";
    await ana.call(sayNewTime, { params: { shop }, body: { roastOn: null, numbers: [number], at } });
    expect((await his()).choice).toMatchObject({ kind: "cannot_make" });
    await stage.given.clock({ to: "2027-04-21T15:30:00Z" });
    const { choice, money } = await his();
    await ana.call(handOver, { params: { shop, number }, body: { proof: "name" } });
    await stage.settle();
    expect(await his()).toMatchObject({ status: "fulfilled", choice: null });
    expect(await backSoFar()).toBe(choice?.refundCents);
    expect(await backSoFar()).toBeLessThan(money.totalCents);
  });

  it("then the other coffee does not work out either: one answer for both", async () => {
    await stage.given.clock(ROAST_MORNING);
    await cannot("Rwanda");
    await cannot("Guji");
    const { choice, money } = await his();
    expect(choice).toMatchObject({ kind: "cannot_make", refundCents: money.totalCents });
    await answer("refund");
    await stage.settle();
    expect(await his()).toMatchObject({ status: "refunded" });
    expect(await backSoFar()).toBe(money.totalCents);
    expect(await stage.books(number)).toEqual({});
  });

  it("a ready bag was sold, and there is none: nobody else can buy one, and she gets hers from the next roast", async () => {
    await ready("honduras-marcala");
    const marcala = { coffee: `${shop}/honduras-marcala`, from: "shelf" as const };
    const { number: sold } = await stage.given.order({
      email: owen.email,
      name: "Owen Lund",
      lines: [marcala],
    });
    const at = { shop, number: sold };
    const toSetAside = async () => {
      const today = await ana.call(getToday, { params: { shop } });
      const pulse = await ana.call(getPulse, { params: { shop }, body: {} });
      return [...today.toSetAside, ...pulse.toSetAside].filter((l) => l.number === sold).length;
    };
    expect(await toSetAside()).toBe(2);
    await ana.call(atCounter, { params: at, body: { what: "none_left", item: null, because: "not_found" } });
    // Until she has chosen there is nothing to set aside.
    expect(await toSetAside()).toBe(0);
    const page = await stage
      .browser()
      .call(getCoffee, { params: { shop, coffee: "honduras-marcala" }, query: {} });
    expect(page.sizes.every((s) => s.ready === null)).toBe(true);
    const mine = () => owen.browser.call(getOrder, { params: { number: sold } });
    expect((await mine()).choice).toMatchObject({
      kind: "cannot_make",
      options: expect.arrayContaining(["next_roast"]),
    });
    // Whoever picks it up for him does not go there for nothing.
    const { url } = await owen.browser.call(makeFriendLink, { params: { number: sold }, body: {} });
    const token = url.split("/").at(-1) ?? "";
    expect((await stage.browser().call(getFriendPickup, { params: { token } })).state).not.toBe("ready");
    await owen.browser.call(answerChoice, { params: { number: sold }, body: { option: "next_roast" } });
    const after = await mine();
    expect(after).toMatchObject({ status: "placed", choice: null, roastedOn: null });
    expect(after.roastOn).not.toBeNull();
    const next = await ana.call(getRoast, { params: { shop, on: after.roastOn ?? "" } });
    expect(next.pack.map((p) => p.coffee)).toContain("Honduras Marcala");
  });

  it("two people pay for the last bag in the same moment: the second one chooses, and each choice works", async () => {
    await stage.rows(sql`update product_variant v set ready_quantity = 1, ready_roasted_on = '2027-04-13'
      from product p where p.id = v.product_id and p.slug = 'honduras-marcala' and v.size_label = '12 oz'`);
    const size = await stage.world.db
      .selectFrom("product_variant as v")
      .innerJoin("product as p", "p.id", "v.product_id")
      .select(["v.id", "p.roastery_id as shop"])
      .where("p.slug", "=", "honduras-marcala")
      .where("v.size_label", "=", "12 oz")
      .executeTakeFirstOrThrow();
    const { checkoutId, bag } = await owen.browser.call(startCheckout, {
      body: {
        lines: [{ variantId: size.id, grind: "whole_bean", quantity: 1, from: "shelf", saw: null }],
        shops: [{ roasteryId: size.shop, get: "pickup" }],
        email: owen.email,
        name: "Owen Lund",
        address: null,
      },
    });
    const cardToken = "card_4000002500003155";
    const params = { id: checkoutId };
    const pressed = await owen.browser.call(pay, { params, body: { cardToken, totalCents: bag.totalCents } });
    expect(pressed).toMatchObject({ status: "bank_asks" });
    // While his bank asks him, somebody else buys it.
    const lines = [{ coffee: `${shop}/honduras-marcala`, from: "shelf" as const }];
    await stage.given.order({ email: "faster@example.com", name: "Faster", lines });
    const [asks = ""] = stage.outside.payments.waiting();
    stage.outside.payments.finish(asks, "paid");
    await stage.settle();
    const { orders } = await owen.browser.call(getCheckout, { params });
    const his = { number: orders[0]?.number ?? "" };
    const { choice } = await owen.browser.call(getOrder, { params: his });
    expect(choice).toMatchObject({
      kind: "cannot_make",
      shopSays: "The last bag was sold in the same minute.",
      coffees: ["Honduras Marcala"],
      isPart: false,
    });
    expect(choice?.roastOn).not.toBeNull();
    await owen.browser.call(answerChoice, { params: his, body: { option: "next_roast" } });
    expect(await owen.browser.call(getOrder, { params: his })).toMatchObject({
      status: "placed",
      roastOn: choice?.roastOn,
    });
  });

  it("two bags from the shelf, and one is not there: the other one is set aside, and the money for it goes back", async () => {
    await ready("house-espresso", "honduras-marcala");
    const lines = [`${shop}/house-espresso`, `${shop}/honduras-marcala`].map((coffee) => ({
      coffee,
      from: "shelf" as const,
    }));
    const { number: shelf } = await stage.given.order({ email: owen.email, name: "Owen Lund", lines });
    const at = { shop, number: shelf };
    const { items } = await ana.call(getShopOrder, { params: at });
    const body = { what: "none_left" as const, item: items[0]?.id ?? null, because: "not_found" as const };
    await ana.call(atCounter, { params: at, body });
    expect(await ana.call(markReady, { params: { shop }, body: { numbers: [shelf] } })).toMatchObject({
      ready: [shelf],
    });
    await stage.settle();
    const mine = await owen.browser.call(getOrder, { params: { number: shelf } });
    expect(mine).toMatchObject({ status: "ready", choice: null });
    expect(mine.refunds).toHaveLength(1);
  });

  it("nobody can make it, and it goes in the mail all the same: it has a day like every other bag, and nobody forgets it when it comes back", {
    timeout: 60_000,
  }, async () => {
    const dana = await stage.customer();
    const lines = [{ coffee: GUJI }];
    const o = { email: dana.email, name: "Dana Kim", lines, ship: [shop] };
    const one = (await stage.given.order(o)).number;
    const page = () => dana.browser.call(getOrder, { params: { number: one } });
    await stage.given.clock(ROAST_MORNING);
    await stage.given.cannotMake({ number: one });
    expect(await page()).toMatchObject({ choice: { kind: "cannot_make" }, roastedOn: null });
    // Somebody finds one before she has answered.
    await ana.call(printLabels, { params: { shop }, body: { boxes: [{ number: one }] } });
    await stage.settle();
    await stage.given.box({ number: one, what: "scanned", note: "Left Chicago" });
    expect(await page()).toMatchObject({ status: "shipped", choice: null });
    expect((await page()).items[0]?.roastedOn).not.toBeNull();

    await stage.given.box({ number: one, what: "returning", note: "Address not found" });
    await stage.given.clock({ days: 1 });
    await stage.given.box({ number: one, what: "returned", postalCode: "60647", note: "Back at the shop" });
    // She says nothing, so it waits at the shop. Nobody there puts it on the shelf.
    for (let day = 0; day < 4; day++) await stage.given.clock({ days: 1 });
    expect(await page()).toMatchObject({ status: "roasted", get: "pickup" });
    expect((await page()).late).not.toBe("on_time");
    for (let day = 0; day < 12; day++) await stage.given.clock({ days: 1 });
    expect(await page()).toMatchObject({ status: "refunded" });
  });
});
