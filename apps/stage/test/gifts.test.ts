import {
  answerGift,
  askForCopy,
  askFriendAgain,
  buyItAgain,
  cancelOrder,
  changeOrder,
  chooseAfterStop,
  getGiftCards,
  getOrder,
  getPoints,
  getRoast,
  getShopOrder,
  getStickers,
  giftDays,
  joinCustomers,
  listAddresses,
  listNotes,
  listOrders,
  listShopOrders,
  lookAtGift,
  markRoasted,
  moveRoast,
  openCopy,
  printLabels,
  reopenOurStop,
  startCheckout,
} from "@eightblocks/contracts";
import { sql } from "kysely";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { adminUrl, type Browser, type StageForTest, startStage } from "./harness";

// Coffee for somebody else (docs/FLOWS.md, situation 38; Web 12.9 and 12.12, 5.53), over HTTP and on a real database. Today is
// Thursday, April 15, 2027, 9:12 am. Blue Door roasts on Tuesday, April 20, and orders close on Monday, 6:00 pm.

const GUJI = "blue-door/ethiopia-guji-hambela";
const PINK = "cedar-and-sons/colombia-pink-bourbon";
const MIN = "min@example.com";
const OAK = {
  recipient: "Min Park",
  street: "1417 Oak St",
  unit: "Apt 3",
  city: "Evanston",
  region: "IL",
  postalCode: "60201",
};
const NOTE = "Happy birthday! This one tastes like peach tea.";
/** Orders for the roast of April 20 close, and the one of April 27. In UTC, a minute later. */
const CLOSE = "2027-04-19T23:01:00Z";
const CLOSE_AFTER = "2027-04-26T23:01:00Z";

describe.skipIf(!adminUrl)("a gift", () => {
  let stage: StageForTest;
  beforeEach(async () => {
    stage = await startStage();
  });
  afterEach(async () => {
    expect(stage.problems).toEqual([]);
    await stage.close();
  });

  const give = (
    email: string,
    o: { ask?: string; coffee?: string; quantity?: number; notBefore?: string } = {},
  ) =>
    stage.given.order({
      email,
      lines: [{ coffee: o.coffee ?? GUJI, quantity: o.quantity ?? 1 }],
      gift: { to: "Min Park", note: NOTE, ...(o.ask ? { ask: o.ask } : {}) },
      ...(o.notBefore ? { notBefore: o.notBefore } : {}),
      ...(o.ask ? {} : { address: { street: "1417 Oak St, Apt 3", city: "Evanston", postalCode: "60201" } }),
    });
  const mail = async (to: string, template: string) => {
    const found = (await stage.given.mails({ to })).find((m) => m.template === template);
    if (!found) throw new Error(`No ${template} to ${to}`);
    return found;
  };
  const tokenIn = (text: string) => /\/gift\/([^\s"<)]+)/.exec(text)?.[1] ?? "";
  const token = async (to = MIN) => tokenIn((await mail(to, "gift_ask")).text);
  const look = (t: string, b: Browser = stage.browser()) => b.call(lookAtGift, { params: { token: t } });
  const answer = (t: string, more: object = {}) =>
    stage.browser().ask(answerGift, {
      params: { token: t },
      body: { name: "Min Park", address: { ...OAK, overruled: false }, grind: "drip", ...more },
    });
  const at = (to: string) => stage.given.clock({ to });
  const mine = (b: Browser, number: string) => b.call(getOrder, { params: { number } });
  const shop = { shop: "blue-door" };
  const moves = async (ana: Browser, from: string, on: string) => {
    const { id } = await ana.call(getRoast, { params: { ...shop, on: from } });
    await ana.call(moveRoast, { params: { ...shop, id }, body: { on, reason: "repair" } });
    await stage.settle();
  };

  it("goes to an address that the giver types, and the friend hears nothing before it is there", async () => {
    const dana = await stage.customer();
    const { number } = await give(dana.email);
    expect(await stage.mailsTo(MIN)).toEqual([]);
    const receipt = await mail(dana.email, "receipt");
    expect(receipt.text).toContain("A gift for Min, with your card in the box.");

    expect(await mine(dana.browser, number)).toMatchObject({
      gift: { to: "Min Park", note: NOTE, answeredBy: "giver", asked: null },
      shipTo: { recipient: "Min Park", street: "1417 Oak St, Apt 3" },
    });
    // The address is not one of Dana’s, and the name stays hers.
    expect((await dana.browser.call(listAddresses, {})).addresses).toEqual([]);

    const ana = await stage.team("ana");
    const seen = await ana.call(getShopOrder, { params: { ...shop, number } });
    expect(seen).toMatchObject({
      gift: { from: "Dana Kim", to: "Min Park", note: NOTE },
      customer: { name: "Dana K.", isNew: true },
    });
    const { orders: lines } = await ana.call(listShopOrders, {
      params: shop,
      query: { show: "open", q: "min" },
    });
    expect(lines).toEqual([expect.objectContaining({ number, name: "Min P.", isGift: true })]);
    const bags = await ana.call(getStickers, { params: shop, query: { order: number } });
    expect(JSON.stringify(bags)).toContain("Min P.");
    // The card for the box: the note and who it is from. Not for one that waits, and no price.
    const waiting = await give(dana.email, { ask: "else@example.com" });
    const { cards } = await ana.call(getGiftCards, { params: shop, query: {} });
    expect(cards).toEqual([
      {
        number,
        from: "Dana Kim",
        to: "Min Park",
        note: NOTE,
        coffee: "Ethiopia Guji Hambela",
        roastedOn: "2027-04-20",
        best: { from: "2027-04-27", until: "2027-05-18" },
      },
    ]);
    const none = await ana.call(getGiftCards, { params: shop, query: { order: waiting.number } });
    expect(none.cards).toEqual([]);
    await dana.browser.call(cancelOrder, { params: { number: waiting.number } });

    await stage.given.until({ number, status: "delivered" });
    expect(await stage.mailsTo(MIN)).toEqual([]);
    expect((await mail(dana.email, "delivered")).subject).toBe("Min has your gift");
    expect((await stage.mailsTo(dana.email)).filter((m) => m !== "order_cancelled")).toEqual([
      "receipt",
      "receipt",
      "just_roasted",
      "shipped",
      "delivered",
    ]);
  });

  describe("whose friend says where it goes", () => {
    it("asks, without a price, and nobody but us and the mail learns the street", async () => {
      const dana = await stage.customer();
      const { number } = await give(dana.email, { ask: MIN });
      const letter = await mail(MIN, "gift_ask");
      expect(letter.subject).toBe("Dana sent you coffee");
      // The note waits on the page. Nobody sends words of their own through our mail.
      expect(letter.text).not.toContain(NOTE);
      expect(letter.text).toContain("Dana gave us your email for this gift.");
      expect(letter.text).toContain(
        "A bag of Ethiopia Guji Hambela, roasted for you by Blue Door Roasters on Tue, Apr 20.",
      );
      expect(letter.text).toContain("Please answer by Mon, Apr 19, 6:00 pm");
      expect(`${letter.text}${letter.html}`).not.toMatch(/\$\d/);
      const receipt = await mail(dana.email, "receipt");
      expect(receipt.text).toContain("A gift for Min. We asked where it goes.");

      const t = await token();
      const page = await look(t);
      expect(page).toMatchObject({
        state: { is: "waits_for_address" },
        from: "Dana",
        to: "Min Park",
        note: NOTE,
        coffee: { name: "Ethiopia Guji Hambela", size: "12 oz", quantity: 1 },
        shop: { name: "Blue Door Roasters" },
        roastOn: "2027-04-20",
        answerBy: "2027-04-19T23:00:00.000Z",
        address: null,
        grind: null,
        mayChange: false,
      });
      expect(page.coffee.grinds).toContain("drip");
      expect(JSON.stringify(page)).not.toMatch(/cents|dana@|customer1@/i);

      expect(await mine(dana.browser, number)).toMatchObject({
        state: { is: "waits_for_address" },
        shipTo: null,
        gift: { answeredBy: null, asked: { email: MIN, bounced: false } },
      });
      const { now } = await dana.browser.call(listOrders, { query: {} });
      expect(now).toMatchObject([{ number, giftFor: "Min Park", state: { is: "waits_for_address" } }]);

      // The shop keeps the place, and roasts nothing for it yet.
      const ana = await stage.team("ana");
      const plan = () => ana.call(getRoast, { params: { ...shop, on: "2027-04-20" } });
      const before = await plan();
      expect(before.gifts).toEqual([{ name: "Ethiopia Guji Hambela", bags: 1 }]);

      expect((await answer(t)).status).toBe(200);
      const after = await plan();
      expect(after.gifts).toEqual([]);
      expect(after.orders).toBe(before.orders + 1);
      expect(await look(t)).toMatchObject({
        state: { is: "is_made" },
        mayChange: true,
        grind: "drip",
        address: { street: "1417 Oak St", unit: "Apt 3" },
      });
      expect(await ana.call(getShopOrder, { params: { ...shop, number } })).toMatchObject({
        name: "Min Park",
        town: "Evanston, IL",
        state: { is: "in_a_roast" },
      });

      const seen = await mine(dana.browser, number);
      expect(seen).toMatchObject({
        shipTo: { recipient: "Min Park", city: "Evanston", region: "IL", street: "", unit: null },
        gift: { answeredBy: "friend" },
        items: [{ grind: "drip" }],
      });
      expect(seen.allowed).toContain("cancel");
      expect(seen.allowed).not.toContain("change");
      const told = await mail(dana.email, "order_changed");
      expect(told.subject).toBe("Min said where your gift goes");
      expect(`${told.text}${told.html}${JSON.stringify(seen)}`).not.toContain("Oak");
      const no = await dana.browser.ask(changeOrder, { params: { number }, body: { name: "Dana Lee" } });
      expect([no.status, no.details.why]).toEqual([403, "friend_decides"]);
    });

    it("until orders close they can say it anew, and hear when it is on its way", async () => {
      const dana = await stage.customer();
      const { number } = await give(dana.email, { ask: MIN });
      const t = await token();
      await answer(t);
      expect((await answer(t, { name: "Min & Joon", grind: "espresso" })).status).toBe(200);
      expect(await look(t)).toMatchObject({ grind: "espresso", address: { recipient: "Min & Joon" } });
      // Dana hears the first answer, and nothing about the second.
      expect((await stage.mailsTo(dana.email)).filter((m) => m === "order_changed")).toHaveLength(1);

      await at(CLOSE);
      const late = await answer(t, { grind: "drip" });
      expect([late.status, late.code]).toEqual([409, "too_late"]);
      expect(await look(t)).toMatchObject({ state: { is: "is_made" }, mayChange: false });
      await stage.given.until({ number, status: "shipped" });
      expect(await look(t)).toMatchObject({ state: { is: "on_its_way" } });
      expect((await mail(MIN, "gift_shipped")).subject).toBe("Your coffee from Dana is on its way");
      await stage.given.box({ number, what: "delivered" });
      expect(await look(t)).toMatchObject({ state: { is: "with_them" } });
      expect(await stage.mailsTo(MIN)).toEqual(["gift_ask", "gift_shipped"]);
    });

    it("its roast moved after the label was printed, and they say it anew: the box goes to the new address", async () => {
      const dana = await stage.customer();
      const { number } = await give(dana.email, { ask: MIN });
      const t = await token();
      await answer(t);
      await at("2027-04-20T14:00:00Z");
      const ana = await stage.team("ana");
      const print = { params: shop, body: { boxes: [{ number }] } };
      await ana.call(printLabels, print);
      await stage.settle();
      await moves(ana, "2027-04-20", "2027-04-22");
      const address = { ...OAK, street: "900 Chicago Ave", unit: null, overruled: true };
      expect((await answer(t, { address })).status).toBe(200);
      await at("2027-04-22T14:00:00Z");
      await ana.call(printLabels, print);
      await stage.settle();
      expect(stage.outside.labels.bought.map((l) => [l.to.street, l.cancelled])).toEqual([
        ["1417 Oak St", true],
        ["900 Chicago Ave", false],
      ]);
    });

    it("refuses another state, a street that the mail does not know, and a grind the shop does not have", async () => {
      const dana = await stage.customer();
      await give(dana.email, { ask: MIN });
      const t = await token();
      const far = await answer(t, { address: { ...OAK, region: "WI", overruled: false } });
      expect([far.status, far.code, far.details]).toMatchObject([
        422,
        "does_not_ship_there",
        { region: "WI", shipsTo: ["IL"] },
      ]);
      const unknown = await answer(t, { address: { ...OAK, street: "1 Nowhere St", overruled: false } });
      expect(unknown.code).toBe("address_unclear");
      const sure = await answer(t, { address: { ...OAK, street: "1 Nowhere St", overruled: true } });
      expect(sure.status).toBe(200);
      const dust = await answer(t, { grind: "dust" });
      expect(dust.status).toBe(400);
      expect((await stage.browser().ask(lookAtGift, { params: { token: `${t}x` } })).status).toBe(404);
    });
  });

  describe("without an answer", () => {
    it("waits for the next roast, and asks once more", async () => {
      const dana = await stage.customer();
      const { number } = await give(dana.email, { ask: MIN });
      const first = await token();
      await at(CLOSE);
      expect(await mine(dana.browser, number)).toMatchObject({
        state: { is: "waits_for_address" },
        roastOn: "2027-04-27",
        gift: { asked: { email: MIN, answerBy: "2027-04-26T23:00:00.000Z" } },
      });
      const again = await mail(MIN, "gift_ask");
      expect(again.subject).toBe("Your coffee from Dana still waits");
      expect((await stage.browser().ask(lookAtGift, { params: { token: first } })).status).toBe(404);
      expect((await answer(tokenIn(again.text))).status).toBe(200);
      const ana = await stage.team("ana");
      const { history } = await ana.call(getShopOrder, { params: { ...shop, number } });
      expect(history.map((h) => h.note).filter(Boolean)).toEqual(["gift_waits", "gift_answered"]);
    });

    it("goes back as money after fourteen days, and it is nobody’s fault", async () => {
      const dana = await stage.customer();
      const { number } = await give(dana.email, { ask: MIN });
      await at(CLOSE);
      await at(CLOSE_AFTER);
      // One reminder, not one for every roast.
      expect(await stage.mailsTo(MIN)).toEqual(["gift_ask", "gift_ask"]);
      const t = await token();
      await stage.given.clock({ days: 3 });
      expect(await mine(dana.browser, number)).toMatchObject({
        state: { is: "cancelled" },
        refunds: [{ reason: "gift_unanswered" }],
      });
      const told = await mail(dana.email, "gift_over");
      expect(told.subject).toBe("Min did not answer, so your money is back");
      expect(told.text).toMatch(/^\$[\d.]+ is on its way back\./m);
      expect(await stage.mailsTo(dana.email)).toEqual(["receipt", "gift_over"]);
      expect(await look(t)).toMatchObject({ state: { is: "over" } });
      expect((await answer(t)).code).toBe("too_late");
      // Nobody waits for an address anymore, in no list.
      const { earlier } = await dana.browser.call(listOrders, { query: {} });
      expect(earlier[0]).toMatchObject({ number, state: { is: "cancelled" } });
      // The books are even, and the shop has cancelled nothing.
      const books = await stage.books(number);
      expect(books).toEqual({});
      const { rows } = await sql<{ n: number }>`
        select count(*)::int as n from order_event where kind = 'cancelled' and note = 'gift_unanswered'`.execute(
        stage.world.db,
      );
      expect(rows[0]?.n).toBe(1);
    });

    it("its roast is made earlier, together with another one: that one is roasted, and the gift waits for the next", async () => {
      const [dana, owen] = [await stage.customer(), await stage.customer("Owen Lund")];
      const his = await stage.given.order({ email: owen.email, lines: [{ coffee: GUJI }] });
      const { number } = await give(dana.email, { ask: MIN, notBefore: "2027-04-25" });
      await at("2027-04-20T14:00:00Z");
      const ana = await stage.team("ana");
      await moves(ana, "2027-04-27", "2027-04-20");
      const { id } = await ana.call(getRoast, { params: { ...shop, on: "2027-04-20" } });
      await ana.call(markRoasted, { params: { ...shop, id }, body: { products: null } });
      expect((await mine(owen.browser, his.number)).roastedOn).toBe("2027-04-20");
      expect((await mine(dana.browser, number)).state).toMatchObject({
        is: "asks",
        meanwhile: { is: "waits_for_address" },
      });
    });

    it("goes back at once when there is no other roast", async () => {
      const dana = await stage.customer();
      const { number } = await give(dana.email, { ask: MIN });
      await stage.world.run(sql`
        update product set on_sale_until = '2027-04-20' where slug = 'ethiopia-guji-hambela'`);
      await at(CLOSE);
      expect(await mine(dana.browser, number)).toMatchObject({ state: { is: "cancelled" } });
      expect(await stage.mailsTo(dana.email)).toEqual(["receipt", "gift_over"]);
    });

    it("the giver can write again, to another address, three times a day", async () => {
      const dana = await stage.customer();
      const { number } = await give(dana.email, { ask: "mni@example.com" });
      const letter = await mail("mni@example.com", "gift_ask");
      await stage.browser().raw({
        method: "POST",
        url: "/v1/shop/webhooks/mail",
        body: { kind: "came_back", ref: letter.id },
        headers: { "svix-id": "msg_1", "svix-timestamp": "1807799999", "svix-signature": "fake" },
      });
      await stage.settle();
      const told = await mail(dana.email, "gift_unreachable");
      expect(told.subject).toBe("Our email to Min came back");
      expect(await mine(dana.browser, number)).toMatchObject({ gift: { asked: { bounced: true } } });

      const again = (email: string | null) =>
        dana.browser.ask(askFriendAgain, { params: { number }, body: { email } });
      expect((await again(MIN)).status).toBe(200);
      expect(await mine(dana.browser, number)).toMatchObject({
        gift: { asked: { email: MIN, bounced: false } },
      });
      // The letter to the wrong address opens nothing anymore.
      const wrong = await stage.browser().ask(lookAtGift, { params: { token: tokenIn(letter.text) } });
      expect(wrong.status).toBe(404);
      expect(await look(await token())).toMatchObject({ state: { is: "waits_for_address" } });
      expect((await again(null)).status).toBe(200);
      expect((await again(null)).status).toBe(200);
      expect((await again(null)).code).toBe("too_often");
      // Dana’s own address still works.
      const { rows } = await sql<{ n: number }>`
        select count(*)::int as n from auth_user where email = ${dana.email}`.execute(stage.world.db);
      expect(rows[0]?.n).toBe(1);
      const lee = await stage.customer("Lee Park");
      const stranger = await lee.browser.ask(askFriendAgain, { params: { number }, body: {} });
      expect(stranger.status).toBe(404);
    });

    it("the giver can type the address after all, or cancel", async () => {
      const dana = await stage.customer();
      const [one, two] = [await give(dana.email, { ask: MIN }), await give(dana.email, { ask: MIN })];
      const t = await token();
      const far = await dana.browser.ask(changeOrder, {
        params: { number: two.number },
        body: { address: { ...OAK, region: "WI", overruled: false } },
      });
      expect(far.code).toBe("does_not_ship_there");
      await dana.browser.call(changeOrder, {
        params: { number: two.number },
        body: { address: { ...OAK, overruled: false } },
      });
      expect(await mine(dana.browser, two.number)).toMatchObject({
        shipTo: { street: "1417 Oak St" },
        gift: { answeredBy: "giver" },
      });
      // Min hears that it is settled, and cannot say it anymore. The street stands nowhere on the page.
      const page = await look(t);
      expect(page).toMatchObject({ byGiver: true, address: null, mayChange: false });
      const late = await answer(t);
      expect([late.code, late.details.why]).toEqual(["too_late", "giver_did"]);

      const { refundCents } = await dana.browser.call(cancelOrder, { params: { number: one.number } });
      expect(refundCents).toBeGreaterThan(2000);
      expect(await mine(dana.browser, one.number)).toMatchObject({ state: { is: "cancelled" } });
    });
  });

  it("is the giver’s order, and nobody asks them how it was", async () => {
    const dana = await stage.customer();
    const { number } = await give(dana.email, { ask: MIN });
    await answer(await token());
    await stage.given.until({ number, status: "delivered" });
    await stage.given.clock({ days: 9 });
    const seen = await mine(dana.browser, number);
    expect(seen.askAbout).toBeNull();
    expect(await stage.mailsTo(dana.email)).not.toContain("buy_it_again");
    expect((await dana.browser.call(listNotes, {})).coffees).toEqual([]);
    // The points are theirs: they paid.
    expect((await dana.browser.call(getPoints, {})).now).toBeGreaterThan(0);
    const { rows } = await sql<{ id: string }>`
      select i.id from order_item i join orders o on o.id = i.order_id where o.number = ${number}`.execute(
      stage.world.db,
    );
    const said = await dana.browser.ask(buyItAgain, {
      params: { number },
      body: { item: rows[0]?.id ?? "", again: true },
    });
    expect(said.status).toBe(403);
  });

  it("makes nobody a customer: the friend’s own first order is still a first one", async () => {
    const dana = await stage.customer();
    await give(dana.email);
    const min = await stage.customer("Min Park");
    const own = await stage.given.order({
      email: min.email,
      name: "Min Park",
      lines: [{ coffee: GUJI }],
      ship: ["blue-door"],
      address: { street: "1417 Oak St, Apt 3", city: "Evanston", postalCode: "60201" },
    });
    expect((await mine(min.browser, own.number)).money.discountCents).toBe(300);
    // Two gifts to one door know each other, whoever pays.
    const other = await stage.customer("Lee Park");
    const second = await give(other.email);
    expect((await mine(other.browser, second.number)).money.discountCents).toBe(0);
  });

  it("is one coffee from a roast, in a box, and nothing else", async () => {
    const dana = await stage.customer();
    const v = await stage.world.db
      .selectFrom("product_variant as v")
      .innerJoin("product as p", "p.id", "v.product_id")
      .select(["v.id", "p.roastery_id as shop"])
      .where("p.slug", "=", "ethiopia-guji-hambela")
      .where("v.size_label", "=", "12 oz")
      .executeTakeFirstOrThrow();
    const start = (more: object) =>
      dana.browser.ask(startCheckout, {
        body: {
          lines: [{ variantId: v.id, grind: "whole_bean", quantity: 1, from: "roast", saw: null }],
          shops: [{ roasteryId: v.shop, get: "shipping" }],
          name: "Dana Kim",
          address: null,
          gift: { to: "Min Park", note: null, askEmail: MIN },
          ...more,
        },
      });
    expect((await start({})).status).toBe(200);
    expect((await start({ shops: [{ roasteryId: v.shop, get: "pickup" }] })).status).toBe(422);
    // Either the address or the email, and not a regular one.
    expect((await start({ address: { ...OAK, overruled: false, keep: false } })).status).toBe(400);
    expect((await start({ gift: { to: "Min Park", note: null, askEmail: null } })).status).toBe(400);
    expect((await start({ everyWeeks: 2 })).status).toBe(400);
    const lines = [{ variantId: v.id, grind: "whole_bean", quantity: 1, from: "roast", saw: null }];
    const later = await start({ lines: [{ ...lines[0], notBefore: "2027-04-25" }] });
    expect(later.body).toMatchObject({ bag: { shops: [{ orders: [{ roastOn: "2027-04-27" }] }] } });
  });

  it("offers the next three roasts with room, and none where nothing is shipped", async () => {
    const size = async (coffee: string) => {
      const [shopSlug = "", slug = ""] = coffee.split("/");
      const { id } = await stage.world.db
        .selectFrom("product_variant as v")
        .innerJoin("product as p", "p.id", "v.product_id")
        .innerJoin("roastery as r", "r.id", "p.roastery_id")
        .select("v.id")
        .where("r.slug", "=", shopSlug)
        .where("p.slug", "=", slug)
        .where("v.size_label", "=", "12 oz")
        .executeTakeFirstOrThrow();
      return id;
    };
    const days = async (coffee: string, quantity = 1) =>
      stage.browser().call(giftDays, { query: { variantId: await size(coffee), quantity } });
    const three = await days(GUJI);
    expect(three.shop).toMatchObject({ slug: "blue-door", market: "chicago" });
    expect(three.days.map((d) => d.on)).toEqual(["2027-04-20", "2027-04-27", "2027-05-04"]);
    expect(three.days[0]).toMatchObject({
      orderBy: "2027-04-19T23:00:00.000Z",
      arrives: { from: "2027-04-23", until: "2027-04-24" },
    });
    // One bag is left in the first of them.
    await stage.world.run(sql`
      update roast r set max_bags = 1 from roastery s
      where s.id = r.roastery_id and s.slug = 'blue-door' and r.roast_on = '2027-04-20'`);
    expect((await days(GUJI, 2)).days.map((d) => d.on)[0]).toBe("2027-04-27");
    await stage.world.run(sql`update roastery set ships = false where slug = 'blue-door'`);
    expect((await days(GUJI)).days).toEqual([]);
    const unknown = await stage.browser().ask(giftDays, {
      query: { variantId: "00000000-0000-4000-8000-000000000000" },
    });
    expect(unknown.status).toBe(404);
  });

  it("forgets the door after ninety days, and goes with the account", async () => {
    const dana = await stage.customer();
    const { number } = await give(dana.email, { ask: MIN });
    await answer(await token());
    await stage.given.until({ number, status: "delivered" });
    const row = async () =>
      (
        await sql<{ ship_to: Record<string, unknown>; to_email: string | null; to_name: string }>`
          select o.ship_to, g.to_email, g.to_name from orders o join gift g on g.order_id = o.id
          where o.number = ${number}`.execute(stage.world.db)
      ).rows[0];
    expect((await row())?.ship_to.street).toBe("1417 Oak St");
    await stage.given.clock({ days: 91 });
    expect(await row()).toEqual({
      ship_to: { region: "IL", postalCode: "60201", recipient: "", street: "", unit: null, city: "" },
      to_email: null,
      to_name: "Min Park",
    });
    expect(await mine(dana.browser, number)).toMatchObject({ gift: { to: "Min Park" } });
  });

  describe("nobody should drink it, and it is with the friend", () => {
    const stop = (roastedOn: string) =>
      stage.given.stopBatch({
        shop: "blue-door",
        coffee: "ethiopia-guji-hambela",
        roastedOn,
        kind: "safety",
        message: "A piece of metal was in one of these bags.",
      });
    const letter = async (to: string, template: string) => {
      const { subject, text } = await mail(to, template);
      return `${subject}\n${text}`;
    };

    it("we write to the friend, too, and the giver hears that a call is faster", async () => {
      const dana = await stage.customer();
      const { number } = await give(dana.email, { ask: MIN });
      const t = await token();
      await answer(t);
      await stage.given.until({ number, status: "delivered" });
      const { roastedOn } = await mine(dana.browser, number);
      const { stopId } = await stop(roastedOn ?? "");
      await stage.settle();
      const hers = await letter(dana.email, "do_not_drink");
      expect(hers).toContain("Please tell Min not to drink it");
      expect(hers).toContain("We wrote to them, too, but a call from you is faster.");
      const theirs = await letter(MIN, "do_not_drink");
      expect(theirs).toContain("Please do not drink the coffee from Dana");
      expect(theirs).toContain("A piece of metal was in one of these bags.");
      expect(theirs).toContain(`/stopped/${stopId}`);
      expect(theirs).not.toMatch(/\$/);
      expect(await look(t)).toMatchObject({ state: { is: "do_not_drink", another: false }, stop: stopId });

      // A new bag goes to Min. Until it is there, the page warns about the first one.
      await stage.given.clock({ minutes: 20 });
      await dana.browser.call(chooseAfterStop, {
        params: { number, id: stopId },
        body: { option: "new_bag" },
      });
      const [again] = (await mine(dana.browser, number)).newBags;
      expect(await look(t)).toMatchObject({ state: { is: "do_not_drink", another: true }, stop: stopId });
      await stage.given.until({ number: again?.number ?? "", status: "delivered" });
      expect(await look(t)).toMatchObject({
        state: { is: "with_them" },
        first: { why: "roast" },
        mayChange: false,
      });
      expect((await stage.mailsTo(MIN)).filter((m) => m === "do_not_drink")).toHaveLength(1);

      // Nothing was wrong with it. Both hear it.
      const mike = await stage.us("mike");
      await mike.call(reopenOurStop, { params: { id: stopId }, body: { because: "It was in another bag" } });
      await stage.settle();
      expect(await letter(MIN, "false_alarm")).toContain("If you still have it, you can drink it.");
      expect(await letter(dana.email, "false_alarm")).toContain("We asked you to warn Min");
    });
  });

  it("stays a gift when a new bag goes out, and when two accounts become one", async () => {
    const dana = await stage.customer();
    const { number } = await give(dana.email, { coffee: PINK, ask: MIN });
    await answer(await token());
    await stage.given.until({ number, status: "delivered" });
    await stage.given.report({ number, kind: "missing_bag", wants: "new_bag" });
    const { newBags } = await mine(dana.browser, number);
    expect(newBags).toHaveLength(1);
    const theo = await stage.team("theo");
    const bag = await theo.call(getShopOrder, {
      params: { shop: "cedar-and-sons", number: newBags[0]?.number ?? "" },
    });
    expect(bag).toMatchObject({ gift: { to: "Min Park" }, replaces: number });
    // Where the friend lives is theirs, for the new bag as well.
    await dana.browser.call(askForCopy, {});
    await stage.settle();
    const copy = /account\/copy\/([^\s"<)]+)/.exec((await mail(dana.email, "copy_of_data")).text)?.[1] ?? "";
    const { tables } = await dana.browser.call(openCopy, { params: { token: decodeURIComponent(copy) } });
    const all = JSON.stringify(tables);
    expect([all.includes("Evanston"), all.includes("Oak")]).toEqual([true, false]);

    const second = await stage.customer();
    const mike = await stage.us("mike");
    const { person } = await stage.given.signedIn({ email: second.email });
    await mike.call(joinCustomers, {
      params: { id: person.id },
      body: { email: dana.email, because: "The same person, two emails" },
    });
    expect(await mine(second.browser, number)).toMatchObject({ gift: { to: "Min Park" } });
  });
});
