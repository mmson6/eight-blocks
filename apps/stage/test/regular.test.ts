import {
  askForCopy,
  changeMany,
  changeRegular,
  deleteAccount,
  deleteAddress,
  doForCustomer,
  getCheckout,
  getCoffee,
  getCustomer,
  getOrder,
  getPlace,
  getRegularChoices,
  getRegularOrder,
  getRoast,
  getShopOrder,
  giveNotice,
  keepCard,
  keepTurn,
  listAddresses,
  listCards,
  listRegularOrders,
  lookAtRegular,
  lookAtRegularChange,
  openCardFields,
  openCopy,
  pauseRegular,
  pay,
  payRegularWith,
  removeCard,
  resumeRegular,
  saveAddress,
  savePlace,
  skipTurn,
  soldOutOnce,
  startCheckout,
  stopRegular,
} from "@eightblocks/contracts";
import { sql } from "kysely";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { adminUrl, type Browser, type StageForTest, startStage } from "./harness";

// The same coffee every two weeks (docs/FLOWS.md, situation 37; Web 12.6 and 12.7, 5.49 to 5.51), over HTTP and on a real
// database. Today is Thursday, April 15, 2027, 9:12 am. Cedar & Sons roasts on Fridays, and orders close on Thursday, 6:00 pm.

const PINK = "cedar-and-sons/colombia-pink-bourbon";
const TARRAZU = "cedar-and-sons/costa-rica-tarrazu";
const VISA = "4242424242426411";
const OTHER = "4242424242424242";
const FAILS_LATER = "4000000000000341";
const PALMER = {
  recipient: "Dana Kim",
  street: "2718 W Palmer St",
  unit: "Apt 2",
  city: "Chicago",
  region: "IL",
  postalCode: "60647",
  overruled: false,
  keep: false,
};
/** Eight in the morning of the day before orders close, and that evening. In Chicago it is five hours earlier. */
const TELL = "2027-04-28T13:01:00Z";
const CLOSE = "2027-04-29T23:01:00Z";

describe.skipIf(!adminUrl)("regular orders", () => {
  let stage: StageForTest;
  beforeEach(async () => {
    stage = await startStage();
  });
  afterEach(async () => {
    expect(stage.problems).toEqual([]);
    await stage.close();
  });

  const sizeOf = async (coffee: string) => {
    const [shop = "", slug = ""] = coffee.split("/");
    return stage.world.db
      .selectFrom("product_variant as v")
      .innerJoin("product as p", "p.id", "v.product_id")
      .innerJoin("roastery as r", "r.id", "p.roastery_id")
      .select(["v.id", "p.id as product", "r.id as shop"])
      .where("r.slug", "=", shop)
      .where("p.slug", "=", slug)
      .where("v.size_label", "=", "12 oz")
      .executeTakeFirstOrThrow();
  };
  /** "Start" on 12.6 and the checkout after it: two bags of Pink Bourbon, shipped, every two weeks. */
  const begin = async (
    b: Browser,
    o: { every?: 1 | 2 | 4; card?: string; ship?: boolean; coffee?: string; quantity?: number } = {},
  ) => {
    const v = await sizeOf(o.coffee ?? PINK);
    // The page asks for the card fields first, and with that the person has a number at the payment company.
    await b.call(openCardFields, { query: { kept: "1" } });
    const started = await b.call(startCheckout, {
      body: {
        lines: [{ variantId: v.id, grind: "drip", quantity: o.quantity ?? 2, from: "roast", saw: null }],
        shops: [{ roasteryId: v.shop, get: o.ship === false ? "pickup" : "shipping" }],
        name: "Dana Kim",
        address: o.ship === false ? null : PALMER,
        everyWeeks: o.every ?? 2,
      },
    });
    const answer = await b.call(pay, {
      params: { id: started.checkoutId },
      body: { cardToken: `card_${o.card ?? VISA}`, totalCents: started.bag.totalCents },
    });
    await stage.settle();
    const { regular } = await b.call(listRegularOrders, {});
    return { answer, started, id: regular[0]?.id ?? "", v };
  };
  type Begun = Awaited<ReturnType<typeof begin>>;
  const page = (b: Browser, id: string) => b.call(getRegularOrder, { params: { id } });
  const at = (to: string) => stage.given.clock({ to });
  const orders = async (email: string) =>
    (
      await sql<{ number: string; status: string; total: number; roast_date: string }>`
        select o.number, o.status, o.total_cents as total, o.roast_date::text
        from orders o join auth_user u on u.id = o.user_id
        where u.email = ${email} and o.status <> 'draft' order by o.created_at`.execute(stage.world.db)
    ).rows;
  const mail = async (email: string, template: string) => {
    const found = (await stage.given.mails({ to: email })).find((m) => m.template === template);
    if (!found) throw new Error(`No ${template}`);
    return found;
  };

  it("shows the days and the price before anybody says yes", async () => {
    const v = await sizeOf(PINK);
    const look = await stage
      .browser()
      .call(lookAtRegular, { query: { variantId: v.id, quantity: 2, get: "shipping" } });
    expect(look).toMatchObject({
      coffee: { name: "Colombia Pink Bourbon", shop: { slug: "cedar-and-sons" } },
      rhythms: [1, 2, 4],
      everyWeeks: 2,
      first: { on: "2027-04-16", orderBy: "2027-04-15T23:00:00.000Z" },
      after: ["2027-04-30", "2027-05-14"],
      unitCents: 2100,
      shippingCents: 550,
      eachCents: 4750,
    });
    const weekly = await stage
      .browser()
      .call(lookAtRegular, { query: { variantId: v.id, everyWeeks: 1, get: "pickup" } });
    expect(weekly).toMatchObject({ after: ["2027-04-23", "2027-04-30"], shippingCents: 0, eachCents: 2100 });
  });

  it("begins with an order that is paid now, and says in writing what was agreed", async () => {
    const { email, browser } = await stage.customer();
    const { answer, id } = await begin(browser);
    expect(answer).toMatchObject({ status: "paid" });
    expect(await orders(email)).toMatchObject([{ status: "placed", roast_date: "2027-04-16" }]);
    expect(await page(browser, id)).toMatchObject({
      coffee: { name: "Colombia Pink Bourbon" },
      grind: "drip",
      quantity: 2,
      everyWeeks: 2,
      get: "shipping",
      address: { street: "2718 W Palmer St" },
      eachCents: 4750,
      card: { brand: "visa", last4: "6411" },
      state: { is: "goes_on" },
      turns: [
        {
          day: "2027-04-30",
          on: "2027-04-30",
          state: { is: "planned", until: "2027-04-29T23:00:00.000Z" },
        },
        { day: "2027-05-14", state: { is: "planned", until: null } },
        { day: "2027-05-28", state: { is: "planned" } },
      ],
    });
    // The card and the address are kept, because the next ones need them.
    expect((await browser.call(listCards, {})).cards).toMatchObject([{ last4: "6411" }]);
    expect((await browser.call(listAddresses, {})).addresses).toHaveLength(1);
    const { subject, text } = await mail(email, "regular_started");
    expect(subject).toBe("Colombia Pink Bourbon, every two weeks");
    expect(text).toContain(
      "$47.50 plus tax, charged to this card every two weeks, when orders for that roast close.",
    );
    expect(text).toContain("It goes on until you stop.");
    expect(text).toContain("Fri, Apr 30 and Fri, May 14");
  });

  it("every four weeks is four weeks, although nobody knows the roast of that day when the one before is charged", async () => {
    const v = await sizeOf(PINK);
    const query = { variantId: v.id, everyWeeks: 4 as const, get: "shipping" as const };
    expect(await stage.browser().call(lookAtRegular, { query })).toMatchObject({
      after: ["2027-05-14", "2027-06-11"],
    });
    const { email, browser } = await stage.customer();
    const { id } = await begin(browser, { every: 4 });
    expect((await mail(email, "regular_started")).text).toContain("Fri, May 14 and Fri, Jun 11");
    const turns = async () =>
      (await page(browser, id)).turns.map((t) => [
        t.day,
        t.on,
        "until" in t.state ? t.state.until : undefined,
      ]);
    expect((await turns())[0]).toEqual(["2027-05-14", "2027-05-14", null]);
    // The plan of the shop grows by a day every morning, and after that the turn finds its roast.
    const morning = async (day: string) => {
      await at(`${day}T14:00:00Z`);
      await at(`${day}T15:00:00Z`);
    };
    await morning("2027-04-18");
    expect((await turns())[0]).toEqual(["2027-05-14", "2027-05-14", "2027-05-13T23:00:00.000Z"]);
    await morning("2027-05-12");
    expect((await mail(email, "regular_soon")).text).toContain("We charge Visa ending 6411 on Thu, May 13");
    await at("2027-05-13T23:01:00Z");
    expect((await orders(email)).at(-1)).toMatchObject({ roast_date: "2027-05-14" });
    // The roast of June 11 is not in the plan yet. The one of June 4 is, and it would be a week too early.
    expect((await turns())[0]).toEqual(["2027-06-11", "2027-06-11", null]);
    await morning("2027-05-16");
    expect((await turns())[0]).toEqual(["2027-06-11", "2027-06-11", "2027-06-10T23:00:00.000Z"]);
    await morning("2027-06-09");
    await at("2027-06-10T23:01:00Z");
    expect((await orders(email)).map((o) => o.roast_date)).toEqual([
      "2027-04-16",
      "2027-05-14",
      "2027-06-11",
    ]);
  });

  it("needs an account, one coffee, and a roast", async () => {
    const v = await sizeOf(PINK);
    const body = {
      lines: [{ variantId: v.id, grind: "drip" as const, quantity: 1, from: "roast" as const, saw: null }],
      shops: [{ roasteryId: v.shop, get: "pickup" as const }],
      name: "Sam",
      email: "sam@example.com",
      address: null,
      everyWeeks: 2 as const,
    };
    expect(await stage.browser().ask(startCheckout, { body })).toMatchObject({ code: "sign_in" });
    const { browser } = await stage.customer();
    const two = { ...body, lines: [...body.lines, ...body.lines] };
    expect(await browser.ask(startCheckout, { body: two })).toMatchObject({ code: "invalid_request" });
  });

  it("says it the day before, keeps the money ready, and charges when orders close", async () => {
    const { email, browser } = await stage.customer();
    const { id } = await begin(browser);
    const { payments } = stage.outside;
    await at("2027-04-28T12:50:00Z");
    expect(payments.setAsideNow).toHaveLength(0);
    await at(TELL);
    const soon = await mail(email, "regular_soon");
    expect(soon.subject).toBe("Your Colombia Pink Bourbon roasts on Friday");
    expect(soon.text).toContain("$48.13 on Thursday evening.");
    expect(soon.text).toContain("We charge Visa ending 6411 on Thu, Apr 29 at 6:00 pm.");
    expect(payments.setAsideNow.map((p) => p.amount)).toEqual([4813]);
    expect((await page(browser, id)).turns[0]).toMatchObject({
      state: { is: "set_aside", totalCents: 4813 },
    });
    // The shop sees no order yet, and nothing has moved in the books.
    expect(await orders(email)).toHaveLength(1);

    await at(CLOSE);
    expect(payments.setAsideNow).toHaveLength(0);
    const all = await orders(email);
    expect(all).toMatchObject([{}, { status: "scheduled", total: 4813, roast_date: "2027-04-30" }]);
    expect(await stage.books(all[1]?.number ?? "")).toMatchObject({ stripe_clearing: 4813 });
    expect((await stage.mailsTo(email)).filter((m) => m === "receipt")).toHaveLength(2);
    // Orders have closed in this minute, so the receipt offers no way back.
    expect((await mail(email, "receipt")).text).not.toContain("You can cancel");
    // The next one is planned.
    expect((await page(browser, id)).turns.map((t) => t.day)).toEqual([
      "2027-05-14",
      "2027-05-28",
      "2027-06-11",
    ]);
    // It is on the list that the shop gets when orders close.
    const theo = await stage.given.mails({ to: "theo@cedarandsons.example" });
    expect(theo.filter((m) => m.template === "before_roast").length).toBeGreaterThan(0);
    // And it is a second order for the shop, not a first one.
    const second = await browser.call(getOrder, { params: { number: all[1]?.number ?? "" } });
    expect(second.money.discountCents).toBe(0);
  });

  it("skips one and brings it back, also after the bank was asked", async () => {
    const { email, browser } = await stage.customer();
    const { id } = await begin(browser);
    const skip = (day: string) => browser.call(skipTurn, { params: { id, day } });
    const keep = (day: string) => browser.call(keepTurn, { params: { id, day } });
    await skip("2027-05-28");
    expect((await page(browser, id)).turns.map((t) => [t.day, t.state.is])).toEqual([
      ["2027-04-30", "planned"],
      ["2027-05-14", "planned"],
      ["2027-05-28", "skipped"],
    ]);
    await at(TELL);
    await skip("2027-04-30");
    await stage.settle();
    expect(stage.outside.payments.setAsideNow).toHaveLength(0);
    expect((await page(browser, id)).turns.map((t) => [t.day, t.state.is])).toEqual([
      ["2027-04-30", "skipped"],
      ["2027-05-14", "planned"],
      ["2027-05-28", "skipped"],
    ]);
    await keep("2027-04-30");
    await stage.settle();
    expect((await page(browser, id)).turns[0]).toMatchObject({ day: "2027-04-30", state: { is: "planned" } });
    await stage.given.clock({ minutes: 2 });
    expect((await page(browser, id)).turns[0]).toMatchObject({
      day: "2027-04-30",
      state: { is: "set_aside" },
    });
    expect((await stage.mailsTo(email)).filter((m) => m === "regular_soon")).toHaveLength(2);
    await at(CLOSE);
    // It is an order now, so there is nothing to bring back.
    await keep("2027-04-30");
    expect(await orders(email)).toHaveLength(2);
    // May 28 stays skipped: from May 14 it goes on to June 11.
    await at("2027-05-12T13:01:00Z");
    await at("2027-05-13T23:01:00Z");
    expect(await orders(email)).toHaveLength(3);
    expect((await page(browser, id)).turns.map((t) => [t.day, t.state.is]).slice(0, 2)).toEqual([
      ["2027-05-28", "skipped"],
      ["2027-06-11", "planned"],
    ]);
  });

  it("asks for another card when the bank says no, and the coffee keeps its place", async () => {
    const { email, browser } = await stage.customer();
    const { id } = await begin(browser, { card: FAILS_LATER });
    await at(TELL);
    const no = await mail(email, "regular_no_card");
    expect(no.text).toContain("Your bank said no to $48.13.");
    expect(no.text).toContain("until Thu, Apr 29, 6:00 pm");
    expect((await page(browser, id)).turns[0]).toMatchObject({
      state: { is: "card_failed", totalCents: 4813 },
    });
    const kept = await browser.call(keepCard, { body: { cardToken: `card_${OTHER}` } });
    expect(kept).toMatchObject({ status: "kept", cardId: `pm_${OTHER}` });
    expect(await browser.call(payRegularWith, { params: { id }, body: { cardId: `pm_${OTHER}` } })).toEqual({
      bank: "set_aside",
    });
    expect(await page(browser, id)).toMatchObject({
      card: { last4: "4242" },
      turns: [{ state: { is: "set_aside" } }, {}, {}],
    });
    await at(CLOSE);
    expect(await orders(email)).toHaveLength(2);
    expect(await browser.call(keepCard, { body: { cardToken: "card_4000000000000002" } })).toMatchObject({
      status: "declined",
    });
  });

  it("charges nothing without a card that works, and after three times it waits", async () => {
    const { email, browser } = await stage.customer();
    const { id } = await begin(browser, { card: FAILS_LATER, every: 1 });
    for (const day of ["2027-04-22", "2027-04-29", "2027-05-06"]) {
      const eve = new Date(`${day}T13:01:00Z`);
      await at(new Date(eve.getTime() - 86_400_000).toISOString());
      await at(`${day}T23:01:00Z`);
    }
    expect(await orders(email)).toHaveLength(1);
    const mails = (await stage.mailsTo(email)).filter((m) => m.startsWith("regular_"));
    expect(mails).toEqual([
      "regular_started",
      "regular_no_card",
      "regular_skipped",
      "regular_no_card",
      "regular_skipped",
      "regular_no_card",
      "regular_skipped",
    ]);
    expect((await mail(email, "regular_skipped")).subject).toBe("Colombia Pink Bourbon waits for a card");
    expect(await page(browser, id)).toMatchObject({
      state: { is: "waits_for_card" },
      turns: [],
    });
    await browser.call(keepCard, { body: { cardToken: `card_${OTHER}` } });
    await browser.call(payRegularWith, { params: { id }, body: { cardId: `pm_${OTHER}` } });
    expect(await page(browser, id)).toMatchObject({
      state: { is: "goes_on" },
      turns: [{ day: "2027-05-14" }, {}, {}],
    });
  });

  it("changes to another coffee, grind and rhythm, and says the price first", async () => {
    const { browser } = await stage.customer();
    const { id } = await begin(browser);
    const [address] = (await browser.call(listAddresses, {})).addresses;
    const { coffees } = await browser.call(getRegularChoices, { params: { id } });
    const other = coffees.find((c) => c.name === "Costa Rica Tarrazú");
    expect(coffees.length).toBeGreaterThan(2);
    const wish = {
      variantId: other?.sizes[0]?.variantId ?? "",
      grind: "espresso",
      quantity: 1,
      everyWeeks: 1 as const,
      get: "shipping" as const,
      addressId: address?.id ?? null,
    };
    const { eachCents } = await browser.call(lookAtRegularChange, { params: { id }, body: wish });
    const wrong = { params: { id }, body: { ...wish, eachCents: eachCents - 100 } };
    expect(await browser.ask(changeRegular, wrong)).toMatchObject({
      code: "total_changed",
      details: { eachCents },
    });
    expect(await browser.call(changeRegular, { params: { id }, body: { ...wish, eachCents } })).toEqual({
      bank: "nothing",
    });
    expect(await page(browser, id)).toMatchObject({
      coffee: { name: "Costa Rica Tarrazú" },
      grind: "espresso",
      quantity: 1,
      everyWeeks: 1,
      eachCents,
      // The next one stays on its day, and from there it is every week.
      turns: [{ day: "2027-04-30" }, { day: "2027-05-07" }, { day: "2027-05-14" }],
    });
    // Changed after the bank was asked: it is asked again, for the new amount.
    await at(TELL);
    const pickup = { ...wish, get: "pickup" as const, addressId: null };
    const now = await browser.call(lookAtRegularChange, { params: { id }, body: pickup });
    expect(
      await browser.call(changeRegular, { params: { id }, body: { ...pickup, eachCents: now.eachCents } }),
    ).toEqual({ bank: "set_aside" });
    await stage.settle();
    expect(stage.outside.payments.setAsideNow).toHaveLength(1);
    expect(eachCents - now.eachCents).toBeGreaterThan(0);
  });

  it("takes a higher price only after it was said once", async () => {
    const { email, browser } = await stage.customer();
    const { id, v } = await begin(browser);
    const amount = async () => {
      const state = (await page(browser, id)).turns[0]?.state;
      return state && "totalCents" in state ? state.totalCents : null;
    };
    const price = (cents: number) =>
      stage.world.db
        .updateTable("product_variant")
        .set({ price_cents: cents })
        .where("id", "=", v.id)
        .execute();
    await price(2300);
    await at(TELL);
    expect((await mail(email, "regular_soon")).text).toContain("From the next one on it is $51.50 plus tax");
    expect(await amount()).toBe(4813);
    await at(CLOSE);
    await at("2027-05-12T13:01:00Z");
    expect(await amount()).toBeGreaterThan(5150);
    expect((await mail(email, "regular_soon")).text).not.toContain("From the next one on");
    // A lower one counts at once.
    await at("2027-05-13T23:01:00Z");
    await price(1900);
    await at("2027-05-26T13:01:00Z");
    expect(await amount()).toBeLessThan(4813);
  });

  describe("something changes before the next one", () => {
    let dana: Browser;
    let email: string;
    const there = { params: { shop: "cedar-and-sons" } };
    const costs = (cents: number) => async (o: Begun) =>
      void (await stage.world.db
        .updateTable("product_variant")
        .set({ price_cents: cents })
        .where("id", "=", o.v.id)
        .execute());
    const neverFree = async () => {
      const theo = await stage.team("theo");
      const { hours } = await theo.call(getPlace, there);
      await theo.call(savePlace, { ...there, body: { hours, note: null, freeFromCents: null } });
    };
    const lives = (street: string, city: string, region: string, postalCode: string) => async () => {
      const [a] = (await dana.call(listAddresses, {})).addresses;
      const to = { recipient: "Dana Kim", street, unit: null, city, region, postalCode };
      await dana.call(saveAddress, { body: { ...to, id: a?.id ?? null, isDefault: true, overruled: true } });
    };
    const another = async (o: Begun) => {
      await dana.call(keepCard, { body: { cardToken: `card_${OTHER}` } });
      await dana.call(payRegularWith, { params: { id: o.id }, body: { cardId: `pm_${OTHER}` } });
    };
    const skipsAndUndoes = async (o: Begun) => {
      for (const step of [skipTurn, keepTurn])
        await dana.call(step, { params: { id: o.id, day: "2027-04-30" } });
    };
    const noDrip = async (o: Begun) => {
      const theo = await stage.team("theo");
      const change = { what: "grinds" as const, grinds: ["whole_bean" as const] };
      await theo.call(changeMany, { ...there, body: { ids: [o.v.product], change, look: false } });
    };
    const soldOut = async (o: Begun) => {
      const theo = await stage.team("theo");
      await theo.call(soldOutOnce, { params: { ...there.params, id: o.v.product } });
    };
    const nothing = async () => {};

    it.each<
      [
        string,
        bags: number,
        before: (o: Begun) => Promise<void>,
        said: (o: Begun) => Promise<void>,
        /** What it costs with tax, and the one after it without. Or the letter that says why it does not come. */
        next: readonly [now: number, after: number] | string,
      ]
    >([
      ["the shop ends its free shipping: this one is still free", 3, neverFree, nothing, [6395, 7190]],
      [
        "a higher price makes boxes free: the old price still counts, and the free box at once",
        2,
        costs(2600),
        nothing,
        [4263, 5200],
      ],
      [
        "a higher price, and then another card: this one costs what the letter said",
        2,
        costs(2300),
        another,
        [4813, 5150],
      ],
      ["a higher price, and then “Skip” and “Undo”: the same", 2, costs(2300), skipsAndUndoes, [4813, 5150]],
      ["the shop does not grind it so anymore: it waits", 2, noDrip, nothing, "regular_waits"],
      [
        "they live where nobody mails coffee: it waits",
        2,
        lives("350 5th Ave", "New York", "NY", "10118"),
        nothing,
        "regular_waits",
      ],
      ["sold out for that roast, and the money is set aside already", 2, nothing, soldOut, "regular_skipped"],
    ])("%s", async (_, quantity, before, said, next) => {
      ({ email, browser: dana } = await stage.customer());
      const begun = await begin(dana, { quantity });
      await before(begun);
      await at(TELL);
      await said(begun);
      await stage.given.clock({ minutes: 2 });
      await at(CLOSE);
      const [, second] = await orders(email);
      if (typeof next === "string") {
        expect(second).toBeUndefined();
        expect(await stage.mailsTo(email)).toContain(next);
      } else expect([second?.total, (await page(dana, begun.id)).eachCents]).toEqual(next);
    });

    it("the card fails when a letter would have named a higher price: nobody has said it, so it does not count yet", async () => {
      ({ email, browser: dana } = await stage.customer());
      const begun = await begin(dana, { card: FAILS_LATER });
      await costs(2300)(begun);
      await at(TELL);
      await at(CLOSE);
      await another(begun);
      for (const to of ["2027-05-12T13:01:00Z", "2027-05-13T23:01:00Z"]) await at(to);
      expect((await orders(email)).at(-1)?.total).toBe(4813);
      expect((await mail(email, "regular_soon")).text).toContain("From the next one on it is $51.50");
    });

    it("another address after the amount was named: the box goes there, too", async () => {
      ({ browser: dana } = await stage.customer());
      const { id } = await begin(dana);
      await at(TELL);
      await lives("1550 N Damen Ave", "Chicago", "IL", "60622")();
      await stage.given.clock({ minutes: 2 });
      await at(CLOSE);
      const { onItsWay } = await page(dana, id);
      const order = await dana.call(getOrder, { params: { number: onItsWay ?? "" } });
      expect(order.shipTo?.street).toBe("1550 N Damen Ave");
    });
  });

  it("pauses, goes on by itself, and stops with one more tap", async () => {
    const { email, browser } = await stage.customer();
    const { id } = await begin(browser);
    await browser.call(pauseRegular, { params: { id }, body: { weeks: 4 } });
    expect(await page(browser, id)).toMatchObject({
      state: { is: "paused", until: "2027-05-28" },
      turns: [],
    });
    await at("2027-05-20T18:00:00Z");
    expect(await orders(email)).toHaveLength(1);
    await at("2027-05-24T13:11:00Z");
    expect((await mail(email, "regular_goes_on")).text).toContain(
      "It goes on with the roast on Fri, May 28.",
    );
    expect(await page(browser, id)).toMatchObject({
      state: { is: "goes_on" },
      turns: [{ day: "2027-05-28" }, {}, {}],
    });

    await browser.call(pauseRegular, { params: { id }, body: { weeks: null } });
    await at("2027-07-01T18:00:00Z");
    expect((await page(browser, id)).state.is).toBe("paused");
    await browser.call(resumeRegular, { params: { id } });
    expect((await page(browser, id)).turns[0]?.day).toBe("2027-07-09");

    await at("2027-07-07T13:01:00Z");
    expect(stage.outside.payments.setAsideNow).toHaveLength(1);
    await browser.call(stopRegular, { params: { id } });
    await stage.settle();
    expect(stage.outside.payments.setAsideNow).toHaveLength(0);
    expect((await browser.call(listRegularOrders, {})).regular).toEqual([]);
    expect((await mail(email, "regular_stopped")).text).toContain("Stopped. No more charges.");
    await at("2027-07-08T23:05:00Z");
    expect(await orders(email)).toHaveLength(1);
  });

  it("follows a roast that moves, skips a break, and waits when the coffee is gone", async () => {
    const { email, browser } = await stage.customer();
    const { id, v } = await begin(browser);
    // The shop has a day off on Friday, April 30, and roasts on Saturday instead.
    await sql`update roast set roast_on = '2027-05-01', cutoff_at = '2027-04-30T23:00:00Z',
        pickup_from = '2027-05-02T15:00:00Z', boxes_leave_at = '2027-05-02T22:00:00Z'
      where roastery_id = ${v.shop} and roast_on = '2027-04-30'`.execute(stage.world.db);
    await stage.given.clock({ minutes: 11 });
    expect((await page(browser, id)).turns[0]).toMatchObject({ day: "2027-04-30", on: "2027-05-01" });
    await at("2027-04-29T13:01:00Z");
    await at("2027-04-30T23:01:00Z");
    expect((await orders(email)).map((o) => o.roast_date)).toEqual(["2027-04-16", "2027-05-01"]);

    // Sold out for now: this one is skipped, and nothing is swapped.
    await sql`update product set sale_state = 'sold_out' where id = ${v.product}`.execute(stage.world.db);
    await at("2027-05-12T13:01:00Z");
    expect((await mail(email, "regular_skipped")).text).toContain("We never swap a coffee without asking");
    expect((await page(browser, id)).turns[0]?.day).toBe("2027-05-28");

    // The shop takes a break. Its days are no promise then, and the page says until when.
    await stage.given.pause({ shop: "cedar-and-sons", until: "2027-05-30", why: "vacation" });
    expect(await page(browser, id)).toMatchObject({
      state: { is: "shop_is_away", until: "2027-05-30" },
    });
    await stage.given.change({
      table: "roastery",
      where: { slug: "cedar-and-sons" },
      set: { status: "active", paused_at: null, paused_until: null },
    });

    // Over for the season: it waits until they pick another one.
    await sql`update product set sale_state = 'season_over' where id = ${v.product}`.execute(stage.world.db);
    await at("2027-05-26T13:01:00Z");
    expect((await mail(email, "regular_waits")).subject).toBe("Colombia Pink Bourbon is over");
    expect(await page(browser, id)).toMatchObject({
      state: { is: "coffee_is_over", waits: true },
    });
    const { coffees } = await browser.call(getRegularChoices, { params: { id } });
    expect(coffees.map((c) => c.name)).not.toContain("Colombia Pink Bourbon");
    const [address] = (await browser.call(listAddresses, {})).addresses;
    const body = {
      variantId: (await sizeOf(TARRAZU)).id,
      grind: "drip",
      quantity: 1,
      everyWeeks: 2 as const,
      get: "shipping" as const,
      addressId: address?.id ?? null,
    };
    const { eachCents } = await browser.call(lookAtRegularChange, { params: { id }, body });
    await browser.call(changeRegular, { params: { id }, body: { ...body, eachCents } });
    expect((await page(browser, id)).state.is).toBe("goes_on");
  });

  it("the shop stops mailing: a regular box waits for a word, and does not become a bag at the counter", async () => {
    const { email, browser } = await stage.customer();
    const { id, v } = await begin(browser);
    const theo = await stage.team("theo");
    const there = { params: { shop: "cedar-and-sons" } };
    expect((await theo.call(getPlace, there)).regular).toEqual({ pickup: 0, shipping: 1 });

    // We have named the amount for Friday, so this box still leaves. The one after it cannot.
    await at(TELL);
    await theo.call(savePlace, { ...there, body: { ships: false } });
    expect(await page(browser, id)).toMatchObject({
      state: { is: "way_is_over", waits: false, yours: "2027-04-30" },
      turns: [{ state: { is: "set_aside" } }, {}, {}],
    });
    await at(CLOSE);
    expect((await orders(email)).map((o) => [o.roast_date, o.total])).toEqual([
      ["2027-04-16", 4513],
      ["2027-04-30", 4813],
    ]);
    await stage.given.clock({ minutes: 11 });
    await at("2027-05-12T13:01:00Z");
    const waits = await mail(email, "regular_waits");
    expect(waits.subject).toBe("Cedar & Sons Coffee does not mail coffee anymore");
    expect(waits.text).toContain("Nothing is charged while it does.");
    expect(waits.text).toContain("Pick it up instead");
    expect(stage.outside.payments.setAsideNow).toHaveLength(0);
    expect(await page(browser, id)).toMatchObject({
      state: { is: "way_is_over", waits: true },
      turns: [],
    });
    expect((await browser.call(listRegularOrders, {})).regular).toMatchObject([
      { get: "shipping", state: { is: "way_is_over" }, next: null },
    ]);
    expect((await theo.call(getPlace, there)).regular).toEqual({ pickup: 0, shipping: 0 });
    await at("2027-05-13T23:01:00Z");
    expect(await orders(email)).toHaveLength(2);

    // It cannot simply go on. They pick it up from now on, and with that it does.
    expect(await browser.ask(resumeRegular, { params: { id } })).toMatchObject({ code: "changed_meanwhile" });
    expect((await browser.call(getRegularChoices, { params: { id } })).ways).toEqual(["pickup"]);
    const wish = { variantId: v.id, grind: "drip", quantity: 2, everyWeeks: 2 as const, addressId: null };
    const [address] = (await browser.call(listAddresses, {})).addresses;
    const boxed = { ...wish, get: "shipping" as const, addressId: address?.id ?? null };
    expect(await browser.ask(lookAtRegularChange, { params: { id }, body: boxed })).toMatchObject({
      code: "changed_meanwhile",
    });
    const body = { ...wish, get: "pickup" as const };
    const { eachCents } = await browser.call(lookAtRegularChange, { params: { id }, body });
    expect(eachCents).toBe(4200);
    await browser.call(changeRegular, { params: { id }, body: { ...body, eachCents } });
    expect(await page(browser, id)).toMatchObject({
      state: { is: "goes_on" },
      get: "pickup",
      turns: [{ day: "2027-05-28", state: { is: "planned" } }, {}, {}],
    });
  });

  it("a break after the money was set aside: nothing is charged, and the next one is named after it", async () => {
    const { email, browser } = await stage.customer();
    const { id } = await begin(browser);
    const list = async () => (await browser.call(listRegularOrders, {})).regular[0];
    await at(TELL);
    expect((await page(browser, id)).turns[0]).toMatchObject({
      day: "2027-04-30",
      state: { is: "set_aside" },
    });
    await stage.given.pause({ shop: "cedar-and-sons", until: "2027-05-20", why: "vacation" });
    expect(await list()).toMatchObject({
      state: { is: "shop_is_away", until: "2027-05-20" },
      next: { on: "2027-05-28", state: { is: "planned" } },
    });
    await at(CLOSE);
    expect((await orders(email)).map((o) => o.roast_date)).toEqual(["2027-04-16"]);
    const letter = (await mail(email, "regular_skipped")).text;
    expect(letter).toContain("Cedar & Sons takes a break");
    // Fri, May 14 lies in the break, too.
    expect(letter).toContain("The next one roasts Fri, May 28.");
  });

  it("ends with the last day of a shop that leaves, and says so before", async () => {
    const { email, browser } = await stage.customer();
    const { id, v } = await begin(browser);
    const theo = await stage.team("theo");
    const body = { removePage: false, sendFiles: false, feedback: null };
    await theo.call(giveNotice, { params: { shop: "cedar-and-sons" }, body });

    // Their last day is Saturday, May 15. Two more turns close before that, and no other day is promised.
    const before = await page(browser, id);
    expect(before.state).toEqual({ is: "shop_leaves", lastDay: "2027-05-15" });
    expect(before.turns.map((t) => t.day)).toEqual(["2027-04-30", "2027-05-14"]);
    // Nobody begins a new one there, not even from a page that was open before.
    const coffee = { shop: "cedar-and-sons", coffee: "colombia-pink-bourbon" };
    expect((await browser.call(getCoffee, { params: coffee, query: {} })).regularly).toBe(false);
    expect((await browser.ask(lookAtRegular, { query: { variantId: v.id, quantity: 1 } })).code).toBe(
      "sold_out",
    );
    const late = await (await stage.customer()).browser.ask(startCheckout, {
      body: {
        lines: [{ variantId: v.id, grind: "drip", quantity: 1, from: "roast", saw: null }],
        shops: [{ roasteryId: v.shop, get: "pickup" }],
        name: "Lee Park",
        address: null,
        everyWeeks: 2,
      },
    });
    expect(late).toMatchObject({ code: "sold_out", details: { why: "leaves" } });

    // The letter before the last one says that it is the last one. The one before does not.
    await at(TELL);
    expect((await mail(email, "regular_soon")).text).not.toContain("This is the last one");
    await at(CLOSE);
    await at("2027-05-12T13:01:00Z");
    const last = (await mail(email, "regular_soon")).text;
    expect(last).toContain("This is the last one");
    expect(last).toContain("Cedar & Sons sells here until Sat, May 15");
    await at("2027-05-13T23:01:00Z");
    expect((await orders(email)).map((o) => o.roast_date)).toEqual([
      "2027-04-16",
      "2027-04-30",
      "2027-05-14",
    ]);
    expect((await page(browser, id)).turns).toEqual([]);

    await at("2027-05-16T15:00:00Z");
    expect((await mail(email, "regular_stopped")).text).toContain("does not sell here anymore");
    expect(await page(browser, id)).toMatchObject({ state: { is: "stopped", shop: "has_left" }, turns: [] });
  }, 60_000);

  it("keeps its place in a roast that fills up", async () => {
    const { browser } = await stage.customer();
    const { v } = await begin(browser);
    await sql`update roast set max_bags = 2 where roastery_id = ${v.shop} and roast_on = '2027-04-30'`.execute(
      stage.world.db,
    );
    const look = await stage.browser().call(lookAtRegular, { query: { variantId: v.id, get: "pickup" } });
    // Both places of April 30 belong to Dana. For somebody new the closest roast is another one.
    expect(look.after[0]).not.toBe("2027-04-30");
    await at(TELL);
    await at(CLOSE);
    expect(
      (
        await sql<{
          n: number;
        }>`select count(*)::int as n from order_choice where kind = 'cannot_make'`.execute(stage.world.db)
      ).rows[0]?.n,
    ).toBe(0);
  });

  it("belongs to one person, and what it needs cannot be thrown away", async () => {
    const { browser } = await stage.customer();
    const { id } = await begin(browser);
    const other = (await stage.customer("Sam Lee")).browser;
    expect(await other.ask(getRegularOrder, { params: { id } })).toMatchObject({ code: "not_found" });
    expect(await other.ask(stopRegular, { params: { id } })).toMatchObject({ code: "not_found" });
    const [address] = (await browser.call(listAddresses, {})).addresses;
    expect(await browser.ask(deleteAddress, { params: { id: address?.id ?? "" } })).toMatchObject({
      details: { why: "regular" },
    });
    expect(await browser.ask(removeCard, { params: { id: `pm_${VISA}` } })).toMatchObject({
      details: { why: "regular" },
    });
    // The same again would be a mistake.
    const v = await sizeOf(PINK);
    const again = {
      body: {
        lines: [{ variantId: v.id, grind: "drip" as const, quantity: 1, from: "roast" as const, saw: null }],
        shops: [{ roasteryId: v.shop, get: "shipping" as const }],
        name: "Dana Kim",
        address: PALMER,
        everyWeeks: 2 as const,
      },
    };
    expect(await browser.ask(startCheckout, again)).toMatchObject({
      details: { why: "goes_on_already", regularId: id },
    });
  });

  it("is seen by the shop and by us, and ends when we stop the account", async () => {
    const { email, browser } = await stage.customer();
    const { id, started } = await begin(browser);
    const regular = { id, everyWeeks: 2 };
    expect(await browser.call(getCheckout, { params: { id: started.checkoutId } })).toMatchObject({
      state: { is: "paid" },
      regular,
    });
    const [{ number } = { number: "" }] = await orders(email);
    expect(await browser.call(getOrder, { params: { number } })).toMatchObject({ regular });

    // The shop sees what is certain now, and what comes when orders close.
    const theo = await stage.team("theo");
    const shop = "cedar-and-sons";
    expect(await theo.call(getShopOrder, { params: { shop, number } })).toMatchObject({ regular: 2 });
    const roast = (on: string) => theo.call(getRoast, { params: { shop, on } });
    expect((await roast("2027-04-16")).regular).toEqual([]);
    expect(await roast("2027-04-30")).toMatchObject({
      regular: [{ name: "Colombia Pink Bourbon", bags: 2 }],
      coffees: [],
    });

    const mike = await stage.us("mike");
    const me = (await stage.world.personBy(email))?.id ?? "";
    const customer = () => mike.call(getCustomer, { params: { id: me } });
    expect((await customer()).regular).toEqual([
      {
        id,
        coffee: "Colombia Pink Bourbon",
        shop: "Cedar & Sons Coffee",
        quantity: 2,
        everyWeeks: 2,
        paused: false,
      },
    ]);
    await mike.call(doForCustomer, {
      params: { id: me },
      body: { what: "stop", because: "Three cards of others" },
    });
    await stage.settle();
    expect((await customer()).regular).toEqual([]);
    expect((await mail(email, "regular_stopped")).text).toContain("No more charges");
    expect((await roast("2027-04-30")).regular).toEqual([]);
  });

  it("is in the copy of somebody's data, with the words they said yes to, also the ones before", async () => {
    const { email, browser } = await stage.customer();
    const { id } = await begin(browser);
    const now = await page(browser, id);
    const wish = {
      variantId: now.variantId,
      grind: now.grind,
      quantity: 1,
      everyWeeks: 4 as const,
      get: "pickup" as const,
      addressId: null,
    };
    await browser.call(changeRegular, { params: { id }, body: { ...wish, eachCents: 2100 } });
    await browser.call(askForCopy, {});
    await stage.settle();
    const token = /account\/copy\/([\w.~-]+)/.exec((await mail(email, "copy_of_data")).text)?.[1] ?? "";
    const { tables } = await browser.call(openCopy, { params: { token } });
    const [row] = tables.find((t) => t.file === "regular-orders")?.rows ?? [];
    expect(row?.slice(0, 8)).toEqual([
      "2027-04-15",
      "Cedar & Sons Coffee",
      "Colombia Pink Bourbon",
      "12 oz",
      "drip",
      1,
      4,
      2100,
    ]);
    expect(row?.at(-1)).toContain("$21.00 plus tax, charged to this card every four weeks");
    const { rows } = await sql<{ terms: { at: string; before: { text: string } } }>`
      select agreed_terms as terms from subscription where id = ${id}`.execute(stage.world.db);
    expect(rows[0]?.terms.at).toBe("2027-04-15T14:12:00.000Z");
    expect(rows[0]?.terms.before.text).toContain("$47.50 plus tax, charged to this card every two weeks");
  });

  it("is offered only for a coffee that is roasted often enough", async () => {
    const coffee = async (path: string) => {
      const [shop = "", slug = ""] = path.split("/");
      return (await stage.browser().call(getCoffee, { params: { shop, coffee: slug }, query: {} })).regularly;
    };
    expect(await coffee(PINK)).toBe(true);
    await sql`update product set sale_state = 'season_over' where slug = 'colombia-pink-bourbon'`.execute(
      stage.world.db,
    );
    expect(await coffee(PINK)).toBe(false);
    await stage.given.pause({ shop: "cedar-and-sons" });
    expect(await coffee(TARRAZU)).toBe(false);
  });

  it("keeps a card whose bank asks first, and uses it for the next one", async () => {
    const { browser } = await stage.customer();
    const { id } = await begin(browser);
    const cardToken = "card_4000002760003184";
    const asked = await browser.call(keepCard, { body: { cardToken } });
    expect(asked).toMatchObject({ status: "bank_asks" });
    const pm = "pm_4000002760003184";
    expect(await browser.ask(payRegularWith, { params: { id }, body: { cardId: pm } })).toMatchObject({
      code: "not_found",
    });
    const secret = asked.status === "bank_asks" ? asked.browserSecret : "";
    await stage.given.bank({ payment: secret.replace(/_secret$/, ""), how: "paid" });
    await browser.call(payRegularWith, { params: { id }, body: { cardId: pm } });
    expect((await page(browser, id)).card).toMatchObject({ id: pm, last4: "3184" });
  });

  it("goes three years after it was stopped, and not before", async () => {
    const { browser } = await stage.customer();
    const { id } = await begin(browser);
    await browser.call(stopRegular, { params: { id } });
    const there = async () =>
      (await sql`select 1 from subscription where id = ${id}`.execute(stage.world.db)).rows.length;
    const stoppedAgo = (years: number) =>
      sql`update subscription set stopped_at = ${new Date(stage.outside.clock.now().getTime() - years * 365.25 * 86_400_000)}
          where id = ${id}`.execute(stage.world.db);
    await stoppedAgo(2.9);
    await stage.app.tidyUp();
    expect(await there()).toBe(1);
    await stoppedAgo(3.1);
    await stage.app.tidyUp();
    expect(await there()).toBe(0);
  });

  it("ends with the account, and the bank lets go", async () => {
    const { browser } = await stage.customer();
    await begin(browser, { ship: false });
    await at(TELL);
    expect(stage.outside.payments.setAsideNow).toHaveLength(1);
    await browser.call(deleteAccount, { body: { because: null } });
    await stage.settle();
    expect(stage.outside.payments.setAsideNow).toHaveLength(0);
    await at(CLOSE);
    expect((await sql`select 1 from subscription`.execute(stage.world.db)).rows).toEqual([]);
  });

  it("the shop changes its hours after the bank was asked: nothing changes, and nobody hears it twice", async () => {
    const { email, browser } = await stage.customer();
    const { id } = await begin(browser);
    await at(TELL);
    const heard = (await stage.mailsTo(email)).length;
    const theo = await stage.team("theo");
    const params = { shop: "cedar-and-sons" };
    const place = await theo.call(getPlace, { params });
    await theo.call(savePlace, {
      params,
      body: { hours: place.hours, note: "Ring the bell.", freeFromCents: place.freeFromCents },
    });
    await stage.given.clock({ minutes: 20 });
    expect(await stage.mailsTo(email)).toHaveLength(heard);
    expect(stage.outside.payments.setAsideNow).toHaveLength(1);
    expect((await page(browser, id)).turns[0]).toMatchObject({
      state: { is: "set_aside" },
      on: "2027-04-30",
    });
    await at(CLOSE);
    expect(await orders(email)).toHaveLength(2);
  });

  it("asks the bank again when it was silent, and never twice", async () => {
    const { email, browser } = await stage.customer();
    const { id } = await begin(browser);
    await stage.given.silent({ who: "payments", on: true });
    await at(TELL);
    expect((await page(browser, id)).turns[0]?.state.is).toBe("planned");
    await stage.given.silent({ who: "payments", on: false });
    await stage.given.clock({ minutes: 6 });
    expect((await page(browser, id)).turns[0]?.state.is).toBe("set_aside");
    expect(stage.outside.payments.setAsideNow).toHaveLength(1);
    // Silent again when orders close: a few minutes later is still in time.
    await stage.given.silent({ who: "payments", on: true });
    await at(CLOSE);
    expect(await orders(email)).toHaveLength(1);
    await stage.given.silent({ who: "payments", on: false });
    await stage.given.clock({ minutes: 6 });
    expect(await orders(email)).toHaveLength(2);
    stage.problems.length = 0;
  });

  it("keeps the list of its own roast open while the bank is silent, for two hours, and no other list", async () => {
    const { email, browser } = await stage.customer();
    const { id } = await begin(browser);
    await at(TELL);
    await stage.given.silent({ who: "payments", on: true });
    await at(CLOSE);
    const open = async () =>
      (
        await sql<{ shop: string }>`
          select s.slug as shop from roast r join roastery s on s.id = r.roastery_id
          where r.status = 'open' and r.cutoff_at <= ${stage.outside.clock.now()}`.execute(stage.world.db)
      ).rows;
    expect(await open()).toEqual([{ shop: "cedar-and-sons" }]);
    // Nobody waits longer than that. The shop has to know what it roasts, and the money goes back to its owner untouched.
    await stage.given.clock({ minutes: 125 });
    expect(await open()).toEqual([]);
    expect((await mail(email, "regular_skipped")).text).toContain("too late");
    expect((await page(browser, id)).turns.map((t) => t.on)).not.toContain("2027-04-30");
    await stage.given.silent({ who: "payments", on: false });
    await stage.given.clock({ minutes: 15 });
    expect(await orders(email)).toHaveLength(1);
    expect(stage.outside.payments.setAsideNow).toEqual([]);
    stage.problems.length = 0;
  });
});
