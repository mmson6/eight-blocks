import {
  askForCopy,
  changeOrder,
  deleteAccount,
  deleteAddress,
  follow,
  getAccount,
  getEmailTopics,
  getOrder,
  getOurDay,
  joinWaitlist,
  listAddresses,
  listCards,
  listFollowing,
  lookAtEmailChange,
  lookAtLeaving,
  notMyOrder,
  openCardFields,
  openCopy,
  pay,
  removeCard,
  reportProblem,
  saveAddress,
  saveName,
  setEmailTopic,
  signEveryoneOut,
  signOutElsewhere,
  startCheckout,
  startEmailsAgain,
  stopEmails,
  takeEmailBack,
  unfollow,
  whoAmI,
} from "@eightblocks/contracts";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { adminUrl, type Browser, type StageForTest, startStage } from "./harness";

// What somebody changes about themselves, and what is left when they leave (Web 4.3 to 4.7). It is Thursday,
// April 15, 2027, 9:12 in Chicago.

const GUJI = "blue-door/ethiopia-guji-hambela";
const PINK = "cedar-and-sons/colombia-pink-bourbon";
const palmer = {
  id: null,
  recipient: "Dana Kim",
  street: "1200 W Addison St",
  unit: null,
  city: "Chicago",
  region: "IL",
  postalCode: "60613",
  isDefault: false,
};

describe.skipIf(!adminUrl)("an account", () => {
  let stage: StageForTest;
  beforeEach(async () => {
    stage = await startStage();
  }, 30_000);
  afterEach(async () => {
    expect(stage.problems).toEqual([]);
    await stage.close();
  });
  const mail = async (to: string, template: string) => {
    const found = (await stage.given.mails({ to })).find((m) => m.template === template);
    if (!found) throw new Error(`${to} got no "${template}"`);
    return found;
  };
  const linkIn = (text: string, page: string) =>
    new RegExp(`/${page}/([^\\s"?)]+)`).exec(text)?.[1] ?? `no link to ${page}`;

  /** In the browser: the new address, the code from its mailbox, done. */
  const changeEmail = async (browser: Browser, to: string) => {
    const asked = await browser.raw({
      method: "POST",
      url: "/v1/auth/email-otp/request-email-change",
      headers: { origin: "http://localhost:3000" },
      body: { newEmail: to },
    });
    expect(asked.statusCode).toBe(200);
    const code = /\d{3} \d{3}/.exec((await mail(to, "new_email_code")).subject)?.[0]?.replace(" ", "");
    return browser.raw({
      method: "POST",
      url: "/v1/auth/email-otp/change-email",
      headers: { origin: "http://localhost:3000" },
      body: { newEmail: to, otp: code },
    });
  };

  it("has a name, and says how and where somebody is signed in", async () => {
    const dana = await stage.customer();
    await dana.browser.call(signOutElsewhere, {});
    expect((await dana.browser.ask(saveName, { body: { name: "   " } })).status).toBe(400);
    await dana.browser.call(saveName, { body: { name: "  Dana   Kim " } });
    expect(await dana.browser.call(getAccount, {})).toMatchObject({
      name: "Dana Kim",
      email: dana.email,
      others: [],
      ordersOnTheWay: 0,
      emails: { roast_days: true, new_coffee: true, openings: false, one_question: true },
    });

    // The same person on a second device, and out again from the first one.
    const phone = await stage.browser().signIn({ id: await idOf(dana.email) } as never);
    expect((await dana.browser.call(getAccount, {})).others).toHaveLength(1);
    await dana.browser.call(signOutElsewhere, {});
    expect((await phone.ask(getAccount, {})).status).toBe(401);
    expect((await dana.browser.ask(getAccount, {})).status).toBe(200);
  });
  const idOf = async (email: string) => (await stage.world.personBy(email))?.id ?? "";
  /** A passkey that somebody saved on a phone. How one is really made shows a browser (apps/e2e, situations 3 and 42). */
  const savesPasskey = async (email: string, at: string) => {
    const id = `key-${Math.random().toString(36).slice(2)}`;
    await stage.world.db
      .insertInto("auth_passkey")
      .values({
        id,
        name: "iPhone",
        public_key: "pretend",
        user_id: await idOf(email),
        credential_id: id,
        counter: 0,
        device_type: "multiDevice",
        backed_up: true,
        transports: "internal",
        aaguid: null,
        created_at: new Date(at),
      })
      .execute();
  };
  const passkeysOf = async (email: string) =>
    (
      await stage.world.db
        .selectFrom("auth_passkey")
        .select("id")
        .where("user_id", "=", await idOf(email))
        .execute()
    ).length;

  it("signs everyone out from an email, once somebody else was in", async () => {
    const dana = await stage.customer();
    const min = await stage.customer();
    // One that the other person saved right after coming in, and one from before. Nobody can tell from outside whose it is, so both go.
    await savesPasskey(dana.email, "2027-04-15T14:12:30.000Z");
    await savesPasskey(dana.email, "2027-03-01T10:00:00.000Z");
    await savesPasskey(min.email, "2027-04-15T14:12:30.000Z");
    const token = stage.app.secrets.sign(`end:${await idOf(dana.email)}:2027-04-15T14:12:00.000Z`);
    expect((await stage.browser().ask(signEveryoneOut, { params: { token: `${token}x` } })).status).toBe(404);
    expect(await passkeysOf(dana.email)).toBe(2);
    await stage.browser().call(signEveryoneOut, { params: { token } });
    expect((await dana.browser.call(whoAmI, {})).me).toBeNull();
    expect([await passkeysOf(dana.email), await passkeysOf(min.email)]).toEqual([0, 1]);
    await stage.given.clock({ days: 31 });
    expect((await stage.browser().ask(signEveryoneOut, { params: { token } })).status).toBe(410);
  });

  it("changes the email with a code, and the old address can take it back for seven days", async () => {
    const dana = await stage.customer();
    const guji = await coffeeId("ethiopia-guji-hambela");
    await dana.browser.call(joinWaitlist, { body: { about: "product_back", productId: guji } });
    const NEW = "dana.k@example.com";
    // Whoever did this may have kept a door open for themselves before.
    await savesPasskey(dana.email, "2027-04-01T10:00:00.000Z");
    expect((await changeEmail(dana.browser, NEW)).statusCode).toBe(200);
    expect(await passkeysOf(NEW)).toBe(1);
    expect((await dana.browser.call(getAccount, {})).email).toBe(NEW);
    const waits = () => stage.world.db.selectFrom("waitlist").select("email").execute();
    expect(await waits()).toEqual([{ email: NEW }]);
    // The coffee is on the shelf, so this morning told them. The new address does not hear it once more.
    const heard = async () =>
      (await stage.world.db.selectFrom("told").select("who").execute()).map((t) => t.who);
    expect(await heard()).toEqual([stage.app.secrets.fingerprint(NEW)]);

    const told = await mail(dana.email, "email_changed");
    expect(told.text).toContain(NEW);
    const token = linkIn(told.text, "email-back");
    const back = { params: { token } };
    expect(await stage.browser().call(lookAtEmailChange, back)).toEqual({
      from: dana.email,
      to: NEW,
      state: "open",
    });
    await stage.browser().call(takeEmailBack, back);
    expect((await dana.browser.call(whoAmI, {})).me).toBeNull();
    expect(await idOf(NEW)).toBe("");
    expect(await idOf(dana.email)).not.toBe("");
    expect(await passkeysOf(dana.email)).toBe(0);
    expect(await waits()).toEqual([{ email: dana.email }]);
    expect(await heard()).toEqual([stage.app.secrets.fingerprint(dana.email)]);
    // Once more is no harm, and the page says that it is done.
    await stage.browser().call(takeEmailBack, back);
    expect((await stage.browser().call(lookAtEmailChange, back)).state).toBe("undone");
  });

  it("taken back, it stays back: whoever had the account meanwhile changed the email twice", async () => {
    const dana = await stage.customer();
    await changeEmail(dana.browser, "thief1@example.com");
    await stage.given.clock({ minutes: 1 });
    await changeEmail(dana.browser, "thief2@example.com");
    const tokenOf = async (to: string) => linkIn((await mail(to, "email_changed")).text, "email-back");
    await stage.browser().call(takeEmailBack, { params: { token: await tokenOf(dana.email) } });
    await stage.browser().call(takeEmailBack, { params: { token: await tokenOf("thief1@example.com") } });
    expect(await idOf(dana.email)).not.toBe("");
    expect(await idOf("thief1@example.com")).toBe("");
  });

  it("whoever reads the mailbox of one of us makes no key, and no other account opens our pages from there", async () => {
    const MIKE = "mike@eightblocks.example";
    await stage.us();
    const { person } = await stage.given.signedIn({ email: MIKE });
    const byCode = await stage.browser().signIn(person);
    const newKey = async () =>
      (await byCode.raw({ method: "GET", url: "/v1/auth/passkey/generate-register-options" })).statusCode;
    expect(await newKey()).toBe(403);
    expect((await changeEmail(byCode, "eve@example.com")).statusCode).toBe(200);
    expect(await newKey()).toBe(403);
    // An account with a key of its own moves to the address that is free now.
    const eve = await stage.customer();
    await stage.world.showedPasskey(await idOf(eve.email));
    expect((await changeEmail(eve.browser, MIKE)).statusCode).toBe(200);
    expect((await eve.browser.ask(getOurDay, {})).code).toBe("passkey_needed");
  });

  it("does not take an address that somebody else uses, and does not say so", async () => {
    const dana = await stage.customer();
    const lee = await stage.customer("Lee Park");
    const asked = await dana.browser.raw({
      method: "POST",
      url: "/v1/auth/email-otp/request-email-change",
      headers: { origin: "http://localhost:3000" },
      body: { newEmail: lee.email },
    });
    expect(asked.statusCode).toBe(200);
    expect(await stage.mailsTo(lee.email)).not.toContain("new_email_code");

    // The old address is free again, and somebody else takes it. Then the link cannot give it back.
    await changeEmail(dana.browser, "dana.k@example.com");
    const token = linkIn((await mail(dana.email, "email_changed")).text, "email-back");
    await stage.given.signedIn({ email: dana.email, name: "Another Dana" });
    const params = { token };
    expect((await stage.browser().ask(takeEmailBack, { params })).code).toBe("changed_meanwhile");
    await stage.given.clock({ days: 8 });
    expect((await stage.browser().ask(takeEmailBack, { params })).code).toBe("too_late");
    expect((await stage.browser().call(lookAtEmailChange, { params })).state).toBe("too_late");
  });

  it("keeps addresses, and always knows which one comes first", async () => {
    const { browser } = await stage.customer();
    const no = await browser.ask(saveAddress, {
      body: { ...palmer, street: "2718 W Palmer St", postalCode: "60647" },
    });
    expect([no.code, no.details.says]).toEqual(["address_unclear", "unit_missing"]);
    const home = await browser.call(saveAddress, { body: palmer });
    const work = await browser.call(saveAddress, {
      body: { ...palmer, street: "2718 W Palmer St", postalCode: "60647", overruled: true, isDefault: true },
    });
    const list = async () => (await browser.call(listAddresses, {})).addresses;
    expect((await list()).map((a) => [a.id, a.isDefault])).toEqual([
      [work.id, true],
      [home.id, false],
    ]);
    await browser.call(saveAddress, { body: { ...palmer, id: home.id, unit: "Apt 3" } });
    expect((await list()).find((a) => a.id === home.id)?.unit).toBe("Apt 3");

    const stranger = await stage.customer("Lee Park");
    expect((await stranger.browser.ask(deleteAddress, { params: { id: home.id } })).status).toBe(404);
    expect(
      (await stranger.browser.ask(saveAddress, { body: { ...palmer, id: home.id, city: "Gary" } })).status,
    ).toBe(404);
    await browser.call(deleteAddress, { params: { id: work.id } });
    expect((await list()).map((a) => [a.id, a.isDefault])).toEqual([[home.id, true]]);
  });

  const coffeeId = async (slug: string) =>
    (
      await stage.world.db
        .selectFrom("product")
        .select("id")
        .where("slug", "=", slug)
        .executeTakeFirstOrThrow()
    ).id;
  const buy = async (
    browser: Browser,
    o: { card: string; keepAddress?: boolean; name?: string; coffee?: string },
  ) => {
    const [shop = "", coffee = ""] = (o.coffee ?? PINK).split("/");
    const row = await stage.world.db
      .selectFrom("product_variant as v")
      .innerJoin("product as p", "p.id", "v.product_id")
      .innerJoin("roastery as r", "r.id", "p.roastery_id")
      .select(["v.id", "r.id as shop"])
      .where("r.slug", "=", shop)
      .where("p.slug", "=", coffee)
      .where("v.size_label", "=", "12 oz")
      .executeTakeFirstOrThrow();
    const { checkoutId, bag } = await browser.call(startCheckout, {
      body: {
        lines: [{ variantId: row.id, grind: "whole_bean", quantity: 1, from: "roast", saw: null }],
        shops: [{ roasteryId: row.shop, get: "shipping" }],
        name: o.name ?? "Dana Kim",
        address: {
          recipient: "Dana Kim",
          street: "1200 W Addison St",
          unit: null,
          city: "Chicago",
          region: "IL",
          postalCode: "60613",
          keep: o.keepAddress ?? false,
        },
      },
    });
    const answer = await browser.call(pay, {
      params: { id: checkoutId },
      body: { cardToken: o.card, totalCents: bag.totalCents },
    });
    expect(answer.status).toBe("paid");
    await stage.settle();
  };

  it("keeps a card only when somebody ticks the box, and only for them", async () => {
    const { browser } = await stage.customer();
    expect((await browser.call(listCards, {})).cards).toEqual([]);
    expect((await browser.call(openCardFields, { query: {} })).browserSecret).toBe("cards_cus1");
    await buy(browser, { card: "card_4242424242426411" });
    expect((await browser.call(listCards, {})).cards).toEqual([]);
    await buy(browser, { card: "card_4242424242426412_keep" });
    const { cards } = await browser.call(listCards, {});
    expect(cards.map((c) => [c.brand, c.last4, c.endsMonth, c.endsYear])).toEqual([
      ["visa", "6412", 8, 2029],
    ]);
    const id = cards[0]?.id ?? "";
    const lee = await stage.customer("Lee Park");
    expect((await lee.browser.ask(removeCard, { params: { id } })).status).toBe(404);
    await browser.call(removeCard, { params: { id } });
    expect((await browser.call(listCards, {})).cards).toEqual([]);

    // Without an answer from the payment company the card fields still open, empty.
    stage.outside.savedCards.silent = true;
    expect((await browser.call(openCardFields, { query: {} })).browserSecret).toBeNull();
    stage.outside.savedCards.silent = false;
  });

  it("learns the name, the roaster and the address from the first bag, and follows nobody twice", async () => {
    const dana = await stage.customer();
    await stage.world.change("auth_user", { email: dana.email }, { name: "" });
    await buy(dana.browser, { card: "card_4242424242426413", keepAddress: true });
    const account = await dana.browser.call(getAccount, {});
    expect(account).toMatchObject({ name: "Dana Kim", following: 1, addresses: 1, ordersOnTheWay: 1 });
    const { shops } = await dana.browser.call(listFollowing, {});
    expect(shops).toMatchObject([{ slug: "cedar-and-sons", orders: 1, away: null }]);
    expect(shops[0]?.nextRoast?.on).toBe("2027-04-16");

    await dana.browser.call(unfollow, { params: { shop: "cedar-and-sons" } });
    await buy(dana.browser, { card: "card_4242424242426413", keepAddress: true });
    expect(await dana.browser.call(getAccount, {})).toMatchObject({ following: 0, addresses: 1 });
    await dana.browser.call(follow, { params: { shop: "blue-door" } });
    expect((await dana.browser.call(listFollowing, {})).shops.map((s) => s.slug)).toEqual(["blue-door"]);
  });

  it("switches emails off and on, and agrees with the link under an email", async () => {
    const dana = await stage.customer();
    const topics = async () => (await dana.browser.call(getEmailTopics, {})).topics;
    const set = (topic: "roast_days" | "openings", on: boolean) =>
      dana.browser.call(setEmailTopic, { params: { topic }, body: { on } });
    await set("openings", true);
    await set("roast_days", false);
    expect(await topics()).toEqual({
      roast_days: false,
      new_coffee: true,
      openings: true,
      one_question: true,
    });
    // "Stop these emails" for everything, without signing in. In the account every switch is off then.
    const { stopToken } = await import("@eightblocks/core");
    const token = stopToken(stage.app.secrets, dana.email, "new_coffee", null);
    await stage.browser().call(stopEmails, { params: { token }, query: { all: "1" } });
    expect(Object.values(await topics())).toEqual([false, false, false, false]);
    // One switch on wakes only this one.
    await set("roast_days", true);
    expect(await topics()).toEqual({
      roast_days: true,
      new_coffee: false,
      openings: false,
      one_question: false,
    });
    await stage.browser().call(startEmailsAgain, { params: { token }, query: {} });
    expect((await topics()).new_coffee).toBe(true);
  });

  it("gives somebody a copy of everything, and nobody else", async () => {
    const dana = await stage.customer();
    await buy(dana.browser, { card: "card_4242424242426414", keepAddress: true });
    await dana.browser.call(askForCopy, {});
    await dana.browser.call(askForCopy, {});
    const mails = (await stage.mailsTo(dana.email)).filter((m) => m === "copy_of_data");
    expect(mails).toHaveLength(1);
    const token = linkIn((await mail(dana.email, "copy_of_data")).text, "account/copy");
    const copy = await dana.browser.call(openCopy, { params: { token } });
    const table = (file: string) => copy.tables.find((t) => t.file === file)?.rows ?? [];
    expect(table("account")).toContainEqual(["Email", dana.email]);
    expect(table("orders")).toHaveLength(1);
    expect(table("orders")[0]).toContain("1200 W Addison St, Chicago, IL, 60613");
    expect(table("roasters-you-follow")).toHaveLength(1);
    const lee = await stage.customer("Lee Park");
    expect((await lee.browser.ask(openCopy, { params: { token } })).status).toBe(404);
    expect((await stage.browser().ask(openCopy, { params: { token } })).status).toBe(401);
    await stage.given.clock({ days: 8 });
    expect((await dana.browser.ask(openCopy, { params: { token } })).status).toBe(410);
  });

  const whoKnows = (...words: string[]) => stage.whoKnows(...words);

  it("leaves nothing of somebody who goes, except amounts", async () => {
    const dana = await stage.customer("Dana Quimby");
    await buy(dana.browser, { card: "card_4242424242426415_keep", keepAddress: true, name: "Dana Quimby" });
    await dana.browser.call(joinWaitlist, {
      body: { about: "search_match", words: "gesha", market: "chicago" },
    });
    const { number } = await stage.world.db
      .selectFrom("orders")
      .select("number")
      .where("pickup_name", "=", "Dana Quimby")
      .executeTakeFirstOrThrow();
    // What happened to an order stays, and says who pressed.
    const { items } = await dana.browser.call(getOrder, { params: { number } });
    await dana.browser.call(changeOrder, {
      params: { number },
      body: { grinds: { [items[0]?.id ?? ""]: "espresso" } },
    });
    await stage.given.until({ number, status: "delivered" });
    const before = await stage.books(number);
    const id = await idOf(dana.email);
    expect((await whoKnows(dana.email, "Quimby")).length).toBeGreaterThan(3);
    expect(await dana.browser.call(lookAtLeaving, {})).toEqual({
      onTheWay: 0,
      notFinished: 0,
      owns: [],
      endsFor: [],
    });

    await dana.browser.call(deleteAccount, { body: { because: "too_expensive" } });
    await stage.settle();
    expect((await stage.mailsTo(dana.email)).at(-1)).toBe("account_deleted");
    expect((await dana.browser.call(whoAmI, {})).me).toBeNull();
    expect(await whoKnows(dana.email, "Quimby", "1200 W Addison", id)).toEqual([]);
    expect(stage.outside.savedCards.count).toBe(0);
    // The books are as they were, and the state still knows where the box went.
    expect(await stage.books(number)).toEqual(before);
    const order = await stage.world.db
      .selectFrom("orders")
      .select(["ship_to", "total_cents"])
      .where("number", "=", number)
      .executeTakeFirstOrThrow();
    expect(order.ship_to).toEqual({ region: "IL", postalCode: "60613" });
    expect(await stage.world.db.selectFrom("account_deletion").selectAll().execute()).toMatchObject([
      { user_id: null, email: null, because: "too_expensive" },
    ]);
  });

  it("forgets somebody whose order was told to two people of a shop", async () => {
    const dana = await stage.customer("Dana Quimby");
    const { number } = await stage.given.order({ email: dana.email, lines: [{ coffee: GUJI }] });
    await stage.given.until({ number, status: "handed_over" });
    await dana.browser.call(reportProblem, {
      params: { number },
      body: { kind: "burnt_or_stale", wants: "refund" },
    });
    await stage.settle();
    const told = () =>
      stage.world.db
        .selectFrom("message_sent as m")
        .innerJoin("orders as o", "o.id", "m.order_id")
        .select(["m.dedupe_key", "m.recipient"])
        .where("o.number", "=", number)
        .execute();
    // The same words went to two of the team.
    const before = await told();
    expect(new Set(before.map((m) => m.dedupe_key)).size).toBeLessThan(before.length);
    await stage.given.clock({ days: 15 });
    await dana.browser.call(deleteAccount, { body: { because: null } });
    await stage.settle();
    expect((await told()).filter((m) => m.recipient !== null)).toEqual([]);
    expect(await whoKnows(dana.email, "Quimby")).toEqual([]);
  });

  it("lets the last order arrive first, with every email, and forgets it 14 days later", async () => {
    const dana = await stage.customer("Dana Quimby");
    const { number } = await stage.given.order({
      email: dana.email,
      lines: [{ coffee: PINK }],
      ship: ["cedar-and-sons"],
    });
    expect((await dana.browser.call(lookAtLeaving, {})).onTheWay).toBe(1);
    await dana.browser.call(deleteAccount, { body: { because: null } });
    await stage.settle();
    expect(await stage.mailsTo(dana.email)).not.toContain("account_deleted");
    expect(await idOf(dana.email)).toBe("");

    await stage.given.until({ number, status: "delivered" });
    const got = await stage.mailsTo(dana.email);
    expect(got).toEqual(expect.arrayContaining(["shipped", "delivered"]));
    // The links in them open without an account now.
    const { text } = await mail(dana.email, "shipped");
    expect(text).toMatch(/\/receipt\/[^ ]+\?to=/);

    await stage.given.clock({ days: 13 });
    expect(await stage.mailsTo(dana.email)).not.toContain("account_deleted");
    await stage.given.clock({ days: 2 });
    expect((await stage.mailsTo(dana.email)).at(-1)).toBe("account_deleted");
    expect(await whoKnows(dana.email, "Quimby")).toEqual([]);
  });

  it("knows somebody who comes back, and says no goodbye", async () => {
    const dana = await stage.customer("Dana Quimby");
    const { number } = await stage.given.order({ email: dana.email, lines: [{ coffee: GUJI }] });
    await dana.browser.call(deleteAccount, { body: { because: null } });
    // They sign in with a code, like on the first day.
    const again = stage.browser();
    await again.raw({
      method: "POST",
      url: "/v1/auth/email-otp/send-verification-otp",
      headers: { origin: "http://localhost:3000" },
      body: { email: dana.email, type: "sign-in" },
    });
    const code = /\d{3} \d{3}/.exec((await mail(dana.email, "sign_in_code")).subject)?.[0]?.replace(" ", "");
    await again.raw({
      method: "POST",
      url: "/v1/auth/sign-in/email-otp",
      headers: { origin: "http://localhost:3000" },
      body: { email: dana.email, otp: code },
    });
    expect(await again.call(getAccount, {})).toMatchObject({ ordersOnTheWay: 1, following: 1 });
    await stage.given.until({ number, status: "handed_over" });
    await stage.given.clock({ days: 20 });
    expect(await stage.mailsTo(dana.email)).not.toContain("account_deleted");
    expect((await again.call(getAccount, {})).email).toBe(dana.email);
  });

  it("does not let the only owner of a shop go", async () => {
    const ana = await stage.team("ana");
    expect((await ana.call(lookAtLeaving, {})).owns).toEqual([
      { slug: "blue-door", name: "Blue Door Roasters" },
    ]);
    const no = await ana.ask(deleteAccount, { body: { because: null } });
    expect([no.status, no.details.why]).toEqual([403, "owns_a_shop"]);
    // Somebody from the team may go, and the shop goes on without them.
    const jamie = await stage.team("jamie");
    await jamie.call(deleteAccount, { body: { because: null } });
    expect(await idOf("jamie@bluedoorroasters.example")).toBe("");
  });

  it("takes an address off an order that is not theirs", async () => {
    const { number } = await stage.given.order({ email: "typo@example.com", lines: [{ coffee: GUJI }] });
    const token = linkIn((await mail("typo@example.com", "receipt")).text, "receipt");
    await stage.browser().call(notMyOrder, { params: { token } });
    await stage.settle();
    const row = await stage.world.db
      .selectFrom("orders")
      .select(["customer_id", "status"])
      .where("number", "=", number)
      .executeTakeFirstOrThrow();
    expect(row).toEqual({ customer_id: null, status: "placed" });
    // Nothing else of theirs was here, so the address itself is gone.
    expect(
      await stage.world.db
        .selectFrom("customer")
        .select("id")
        .where("email", "=", "typo@example.com")
        .execute(),
    ).toEqual([]);
  });
});
