import {
  buyItAgain,
  deleteAccount,
  getCheckout,
  getInvite,
  getMyInvite,
  getPoints,
  joinCustomers,
  listNotes,
  openInvite,
  pay,
  reportProblem,
  setOurPoints,
  startCheckout,
} from "@eightblocks/contracts";
import { sql } from "kysely";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { adminUrl, type Browser, type StageForTest, startStage } from "./harness";

// What somebody has tried (Web 12.8), and bringing a friend (12.10). Today is Thursday, April 15, 2027, 9:12 am.

const GUJI = "blue-door/ethiopia-guji-hambela";
const RWANDA = "blue-door/rwanda-nyamasheke";
const PINK = "cedar-and-sons/colombia-pink-bourbon";

describe.skipIf(!adminUrl)("coffee notes and friends", () => {
  let stage: StageForTest;
  beforeEach(async () => {
    stage = await startStage();
  });
  afterEach(async () => {
    expect(stage.problems).toEqual([]);
    await stage.close();
  });

  // ---- 12.8 --------------------------------------------------------------------------------------

  describe("notes", () => {
    const had = async (email: string, coffee: string) => {
      const { number } = await stage.given.order({ email, lines: [{ coffee }] });
      await stage.given.until({ number, status: "handed_over" });
      return number;
    };
    const notes = async (b: Browser) => b.call(listNotes, {});
    const itemOf = async (number: string) =>
      (
        await stage.world.db
          .selectFrom("order_item as i")
          .innerJoin("orders as o", "o.id", "i.order_id")
          .select("i.id")
          .where("o.number", "=", number)
          .executeTakeFirstOrThrow()
      ).id;

    it("list every coffee once, with what somebody said or did", async () => {
      const dana = await stage.customer();
      expect(await notes(dana.browser)).toMatchObject({ shops: 0, coffees: [] });
      await had(dana.email, GUJI);
      await had(dana.email, PINK);
      await had(dana.email, GUJI);
      // Paid, and not at home yet.
      await stage.given.order({ email: dana.email, lines: [{ coffee: RWANDA }] });

      const page = await notes(dana.browser);
      expect(page).toMatchObject({ shops: 2, shopsHere: 3 });
      expect(page.coffees).toEqual([
        expect.objectContaining({
          name: "Ethiopia Guji Hambela",
          shop: "Blue Door Roasters",
          page: { market: "chicago", shop: "blue-door", coffee: "ethiopia-guji-hambela" },
          opinion: { again: true, from: "came_back" },
          note: null,
          times: 2,
        }),
        expect.objectContaining({ name: "Colombia Pink Bourbon", opinion: null, times: 1 }),
      ]);
    });

    it("the newest word counts for every bag of a coffee, and only its owner sees the note", async () => {
      const dana = await stage.customer();
      const first = await had(dana.email, GUJI);
      const second = await had(dana.email, GUJI);
      const say = (number: string, item: string, body: object) =>
        dana.browser.call(buyItAgain, {
          params: { number },
          body: { item, again: true, ...body },
        });
      const guji = async () => (await notes(dana.browser)).coffees[0];

      await say(first, await itemOf(first), { note: "Peachy as pour-over." });
      expect(await guji()).toMatchObject({
        number: second,
        opinion: { again: true, from: "said" },
        note: "Peachy as pour-over.",
      });
      // Another answer without a word keeps the word of before.
      await say(second, await itemOf(second), { again: false, because: "too_sour" });
      expect(await guji()).toMatchObject({
        opinion: { again: false },
        because: "too_sour",
        note: "Peachy as pour-over.",
      });
      const { rows } = await sql<{ again: boolean }>`select again from taste_answer`.execute(stage.world.db);
      expect(rows).toEqual([{ again: false }, { again: false }]);
      // An empty note takes it away, from every bag.
      await say(second, await itemOf(second), { note: "" });
      expect(await guji()).toMatchObject({ opinion: { again: true }, note: null });

      const lee = await stage.customer("Lee Park");
      expect((await notes(lee.browser)).coffees).toEqual([]);
      const item = await itemOf(second);
      const stranger = await lee.browser.ask(buyItAgain, {
        params: { number: second },
        body: { item, again: false },
      });
      expect(stranger.status).toBe(404);
    });

    it("know a refund for the taste as a no, and leave out a bag that never came", async () => {
      const dana = await stage.customer();
      const sour = await had(dana.email, GUJI);
      const missing = await had(dana.email, PINK);
      const taste = async (tip?: "tried") =>
        dana.browser.call(reportProblem, {
          params: { number: sour },
          body: {
            kind: "not_my_taste",
            item: await itemOf(sour),
            bags: 1,
            wants: "refund",
            note: null,
            photos: [],
            answers: { off: "too_sour", ...(tip ? { tip } : {}) },
          },
        });
      expect((await taste()).next).toBe("tip");
      expect((await taste("tried")).next).toBe("solved");
      await stage.given.report({ number: missing, kind: "missing_bag", wants: "refund" });
      const { coffees } = await notes(dana.browser);
      expect(coffees.map((c) => c.name)).toEqual(["Ethiopia Guji Hambela"]);
      expect(coffees[0]?.opinion).toEqual({ again: false, from: "taste_refund" });
    });
  });

  // ---- 12.10 -------------------------------------------------------------------------------------

  describe("a friend", () => {
    const mine = async (b: Browser) => {
      const { invite } = await b.call(getMyInvite, {});
      if (!invite) throw new Error("There is no link");
      return invite;
    };
    const wordOf = async (b: Browser) => (await mine(b)).url.split("/").at(-1) ?? "";
    const pointsOf = async (b: Browser) => (await b.call(getPoints, {})).now;
    const variant = async (coffee: string) => {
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
    /** In their own browser, after the link was opened there. */
    const buys = async (b: Browser, o: { email?: string; card: string }) => {
      const v = await variant(GUJI);
      const started = await b.call(startCheckout, {
        body: {
          lines: [{ variantId: v.id, grind: "whole_bean", quantity: 1, from: "roast", saw: null }],
          shops: [{ roasteryId: v.shop, get: "pickup" }],
          name: "Min Park",
          address: null,
          ...(o.email ? { email: o.email } : {}),
        },
      });
      const answer = await b.call(pay, {
        params: { id: started.checkoutId },
        body: { cardToken: `card_${o.card}`, totalCents: started.bag.totalCents },
      });
      expect(answer.status).toBe("paid");
      await stage.settle();
      return b.call(getCheckout, { params: { id: started.checkoutId } });
    };
    const hasIt = async (number: string) => {
      await stage.given.until({ number, status: "handed_over" });
      await stage.given.clock({ minutes: 11 });
    };

    it("brings points to both, ten minutes after the first coffee", async () => {
      const dana = await stage.customer();
      expect(await mine(dana.browser)).toEqual({
        url: "http://localhost:3000/hi/dana",
        points: 150,
        worthCents: 300,
        joined: 0,
        waiting: 0,
        got: 0,
        gotCents: 0,
      });
      const word = "dana";
      const min = await stage.customer("Min Park");
      expect(await min.browser.call(getInvite, { params: { word: "Dana" } })).toEqual({
        from: "Dana",
        points: 150,
        worthCents: 300,
        you: "new",
      });
      await min.browser.call(openInvite, { params: { word } });
      const paid = await buys(min.browser, { card: "4242424242426001" });
      expect(paid.friend).toEqual({ from: "Dana", points: 150 });
      expect(await mine(dana.browser)).toMatchObject({ joined: 1, waiting: 1, got: 0 });
      // Seen by the friend, and not by the one who sent the link.
      const waits = await min.browser.call(getPoints, {});
      expect(waits.rows[0]).toMatchObject({ what: "on_the_way" });
      expect(waits.rows[1]).toEqual({ id: "friend", what: "friend_waits", on: null, shops: [], points: 150 });
      expect(await pointsOf(dana.browser)).toBe(0);

      await hasIt(paid.orders[0]?.number ?? "");
      // $22.00 less $3.00 are 19 of their own.
      expect(await pointsOf(min.browser)).toBe(169);
      const { now, rows } = await dana.browser.call(getPoints, {});
      expect(now).toBe(150);
      expect(rows).toEqual([expect.objectContaining({ what: "brought_a_friend", points: 150, shops: [] })]);
      expect(await mine(dana.browser)).toMatchObject({ joined: 1, waiting: 0, got: 150, gotCents: 300 });

      // Once. The second order of the friend is an order like every other one.
      await buys(min.browser, { card: "4242424242426001" });
      expect(await mine(dana.browser)).toMatchObject({ joined: 1 });
      expect(await min.browser.call(getInvite, { params: { word } })).toMatchObject({ you: "known" });
    });

    it("without an account gets them with the first sign-in, also weeks later", async () => {
      const dana = await stage.customer();
      const guest = stage.browser();
      await guest.call(openInvite, { params: { word: await wordOf(dana.browser) } });
      const paid = await buys(guest, { email: "min@example.com", card: "4242424242426002" });
      expect(paid).toMatchObject({ hasAccount: false, friend: { from: "Dana", points: 150 } });
      await hasIt(paid.orders[0]?.number ?? "");
      expect(await pointsOf(dana.browser)).toBe(150);

      await stage.given.clock({ days: 20 });
      const { person } = await stage.given.signedIn({ email: "min@example.com", name: "Min Park" });
      const min = await stage.browser().signIn(person);
      await stage.given.clock({ minutes: 2 });
      expect(await pointsOf(min)).toBeGreaterThanOrEqual(150);
      expect(await pointsOf(dana.browser)).toBe(150);
    });

    it("has never bought here: not with this email, this card or this address, and it is nobody’s own link", async () => {
      const dana = await stage.customer();
      const word = await wordOf(dana.browser);
      expect(await dana.browser.call(getInvite, { params: { word } })).toMatchObject({ you: "sender" });
      const order = (email: string, more: object = {}, coffee = PINK) =>
        stage.given.order({ email, lines: [{ coffee }], invitedBy: word, ...more });
      await order(dana.email);
      await order("lee@example.com", { invitedBy: undefined, card: "4242424242426003" });
      await order("lee@example.com");
      // Another email and another shop, but the card or the door of before.
      await order("lee2@example.com", { card: "4242424242426003" }, GUJI);
      const address = { street: "1 Oak St" };
      await order("sam@example.com", { ship: ["cedar-and-sons"], address, invitedBy: undefined });
      await order("sam2@example.com", { ship: ["blue-door"], address }, GUJI);
      expect(await mine(dana.browser)).toMatchObject({ joined: 0 });
      // Money that went back before anybody had coffee does not make somebody known.
      const { number } = await order("rae@example.com");
      expect(await mine(dana.browser)).toMatchObject({ joined: 1 });
      await stage.given.cannotMake({ number });
      await stage.world.run(sql`
        update order_choice set chosen = 'refund', chosen_at = now() where order_id = (select id from orders where number = ${number})`);
      await stage.world.run(sql`update orders set status = 'refunded' where number = ${number}`);
      await stage.given.clock({ minutes: 2 });
      expect(await mine(dana.browser)).toMatchObject({ joined: 0 });
      await order("rae@example.com");
      expect(await mine(dana.browser)).toMatchObject({ joined: 1 });
    });

    it("brings nothing to somebody who has brought twenty this year, and the friend still gets theirs", async () => {
      const dana = await stage.customer();
      const word = await wordOf(dana.browser);
      await stage.given.pastOrders({
        shop: "blue-door",
        coffee: "rwanda-nyamasheke",
        daysAgo: 40,
        count: 20,
      });
      await stage.world.run(sql`
        insert into invite_use (checkout_id, code, for_friend, for_sender, made_at, sender_got_at, friend_got_at)
        select c.id, ${word}, 150, 150, c.created_at, c.created_at, c.created_at
        from checkout c join customer k on k.id = c.customer_id where k.email like 'past%'`);
      const min = await stage.customer("Min Park");
      const { number } = await stage.given.order({
        email: min.email,
        lines: [{ coffee: GUJI }],
        invitedBy: word,
      });
      await hasIt(number);
      expect(await pointsOf(dana.browser)).toBe(0);
      expect(await pointsOf(min.browser)).toBe(169);
      expect(await mine(dana.browser)).toMatchObject({ joined: 21, waiting: 0, got: 0 });
    });

    it("cannot come through a link when we ended it, or when its account is stopped or gone", async () => {
      const dana = await stage.customer();
      const word = await wordOf(dana.browser);
      const other = await stage.customer();
      expect(await wordOf(other.browser)).toBe("dana2");
      const look = async (w: string) =>
        (await stage.browser().ask(getInvite, { params: { word: w } })).status;
      expect(await look("nobody")).toBe(404);

      // Paid before the account goes: the friend keeps what was promised.
      const min = await stage.customer("Min Park");
      const { number } = await stage.given.order({
        email: min.email,
        lines: [{ coffee: GUJI }],
        invitedBy: word,
      });
      await dana.browser.call(deleteAccount, { body: { because: null } });
      expect(await look(word)).toBe(404);
      await hasIt(number);
      expect(await pointsOf(min.browser)).toBe(169);

      const mike = await stage.us("mike");
      await mike.call(setOurPoints, {
        body: {
          perDollar: 1,
          forADollar: 50,
          months: 12,
          alsoWithoutFee: false,
          alsoWithDiscount: true,
          forAFriend: 0,
          from: null,
        },
      });
      expect(await look("dana2")).toBe(404);
      expect((await other.browser.call(getMyInvite, {})).invite).toBeNull();
    });

    it("stays with whoever brought them when two accounts become one", async () => {
      const [dana, second] = [await stage.customer(), await stage.customer()];
      const words = [await wordOf(dana.browser), await wordOf(second.browser)];
      for (const [i, invitedBy] of words.entries())
        await stage.given.order({ email: `friend${i}@example.com`, lines: [{ coffee: GUJI }], invitedBy });
      const mike = await stage.us("mike");
      const { person } = await stage.given.signedIn({ email: dana.email });
      await mike.call(joinCustomers, {
        params: { id: person.id },
        body: { email: second.email, because: "The same person, two emails" },
      });
      expect(await mine(dana.browser)).toMatchObject({ joined: 2 });
    });
  });
});
