import {
  amIOneOfUs,
  answerLetter,
  buyItAgain,
  doForCustomer,
  findCustomers,
  finishLetter,
  follow,
  getAccount,
  getCustomer,
  getLetter,
  getOurDay,
  getOurMenu,
  getPayment,
  joinCustomers,
  listAnswers,
  listLetters,
  listOrders,
  listPayments,
  lookAtHandRefund,
  refundByHand,
  reportListing,
  saveAnswer,
  whoAmI,
  writeToPerson,
  writeToUs,
} from "@eightblocks/contracts";
import { sql } from "kysely";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { adminUrl, type StageForTest, startStage } from "./harness";

// Our own pages: who is let in, the day, a payment, money by hand, one customer, and what people write (Web group 10).
// It is Thursday, April 15, 2027, 9:12 in the morning in Chicago.

const GUJI = "blue-door/ethiopia-guji-hambela";
const PINK = "cedar-and-sons/colombia-pink-bourbon";
const both = { lines: [{ coffee: GUJI }, { coffee: PINK, quantity: 2 }], ship: ["cedar-and-sons"] };

describe.skipIf(!adminUrl)("our own pages, the day", () => {
  let stage: StageForTest;
  beforeEach(async () => {
    stage = await startStage();
  });
  afterEach(async () => {
    expect(stage.problems).toEqual([]);
    await stage.close();
  });
  const log = async () =>
    (
      await stage.world.db
        .selectFrom("audit_log")
        .select(["actor", "action", "target_kind", "target_id", "after", "because"])
        .orderBy("id")
        .execute()
    ).map((l) => ({ ...l }));

  it("lets in only who is on the list, and only with a passkey of today", async () => {
    const dana = await stage.customer();
    expect((await dana.browser.call(amIOneOfUs, {})).us).toBeNull();
    // Who is not one of us does not even learn that there is a door.
    expect((await dana.browser.ask(getOurDay, {})).status).toBe(404);
    expect((await stage.browser().ask(getOurDay, {})).status).toBe(404);

    const { person } = await stage.given.signedIn({ email: "mike@eightblocks.example" });
    const mike = await stage.browser().signIn(person);
    expect((await mike.call(amIOneOfUs, {})).us).toEqual({
      name: "Mike Son",
      can: "everything",
      passkey: "asked",
    });
    expect((await mike.ask(getOurDay, {})).code).toBe("passkey_needed");
    await stage.world.showedPasskey(person.id);
    expect((await mike.call(getOurMenu, {})).name).toBe("Mike Son");
    await stage.given.clock({ minutes: 12 * 60 });
    expect((await mike.ask(getOurDay, {})).code).toBe("passkey_needed");

    // Whoever answers customers cannot delete an account or join two.
    const jamie = await stage.us("jamie");
    const { people } = await jamie.call(findCustomers, { query: { q: "nobody" } });
    expect(people).toEqual([]);
    const no = await jamie.ask(joinCustomers, {
      params: { id: "x" },
      body: { email: "a@example.com", because: "Because" },
    });
    expect(no.code).toBe("not_yours");
  });

  it("shows the day, and what waits for one of us", async () => {
    await stage.given.order({ email: "dana@example.com", ...both });
    // Above $25 a person looks at it.
    const { number } = await stage.given.order({
      email: "rae@example.com",
      lines: [{ coffee: PINK, quantity: 2 }],
    });
    await stage.given.until({ number, status: "handed_over" });
    await stage.given.report({ number, kind: "missing_bag", wants: "refund", bags: 2 });
    const mike = await stage.us();
    const day = await mike.call(getOurDay, {});
    expect(day.orders.week).toBe(3);
    expect(day.sold).toEqual({ cents: 2200 + 4200 + 4200, shops: 2 });
    expect(day.needs).toMatchObject([
      { kind: "report", number, what: "missing_bag", count: 1 },
      // Dana’s box is roasted since Friday, and the mail has not seen it.
      { kind: "late_order", name: "Cedar & Sons Coffee", what: "shipping" },
    ]);
    expect(day.late).toEqual({ late: 1, of: 3 });
    expect(day.running.payouts.on).toBe(true);
    const menu = await mike.call(getOurMenu, {});
    expect(menu.place).toBe("Chicagoland");
    expect(menu.counts).toEqual({ problems: 1, messages: 0, listings: 0, roasteries: 0, businesses: 0 });
  });

  it("finds a payment by number, name, email and card, and tells what happened", async () => {
    const { checkoutId } = await stage.given.order({ email: "dana@example.com", name: "Dana Kim", ...both });
    await stage.given.order({ email: "lee@example.com", name: "Lee Park", lines: [{ coffee: GUJI }] });
    const mike = await stage.us("jamie");
    const all = await mike.call(listPayments, { query: {} });
    expect(all.payments).toHaveLength(2);
    const number = all.payments.find((p) => p.shops.length === 2)?.number ?? "";
    const found = async (q: string) =>
      (await mike.call(listPayments, { query: { q } })).payments.map((p) => p.number);
    for (const q of [number, `${number}-B`, number.slice(3), "dana k", "DANA@example"]) {
      expect(await found(q), q).toEqual([number]);
    }
    expect(await found("%")).toEqual([]);
    expect((await mike.call(listPayments, { query: { shop: "cedar-and-sons" } })).payments).toHaveLength(1);
    expect((await mike.call(listPayments, { query: { state: "ready" } })).payments).toEqual([]);

    const p = await mike.call(getPayment, { params: { number: `${number}-A` } });
    expect(p.number).toBe(number);
    expect(p.customer).toMatchObject({ id: `guest-${checkoutId}`, name: "Dana Kim", orders: 1 });
    expect(p.orders.map((o) => o.number)).toEqual([`${number}-A`, `${number}-B`]);
    expect(p.orders.reduce((n, o) => n + o.paidCents, 0)).toBe(p.totalCents);
    expect(p.orders[0]).toMatchObject({
      coffeeCents: 2200,
      discountCents: 300,
      commissionCents: 440,
      fee: { plan: "Early partner", bps: 2000, seq: "first", keepCents: 140 },
      leftCents: 1933,
    });
    expect(p.history[0]).toMatchObject({ what: "paid", cents: p.totalCents });
    expect(p.history.map((h) => h.detail)).toContain("receipt");
    expect((await mike.ask(getPayment, { params: { number: "EB-99999" } })).status).toBe(404);
  });

  it("sends money back by hand, and shows before who pays which part", async () => {
    const order = await stage.given.order({ email: "dana@example.com", ...both });
    const [a, b] = order.orders.map((o) => o.number);
    const jamie = await stage.us("jamie");
    const look = (
      number: string,
      body: { why: "shop_mistake" | "carrier" | "taste" | "other"; bags?: never },
    ) => jamie.call(lookAtHandRefund, { params: { number }, body });
    // The numbers of the design: the shop loses what it got, $16.95, and we carry what Stripe keeps.
    const shop = await look(a ?? "", { why: "shop_mistake" });
    expect(shop).toMatchObject({
      amountCents: 1933,
      commissionBackCents: 440,
      taxCents: 33,
      discountBackCents: 300,
      oursCents: 0,
    });
    expect(shop.payoutCents + shop.commissionBackCents + shop.cardFeeCents).toBe(2200);
    const carrier = await look(b ?? "", { why: "carrier" });
    expect(carrier).toMatchObject({ payoutCents: 0, oursCents: 4200, shippingCents: 550 });
    expect(carrier.oursCents + carrier.taxCents + carrier.shippingCents - carrier.discountBackCents).toBe(
      carrier.amountCents,
    );

    // Another sum than the one on the page: nothing happens.
    const send = (number: string, amountCents: number) =>
      jamie.ask(refundByHand, {
        params: { number },
        body: { why: "shop_mistake", amountCents, note: "Two people called" },
      });
    expect(await send(a ?? "", 1900)).toMatchObject({
      code: "total_changed",
      details: { amountCents: 1933 },
    });
    expect((await send(a ?? "", 1933)).status).toBe(200);
    expect(await stage.mailsTo("dana@example.com")).toContain("refund");
    expect(stage.outside.payments.refunds.map((r) => r.amount)).toEqual([1933]);
    expect(await log()).toEqual([
      {
        actor: "jamie@eightblocks.example",
        action: "refunded",
        target_kind: "order",
        target_id: a,
        after: { all: true, cents: 1933, why: "shop_mistake" },
        because: "Two people called",
      },
    ]);
    expect((await send(a ?? "", 1933)).code).toBe("too_late");

    // One bag of two. The order goes on.
    const page = await jamie.call(getPayment, { params: { number: b ?? "" } });
    const item = page.orders[1]?.items[0]?.id ?? "";
    const one = await jamie.call(lookAtHandRefund, {
      params: { number: b ?? "" },
      body: { why: "other", bags: [{ item, bags: 1 }] },
    });
    expect(one).toMatchObject({ coffeeCents: 2100, shippingCents: 0, oursCents: 2100 });
    await jamie.call(refundByHand, {
      params: { number: b ?? "" },
      body: { why: "other", bags: [{ item, bags: 1 }], amountCents: one.amountCents },
    });
    const after = await jamie.call(getPayment, { params: { number: b ?? "" } });
    expect(after.orders[1]).toMatchObject({ state: { is: "in_a_roast" }, refundedCents: one.amountCents });
    expect(after.history.filter((h) => h.what === "refund")).toHaveLength(2);

    // The rest of it, for a reason that leaves the postage. Nobody may roast it anymore, because nobody pays for it.
    const rest = await look(b ?? "", { why: "taste" });
    expect(rest).toMatchObject({ coffeeCents: 2100, shippingCents: 0 });
    const body = { why: "taste" as const, amountCents: rest.amountCents };
    await jamie.call(refundByHand, { params: { number: b ?? "" }, body });
    const over = await jamie.call(getPayment, { params: { number: b ?? "" } });
    expect(over.orders[1]).toMatchObject({ state: { is: "refunded" } });
  });

  it("knows one customer, signs them out, stops the account and lets it go again", async () => {
    const dana = await stage.customer();
    await stage.given.order({ email: dana.email, lines: [{ coffee: GUJI }] });
    const jamie = await stage.us("jamie");
    const [found] = (await jamie.call(findCustomers, { query: { q: "dana" } })).people;
    expect(found).toMatchObject({ name: "Dana Kim", hasAccount: true, orders: 1 });
    const params = { id: found?.id ?? "" };
    expect(await jamie.call(getCustomer, { params })).toMatchObject({
      email: dana.email,
      spentCents: 1933,
      signsInWith: ["code"],
      broughtBy: [{ shop: "Blue Door Roasters", by: "platform" }],
      stop: null,
    });
    const act = (what: "sign_out" | "send_data" | "stop" | "resume", because = "She called and asked") =>
      jamie.ask(doForCustomer, { params, body: { what, because } });
    expect((await act("stop", "")).status).toBe(400);
    expect((await act("sign_out")).status).toBe(200);
    expect((await dana.browser.call(whoAmI, {})).me).toBeNull();
    expect((await act("send_data")).status).toBe(200);
    expect(await stage.mailsTo(dana.email)).toContain("copy_of_data");

    expect((await act("resume")).code).toBe("changed_meanwhile");
    await act("stop", "Orders and never comes");
    expect((await jamie.call(getCustomer, { params })).stop).toMatchObject({
      by: "jamie@eightblocks.example",
      because: "Orders and never comes",
    });
    await expect(stage.given.order({ email: dana.email, lines: [{ coffee: GUJI }] })).rejects.toThrow();
    await act("resume");
    await stage.given.order({ email: dana.email, lines: [{ coffee: GUJI }] });
    expect((await log()).map((l) => [l.action, l.because])).toEqual([
      ["signed_out", "She called and asked"],
      ["data_sent", "She called and asked"],
      ["account_stopped", "Orders and never comes"],
      ["account_resumed", "She called and asked"],
    ]);
  });

  it("makes one account out of two", async () => {
    const [dana, old] = [await stage.customer(), await stage.customer("Dana Kim")];
    for (const shop of ["blue-door", "north-branch"]) await old.browser.call(follow, { params: { shop } });
    await dana.browser.call(follow, { params: { shop: "blue-door" } });
    const { number } = await stage.given.order({ email: old.email, lines: [{ coffee: GUJI }] });
    await stage.given.until({ number, status: "handed_over" });
    const item = (
      await stage.world.db
        .selectFrom("order_item as i")
        .innerJoin("orders as o", "o.id", "i.order_id")
        .select("i.id")
        .where("o.number", "=", number)
        .executeTakeFirstOrThrow()
    ).id;
    await old.browser.call(buyItAgain, {
      params: { number },
      body: { item, again: true, because: null, note: null },
    });
    await stage.given.order({ email: dana.email, lines: [{ coffee: PINK }] });

    const mike = await stage.us();
    const { people } = await mike.call(findCustomers, { query: { q: dana.email } });
    const params = { id: people[0]?.id ?? "" };
    const join = (email: string) =>
      mike.ask(joinCustomers, { params, body: { email, because: "The same person, two emails" } });
    expect((await join("nobody@example.com")).status).toBe(404);
    expect((await join(dana.email)).code).toBe("invalid_request");
    expect((await join("ana@bluedoorroasters.example")).code).toBe("not_yours");
    expect((await join(old.email)).status).toBe(200);
    expect((await old.browser.call(whoAmI, {})).me).toBeNull();
    const mine = await dana.browser.call(listOrders, { query: {} });
    expect([...mine.now, ...mine.earlier].map((o) => o.number)).toContain(number);
    expect((await dana.browser.call(getAccount, {})).ordersOnTheWay).toBe(1);
    const follows = await stage.world.db
      .selectFrom("roastery_follow as f")
      .innerJoin("customer as k", "k.id", "f.customer_id")
      .select("k.user_id")
      .execute();
    expect(new Set(follows.map((f) => f.user_id))).toEqual(new Set([params.id]));
  });

  it("names every table with a person in it when two accounts become one", async () => {
    const { rows } = await sql<{ t: string }>`
      select table_name as t from information_schema.columns join information_schema.tables using (table_schema, table_name)
      where table_schema = 'public' and table_type = 'BASE TABLE' and column_name = 'user_id'`.execute(
      stage.world.db,
    );
    const { rows: body } = await sql<{ src: string }>`
      select prosrc as src from pg_proc where proname = 'join_accounts'`.execute(stage.world.db);
    // They go with the account that ends, or follow another row by themselves.
    const others = ["orders", "account_deletion", "web_link", "its_me", "shop_device"];
    const missing = rows.map((r) => r.t).filter((t) => !others.includes(t) && !body[0]?.src.includes(t));
    expect(missing).toEqual([]);
  });

  it("reads what people write, answers, and settles a report about a page", async () => {
    const dana = await stage.customer();
    const { number } = await stage.given.order({ email: dana.email, lines: [{ coffee: GUJI }] });
    await dana.browser.call(writeToUs, { body: { body: "Can I pick it up on Tuesday?" } });
    await stage.given.clock({ minutes: 5 });
    await stage.browser().call(reportListing, {
      params: { listing: "halsted-street-coffee" },
      body: { kind: "facts", body: "Our Sunday hours are wrong", email: "lee@example.com" },
    });
    const jamie = await stage.us("jamie");
    const { letters, open } = await jamie.call(listLetters, { query: {} });
    expect(open).toBe(2);
    expect(letters.map((l) => [l.kind, l.name, l.says])).toEqual([
      ["talk", "Dana Kim", "Can I pick it up on Tuesday?"],
      ["listing", "Halsted Street Coffee", "Our Sunday hours are wrong"],
    ]);
    const talk = { kind: "talk" as const, id: letters[0]?.id ?? "" };
    const ready = await jamie.call(saveAnswer, {
      body: { about: "Can I come earlier?", body: "It is ready on Wednesday." },
    });
    const opened = await jamie.call(getLetter, { params: talk });
    expect(opened.knows).toMatchObject([{ number, shop: "Blue Door Roasters", state: { is: "in_a_roast" } }]);
    expect(opened.answers.map((a) => a.about)).toContain("Can I come earlier?");
    await jamie.call(answerLetter, {
      params: { id: talk.id },
      body: { body: "Hi Dana, it is ready on Wednesday from 10:00 am.", from: ready.id },
    });
    expect(await stage.mailsTo(dana.email)).toContain("our_answer");
    expect((await jamie.call(listAnswers, {})).answers[0]).toMatchObject({ id: ready.id, used: 1 });
    expect((await jamie.ask(saveAnswer, { body: { about: "Where is my order?", body: "Twice" } })).code).toBe(
      "changed_meanwhile",
    );

    const report = { kind: "listing" as const, id: letters[1]?.id ?? "" };
    const settle = () =>
      jamie.ask(finishLetter, {
        params: report,
        body: { outcome: "Hours corrected", answer: "Thank you. It is right now." },
      });
    expect((await settle()).status).toBe(200);
    expect((await settle()).code).toBe("changed_meanwhile");
    expect(await stage.mailsTo("lee@example.com")).toEqual(["letter_answered"]);

    // Their page said that they hear when it is done, so they do, also when nobody typed a word.
    const tells = async (kind: "old_price" | "remove_my_page", email: string) => {
      await stage.browser().call(reportListing, {
        params: { listing: "halsted-street-coffee" },
        body: { kind, body: null, email },
      });
      const { rows } = await sql<{ id: string }>`
        select id from listing_report where email = ${email}`.execute(stage.world.db);
      await jamie.call(finishLetter, {
        params: { kind: "listing", id: rows[0]?.id ?? "" },
        body: { outcome: "Settled" },
      });
      return stage.mailsTo(email);
    };
    expect(await tells("old_price", "kim@example.com")).toEqual(["letter_answered"]);
    // Whoever wanted the page gone does not read that it is right.
    expect(await tells("remove_my_page", "sam@example.com")).toEqual([]);
    expect((await jamie.call(listLetters, { query: {} })).open).toBe(0);
    expect((await jamie.call(listLetters, { query: { done: "1" } })).letters).toHaveLength(3);

    // We write first.
    const { people } = await jamie.call(findCustomers, { query: { q: dana.email } });
    await jamie.call(writeToPerson, {
      params: { id: people[0]?.id ?? "" },
      body: { body: "Your bag is still here. Shall we send it?", number },
    });
    expect((await jamie.call(getPayment, { params: { number } })).talks).toHaveLength(1);
  });
});
